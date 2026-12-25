#!/usr/bin/env python3
"""Hide page body text from raw-HTML scrapers with a glyph-remapped font.

For every public HTML page, this tool wraps body text in <span class="sc-f">
using characters from a Private Use Area (PUA) block. The real glyphs stay in
the font: the font's cmap is rewritten so each PUA character points at the
glyph that was drawn for the real character. The browser needs no JavaScript
to decode the text; the font does it.

The source files in the repository stay readable. This tool runs during the
deploy build and rewrites the working copy before the page scrambler runs.

What it does:
  1. Finds text nodes in prose blocks (p, li, h1-h6, ...) and long text in
     plain divs. Nav links, buttons, form labels, code, scripts and styles are
     left alone.
  2. Builds a deterministic, bijective real_char -> fake_char map over
     U+E000..U+F8FF. Spaces (and other whitespace) stay as they are.
  3. Rewrites the font cmap so fake_char -> the glyph of real_char, subsets
     the font to the characters actually used, and saves it as WOFF2.
  4. Wraps each selected text node in <span class="sc-f" aria-hidden="true">
     with ciphertext.
  5. Gives each obfuscated block an aria-label and a <noscript> twin with the
     plain text. Blocks whose aria-label screen readers ignore also get a
     clipped .sc-sr twin (plain words from CSS generated content), so screen
     readers hear the real words and never the fake characters.
  6. Adds the stylesheet link and font preload to the page head.
  7. Writes a sidecar JSON map for debugging.

The build fails loudly when the base font is missing, when a character used
by a selected text node has no glyph in the base font, or when the output
font does not contain a glyph for every fake character.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import random
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

ROOT = Path(__file__).resolve().parent.parent
SEED = "nullx-sc-v1"
PUA_START = 0xE000
PUA_END = 0xF8FF

DEFAULT_FONT = ROOT / "font-tools" / "fonts" / "Study-Base.ttf"
DEFAULT_OUT_FONT = ROOT / "typefaces" / "study-text.woff2"
DEFAULT_MAP = ROOT / "font-tools" / "study-font-map.json"
DEFAULT_CSS = ROOT / "study-styles" / "page-font.css"

# Same pages the page scrambler packs. Game pages and bundled third-party
# tools keep their own HTML and are not part of this set.
SKIP_PREFIXES = (
    ".git/",
    ".github/",
    "node_modules/",
    "lessons/",
    "activities/lab-sim/",
    "activities/planet-notes/",
    "activities/study-desktop/",
)

VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
    "meta", "param", "source", "track", "wbr",
}

# Elements whose whole content is skipped by the scanner: code, styles,
# graphics, embedded documents and no-script fallbacks.
RAW_SKIP_TAGS = {
    "script", "style", "textarea", "title", "xmp", "noscript", "svg",
    "math", "template", "iframe", "noembed", "noframes",
}

# Elements that may sit in the tree but must never have their text changed.
OPAQUE_TAGS = {
    "script", "style", "noscript", "template", "svg", "math", "canvas",
    "iframe", "object", "embed", "code", "pre", "kbd", "samp", "var", "time",
    "title", "textarea", "option", "optgroup", "select", "datalist", "map",
}

# Interactive elements stay readable: nav links, buttons and form labels.
INTERACTIVE_TAGS = {
    "a", "button", "label", "summary", "input", "textarea", "select",
    "option", "optgroup", "datalist", "output", "audio", "video",
}

WIDGET_ROLES = {
    "button", "link", "tab", "checkbox", "radio", "switch", "slider",
    "menuitem", "menuitemcheckbox", "menuitemradio", "option", "combobox",
    "textbox", "searchbox", "spinbutton", "tooltip", "progressbar", "scrollbar",
}

PROSE_TAGS = {
    "p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "dd", "dt",
    "td", "th", "figcaption", "caption", "legend",
}

# A plain <div> with a sentence in it (error pages, footers, notices) is
# body text too. Only divs, and only when the text is long enough to be real
# prose rather than a short UI label.
LEAF_BLOCK_TAGS = {"div"}
LEAF_MIN_CHARS = 20

# Blocks whose accessible name comes from aria-label. Every other selected
# block also gets a clipped .sc-sr plain-text twin for screen readers.
NO_SR_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6", "td", "th"}

# Classes used by page scripts that read or write the element's text. Text in
# these elements stays as it is so scripts keep working.
JS_HOOK_CLASSES = {
    "card-title", "card-sub", "pf-name", "theme-card", "theme-option",
    "status-title",
    # study-tools/account-gate.js rewrites this hint when the sign-in gate switches mode.
    "nx-auth-foot",
}

TAG_NAME_RE = re.compile(r"[A-Za-z][A-Za-z0-9:-]*")
ATTR_RE = re.compile(
    r"""([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?"""
)
CLOSE_HEAD_RE = re.compile(r"</head\s*>", re.IGNORECASE)
FONT_URL_RE = re.compile(r'url\("\.\./typefaces/study-text\.woff2(?:\?v=[0-9a-f]+)?"\)')


class BuildError(Exception):
    """A condition that must stop the build with a clear message."""


class Element:
    __slots__ = (
        "tag", "attrs", "open_start", "open_end", "close_start", "close_end",
        "parent", "children",
    )

    def __init__(self, tag, attrs, open_start, open_end, parent):
        self.tag = tag
        self.attrs = attrs
        self.open_start = open_start
        self.open_end = open_end
        self.close_start = None
        self.close_end = None
        self.parent = parent
        self.children = []


class TextNode:
    __slots__ = ("raw", "value", "start", "end", "parent")

    def __init__(self, raw, start, end, parent):
        self.raw = raw
        self.value = html.unescape(raw)
        self.start = start
        self.end = end
        self.parent = parent


def class_set(attrs):
    return set((attrs.get("class") or "").split())


def has_data_attr(attrs):
    return any(key.startswith("data-") for key in attrs)


def is_script_hook(el):
    """True when an element looks like it is read or driven by page script."""
    attrs = el.attrs
    if any(key.startswith("on") and len(key) > 2 for key in attrs):
        return True
    if "contenteditable" in attrs:
        return True
    role = (attrs.get("role") or "").split()
    if role and role[0].lower() in WIDGET_ROLES:
        return True
    if class_set(attrs) & JS_HOOK_CLASSES:
        return True
    return False


def parse_html(text, rel):
    """Parse HTML into a lightweight tree that keeps source offsets."""
    root = Element("#root", {}, 0, 0, None)
    stack = [root]
    i = 0
    n = len(text)

    def add_text(start, end, parent):
        if end > start:
            parent.children.append(TextNode(text[start:end], start, end, parent))

    while i < n:
        lt = text.find("<", i)
        if lt < 0:
            add_text(i, n, stack[-1])
            break
        if lt > i:
            add_text(i, lt, stack[-1])

        if text.startswith("<!--", lt):
            end = text.find("-->", lt + 4)
            i = n if end < 0 else end + 3
            continue
        if text.startswith("<![CDATA[", lt):
            end = text.find("]]>", lt + 9)
            i = n if end < 0 else end + 3
            continue
        if text.startswith("<!", lt) or text.startswith("<?", lt):
            end = text.find(">", lt + 2)
            i = n if end < 0 else end + 1
            continue

        if text.startswith("</", lt):
            match = TAG_NAME_RE.match(text, lt + 2)
            if not match:
                add_text(lt, lt + 1, stack[-1])
                i = lt + 1
                continue
            name = match.group(0).lower()
            end = text.find(">", match.end())
            if end < 0:
                break
            tag_end = end + 1
            k = len(stack) - 1
            while k > 0 and stack[k].tag != name:
                k -= 1
            if k > 0:
                while len(stack) > k:
                    el = stack.pop()
                    if el.close_start is None:
                        el.close_start = lt
                        el.close_end = tag_end
            i = tag_end
            continue

        match = TAG_NAME_RE.match(text, lt + 1)
        if not match:
            add_text(lt, lt + 1, stack[-1])
            i = lt + 1
            continue

        name = match.group(0).lower()
        j = lt + 1
        quote = None
        while j < n:
            ch = text[j]
            if quote:
                if ch == quote:
                    quote = None
            elif ch in "\"'":
                quote = ch
            elif ch == ">":
                break
            j += 1
        if j >= n:
            break
        tag_end = j + 1
        inner = text[lt + 1:j]
        stripped = inner.rstrip()
        self_closing = stripped.endswith("/")
        attr_src = inner[match.end() - (lt + 1):]
        if self_closing:
            attr_src = attr_src.rstrip()[:-1]

        attrs = {}
        for attr_match in ATTR_RE.finditer(attr_src):
            key = attr_match.group(1).lower()
            if key == "/":
                continue
            value = (
                attr_match.group(2)
                if attr_match.group(2) is not None
                else attr_match.group(3)
                if attr_match.group(3) is not None
                else attr_match.group(4)
                if attr_match.group(4) is not None
                else ""
            )
            attrs[key] = html.unescape(value)

        parent = stack[-1]
        el = Element(name, attrs, lt, tag_end, parent)
        parent.children.append(el)

        if name in RAW_SKIP_TAGS and not self_closing:
            close_match = re.search(
                r"</\s*" + re.escape(name) + r"\s*>", text[tag_end:], re.IGNORECASE
            )
            if close_match is None:
                # Unclosed raw block: skip the rest of the document.
                el.close_start = n
                el.close_end = n
                i = n
                break
            el.close_start = tag_end + close_match.start()
            el.close_end = tag_end + close_match.end()
            i = el.close_end
            continue

        if not self_closing and name not in VOID_TAGS:
            stack.append(el)
        i = tag_end

    return root


def walk(node):
    for child in node.children:
        yield child
        if isinstance(child, Element):
            yield from walk(child)


def ancestors_of(node):
    out = []
    parent = node.parent
    while parent is not None and parent.tag != "#root":
        out.append(parent)
        parent = parent.parent
    out.reverse()
    return out


def choose_block(text_node):
    """Return the element that owns this text node, or None to leave it alone."""
    value = text_node.value
    if not value.strip():
        return None
    ancestors = ancestors_of(text_node)
    if not ancestors:
        return None

    for el in ancestors:
        if el.tag in OPAQUE_TAGS or el.tag in INTERACTIVE_TAGS:
            return None
        if el.tag not in ("html", "body") and is_script_hook(el):
            return None

    block = None
    block_index = None
    for index in range(len(ancestors) - 1, -1, -1):
        if ancestors[index].tag in PROSE_TAGS:
            block = ancestors[index]
            block_index = index
            break

    if block is not None:
        for el in ancestors[block_index:]:
            if "id" in el.attrs or has_data_attr(el.attrs):
                return None
        if "aria-label" in block.attrs or "aria-labelledby" in block.attrs:
            return None
        return block

    # No prose ancestor: allow a plain div with real text in it.
    for index in range(len(ancestors) - 1, -1, -1):
        el = ancestors[index]
        if el.tag in LEAF_BLOCK_TAGS:
            if "id" in el.attrs or has_data_attr(el.attrs):
                return None
            if "role" in el.attrs:
                return None
            if "aria-label" in el.attrs or "aria-labelledby" in el.attrs:
                return None
            for inner in ancestors[index + 1:]:
                if "id" in inner.attrs or has_data_attr(inner.attrs):
                    return None
            if len(element_plain_text(el)) < LEAF_MIN_CHARS:
                return None
            # A real text leaf holds only inline words. Skip divs that wrap
            # prose blocks (those blocks are handled themselves) or controls
            # (toggle rows, hero widgets, ...), so labels stay plain.
            if contains_descendant(el, INTERACTIVE_TAGS) or contains_descendant(el, PROSE_TAGS):
                return None
            return el
        # Do not climb past another block-level container to find a div.
        if el.tag in PROSE_TAGS:
            return None
    return None


def contains_descendant(element, tags):
    for child in element.children:
        if isinstance(child, Element):
            if child.tag in tags or contains_descendant(child, tags):
                return True
    return False


def element_plain_text(element):
    parts = []
    for child in element.children:
        if isinstance(child, TextNode):
            parts.append(child.value)
        elif isinstance(child, Element):
            parts.append(element_plain_text(child))
    return re.sub(r"\s+", " ", "".join(parts)).strip()


def block_plain_text(block, all_text_nodes):
    parts = []
    for node in all_text_nodes:
        if node is block:
            continue
        parent = node.parent
        while parent is not None and parent is not block:
            parent = parent.parent
        if parent is block:
            parts.append(node.value)
    return re.sub(r"\s+", " ", "".join(parts)).strip()


def page_targets(root):
    for path in sorted(root.rglob("*.html")):
        rel = path.relative_to(root).as_posix()
        if rel.startswith(SKIP_PREFIXES):
            continue
        yield path, rel


def scan_pages(root):
    """Return [(path, rel, text, tree, selected_nodes_by_block)]."""
    pages = []
    for path, rel in page_targets(root):
        text = path.read_text(encoding="utf-8")
        if 'class="sc-f"' in text:
            raise BuildError(
                f"{rel} is already obfuscated. Run this tool on clean source files."
            )
        tree = parse_html(text, rel)
        all_nodes = [node for node in walk(tree) if isinstance(node, TextNode)]
        selected = []
        for node in all_nodes:
            block = choose_block(node)
            if block is not None:
                selected.append((node, block))
        pages.append((path, rel, text, tree, all_nodes, selected))
    return pages


def collect_charset(pages):
    chars = set()
    for _path, _rel, _text, _tree, _all_nodes, selected in pages:
        for node, _block in selected:
            chars.update(ch for ch in node.value if not ch.isspace())
    return chars


def build_mapping(chars, base_cmap):
    real_chars = sorted((ch for ch in chars if not ch.isspace()), key=ord)
    real_codepoints = {ord(ch) for ch in real_chars}
    pool = [
        cp for cp in range(PUA_START, PUA_END + 1)
        if cp not in base_cmap and cp not in real_codepoints
    ]
    seed = int.from_bytes(hashlib.sha256(SEED.encode("utf-8")).digest()[:8], "big")
    random.Random(seed).shuffle(pool)
    if len(pool) < len(real_chars):
        raise BuildError(
            "Not enough free Private Use Area code points for the character set."
        )
    return {ch: chr(pool[index]) for index, ch in enumerate(real_chars)}


def rename_font(font):
    names = {
        1: "ScSans",
        2: "Regular",
        3: "ScSans-Regular-1.0",
        4: "ScSans Regular",
        6: "ScSans-Regular",
        10: "ScSans: glyph-remapped subset of Geist, built for Null X. "
            "Geist Copyright 2024 The Geist Project Authors, SIL Open Font License 1.1.",
        16: "ScSans",
        17: "Regular",
    }
    name_table = font["name"]
    for record in list(name_table.names):
        if record.nameID in names and record.platformID == 3:
            record.string = names[record.nameID].encode(record.getEncoding(), errors="replace")
    for name_id, value in names.items():
        name_table.setName(value, name_id, 3, 1, 0x409)
        try:
            value.encode("mac_roman")
            name_table.setName(value, name_id, 1, 0, 0)
        except UnicodeEncodeError:
            pass


def glyph_outline(font, glyph_name):
    glyf = font["glyf"]
    glyph = glyf[glyph_name]
    coordinates, end_points, _flags = glyph.getCoordinates(glyf)
    return list(coordinates), list(end_points)


def build_font(base_path, out_path, mapping, whitespace_chars):
    if not base_path.is_file():
        raise BuildError(f"Base font file is missing: {base_path}")
    try:
        base_font = TTFont(base_path, recalcTimestamp=False)
    except Exception as exc:
        raise BuildError(f"Could not read base font {base_path}: {exc}") from exc

    base_cmap = base_font.getBestCmap()
    if not base_cmap:
        raise BuildError(f"Base font has no Unicode cmap: {base_path}")
    glyph_order = set(base_font.getGlyphOrder())

    for char in sorted(mapping, key=ord):
        code = ord(char)
        if code not in base_cmap:
            raise BuildError(
                f"Character {char!r} (U+{code:04X}) has no glyph in the base font."
            )
        if base_cmap[code] not in glyph_order:
            raise BuildError(
                f"Glyph {base_cmap[code]!r} for {char!r} (U+{code:04X}) is missing "
                f"from the base font."
            )

    if 0x20 not in base_cmap:
        raise BuildError("Base font has no space glyph (U+0020).")

    kept_whitespace = {0x20}
    for char in whitespace_chars:
        code = ord(char)
        if code in base_cmap:
            kept_whitespace.add(code)

    new_cmap = {code: base_cmap[code] for code in sorted(kept_whitespace)}
    for char, fake in mapping.items():
        fake_code = ord(fake)
        if fake_code in new_cmap:
            raise BuildError(
                f"Fake code point U+{fake_code:04X} for {char!r} collides with another mapping."
            )
        new_cmap[fake_code] = base_cmap[ord(char)]

    font = TTFont(base_path, recalcTimestamp=False)
    font["head"].created = base_font["head"].created
    font["head"].modified = base_font["head"].modified
    tables = []
    for platform_id, encoding_id, language in ((3, 1, 0), (0, 3, 0)):
        subtable = CmapSubtable.newSubtable(4)
        subtable.platformID = platform_id
        subtable.platEncID = encoding_id
        subtable.language = language
        subtable.cmap = dict(sorted(new_cmap.items()))
        tables.append(subtable)
    font["cmap"].tables = tables
    rename_font(font)

    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_legacy = True
    options.name_languages = ["*"]
    options.glyph_names = True
    options.notdef_outline = True
    options.hinting = True
    options.recalc_timestamp = False
    options.canonical_order = True
    if "meta" not in options.drop_tables:
        options.drop_tables.append("meta")

    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=list(new_cmap.keys()))
    subsetter.subset(font)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = out_path.with_name(out_path.name + ".tmp")
    font.flavor = "woff2"
    try:
        font.save(temp_path)
        verify_font(base_path, temp_path, mapping, new_cmap)
        os.replace(temp_path, out_path)
    finally:
        if temp_path.exists():
            try:
                temp_path.unlink()
            except OSError:
                pass


def verify_font(base_path, woff_path, mapping, expected_cmap):
    base_font = TTFont(base_path)
    base_cmap = base_font.getBestCmap()
    out_font = TTFont(woff_path)
    out_cmap = out_font.getBestCmap() or {}
    out_glyphs = set(out_font.getGlyphOrder())

    if set(out_cmap) != set(expected_cmap):
        missing = sorted(set(expected_cmap) - set(out_cmap))
        extra = sorted(set(out_cmap) - set(expected_cmap))
        raise BuildError(
            "Built font cmap does not match the mapping. "
            f"Missing: {[f'U+{c:04X}' for c in missing[:5]]}; "
            f"extra: {[f'U+{c:04X}' for c in extra[:5]]}"
        )

    for char, fake in mapping.items():
        fake_code = ord(fake)
        glyph = out_cmap.get(fake_code)
        if not glyph:
            raise BuildError(
                f"Fake code point U+{fake_code:04X} for {char!r} has no glyph in the built font."
            )
        if glyph not in out_glyphs:
            raise BuildError(
                f"Fake code point U+{fake_code:04X} points at missing glyph {glyph!r}."
            )
        original_glyph = base_cmap[ord(char)]
        if glyph != original_glyph:
            raise BuildError(
                f"Fake code point U+{fake_code:04X} draws {glyph!r} instead of "
                f"{original_glyph!r} (for {char!r})."
            )
        if out_font["hmtx"][glyph][0] != base_font["hmtx"][original_glyph][0]:
            raise BuildError(f"Glyph width changed for {char!r} ({original_glyph}).")
        if glyph_outline(out_font, glyph) != glyph_outline(base_font, original_glyph):
            raise BuildError(f"Glyph outline changed for {char!r} ({original_glyph}).")

    for code in expected_cmap:
        if code == 0x20 or chr(code).isspace():
            continue
        if not (PUA_START <= code <= PUA_END):
            raise BuildError(
                f"Built font still maps a non-fake character: U+{code:04X}."
            )

    if "fvar" in base_font:
        if "fvar" not in out_font:
            raise BuildError("Built font lost its variable weight axis.")
        base_axes = [(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in base_font["fvar"].axes]
        out_axes = [(a.axisTag, a.minValue, a.defaultValue, a.maxValue) for a in out_font["fvar"].axes]
        if base_axes != out_axes:
            raise BuildError("Built font changed its variable weight axis.")


def attr_escape(value):
    return html.escape(value, quote=True)


def text_escape(value):
    return html.escape(value, quote=False)


def version_css(css_text, font_version):
    """Point the stylesheet at this build's font and return (css, css_version).

    GitHub Pages caches files for 10 minutes. A version query in the page's
    links and inside the stylesheet keeps a new build from pairing new
    ciphertext with an old cached font after the character set changes.
    """
    new_url = f'url("../typefaces/study-text.woff2?v={font_version}")'
    versioned, count = FONT_URL_RE.subn(new_url, css_text, count=1)
    if count != 1:
        raise BuildError(
            'Font stylesheet must contain url("../typefaces/study-text.woff2") exactly once.'
        )
    css_version = hashlib.sha256(versioned.encode("utf-8")).hexdigest()[:10]
    return versioned, css_version


def make_head_snippet(rel, css_version, font_version):
    prefix = "../" * rel.count("/")
    return (
        f'  <link rel="stylesheet" href="{prefix}study-styles/page-font.css?v={css_version}">\n'
        f'  <link rel="preload" href="{prefix}typefaces/study-text.woff2?v={font_version}" as="font" '
        f'type="font/woff2" crossorigin>\n'
    )


def rewrite_page(page, mapping, css_version, font_version):
    path, rel, text, tree, all_nodes, selected = page
    if not selected:
        return text, 0, 0

    reverse = {fake: real for real, fake in mapping.items()}
    blocks = []
    by_block = {}
    for node, block in selected:
        if block not in by_block:
            by_block[block] = []
            blocks.append(block)
        by_block[block].append(node)

    edits = []
    cipher_count = 0
    sr_plains = []
    for node, block in selected:
        value = node.value
        cipher = []
        for char in value:
            if char.isspace():
                cipher.append(char)
                continue
            fake = mapping.get(char)
            if fake is None:
                raise BuildError(
                    f"{rel}: character {char!r} (U+{ord(char):04X}) has no mapping "
                    f"in text near {value.strip()[:60]!r}."
                )
            cipher.append(fake)
        wrapped = '<span class="sc-f" aria-hidden="true">' + "".join(cipher) + "</span>"
        edits.append((node.start, node.end, wrapped))
        cipher_count += 1

    for block in blocks:
        if block.close_start is None:
            raise BuildError(f"{rel}: obfuscated block <{block.tag}> has no closing tag.")
        plain = block_plain_text(block, all_nodes)
        if not plain:
            raise BuildError(f"{rel}: obfuscated block <{block.tag}> has no plain text.")
        label_edit = (
            block.open_end - 1,
            block.open_end - 1,
            ' aria-label="' + attr_escape(plain) + '"',
        )
        edits.append(label_edit)
        # Headings and table cells take their accessible name from aria-label.
        # Other blocks need a hidden plain-text twin for screen readers: the
        # aria-label is ignored there, and the fake characters are aria-hidden.
        # The words come from CSS generated content, so innerText never sees
        # them (that keeps copied and scraped page text obfuscated).
        if block.tag not in NO_SR_TAGS:
            sr_plains.append(plain)
            edits.append((
                block.open_end,
                block.open_end,
                '<span class="sc-sr" data-plain="' + attr_escape(plain) + '"></span>',
            ))
        edits.append((
            block.close_start,
            block.close_start,
            "<noscript>" + text_escape(plain) + "</noscript>",
        ))

    head_close = None
    for node in walk(tree):
        if isinstance(node, Element) and node.tag == "head" and node.close_start is not None:
            head_close = node.close_start
            break
    if head_close is None:
        match = CLOSE_HEAD_RE.search(text)
        if match is None:
            raise BuildError(f"{rel}: page has obfuscated text but no closing </head> tag.")
        head_close = match.start()
    edits.append((head_close, head_close, make_head_snippet(rel, css_version, font_version)))

    edits.sort(key=lambda item: (item[0], item[1]))
    for index in range(1, len(edits)):
        if edits[index][0] < edits[index - 1][1]:
            raise BuildError(f"{rel}: internal error, overlapping edits.")

    # Apply edits from the end so earlier offsets stay valid.
    output = text
    for start, end, replacement in reversed(edits):
        output = output[:start] + replacement + output[end:]

    verify_page_output(rel, output, selected, reverse, blocks, sr_plains)
    return output, cipher_count, len(blocks)


def verify_page_output(rel, output, selected, reverse, blocks, sr_plains):
    from html.parser import HTMLParser

    class Checker(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=False)
            self.in_sc_f = 0
            self.sc_text = []
            self.spans = 0
            self.spans_hidden = 0
            self.sr_plains = []
            self.labels = 0
            self.noscripts = 0

        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag == "span" and "sc-f" in (attrs.get("class") or "").split():
                self.spans += 1
                self.in_sc_f += 1
                if attrs.get("aria-hidden") == "true":
                    self.spans_hidden += 1
            if tag == "span" and "sc-sr" in (attrs.get("class") or "").split():
                self.sr_plains.append(attrs.get("data-plain") or "")
            if tag == "noscript":
                self.noscripts += 1
            if "aria-label" in attrs:
                self.labels += 1

        def handle_endtag(self, tag):
            if tag == "span" and self.in_sc_f:
                self.in_sc_f -= 1

        def handle_data(self, data):
            if self.in_sc_f:
                self.sc_text.append(data)

        def handle_entityref(self, name):
            if self.in_sc_f:
                self.sc_text.append("&" + name + ";")

        def handle_charref(self, name):
            if self.in_sc_f:
                self.sc_text.append("&#" + name + ";")

    checker = Checker()
    checker.feed(output)
    checker.close()
    if checker.spans != len(selected):
        raise BuildError(
            f"{rel}: expected {len(selected)} .sc-f spans, found {checker.spans}."
        )
    if checker.spans_hidden != len(selected):
        raise BuildError(f"{rel}: some .sc-f spans are not aria-hidden.")
    if checker.labels < len(blocks):
        raise BuildError(f"{rel}: some obfuscated blocks have no aria-label.")
    if checker.noscripts < len(blocks):
        raise BuildError(f"{rel}: some obfuscated blocks have no <noscript> twin.")
    if sorted(checker.sr_plains) != sorted(sr_plains):
        raise BuildError(f"{rel}: screen-reader plain-text twins do not match the blocks.")

    # Decode the spans in document order and compare with the source nodes.
    decoded = "".join(checker.sc_text)
    expected = "".join(node.value for node, _block in selected)
    plain = []
    for char in decoded:
        if char.isspace():
            plain.append(char)
        elif char in reverse:
            plain.append(reverse[char])
        else:
            raise BuildError(
                f"{rel}: built page has an unmapped character U+{ord(char):04X} in .sc-f."
            )
    if "".join(plain) != expected:
        raise BuildError(f"{rel}: built ciphertext does not decode to the source text.")


def write_map(map_path, mapping, stats):
    data = {
        "seed": SEED,
        "fake_range": f"U+{PUA_START:04X}..U+{PUA_END:04X}",
        "note": "real character -> fake character. Spaces and other whitespace stay as they are.",
        "map": {real: fake for real, fake in mapping.items()},
        "codepoints": {real: f"U+{ord(fake):04X}" for real, fake in mapping.items()},
        "reverse_map": {fake: real for real, fake in mapping.items()},
        "stats": stats,
    }
    map_path.parent.mkdir(parents=True, exist_ok=True)
    map_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", type=Path, default=ROOT, help="site root (default: repository root)")
    parser.add_argument("--font", type=Path, default=None, help=f"base font (default: {DEFAULT_FONT})")
    parser.add_argument("--out-font", type=Path, default=None, help=f"output font (default: {DEFAULT_OUT_FONT})")
    parser.add_argument("--map", type=Path, default=None, help=f"sidecar map (default: {DEFAULT_MAP})")
    parser.add_argument("--css", type=Path, default=None, help=f"page stylesheet (default: {DEFAULT_CSS})")
    args = parser.parse_args(argv)

    root = args.root.resolve()
    base_font = (args.font or (root / "font-tools" / "fonts" / "Study-Base.ttf")).resolve()
    out_font = (args.out_font or (root / "typefaces" / "study-text.woff2")).resolve()
    map_path = (args.map or (root / "font-tools" / "study-font-map.json")).resolve()
    css_path = (args.css or (root / "study-styles" / "page-font.css")).resolve()

    try:
        if not base_font.is_file():
            raise BuildError(f"Base font file is missing: {base_font}")
        if not css_path.is_file():
            raise BuildError(f"Font stylesheet is missing: {css_path}")
        css_text = css_path.read_text(encoding="utf-8")
        if "@font-face" not in css_text or ".sc-f" not in css_text:
            raise BuildError(f"Font stylesheet does not define @font-face and .sc-f: {css_path}")

        pages = scan_pages(root)
        selected_total = sum(len(page[5]) for page in pages)
        if selected_total == 0:
            raise BuildError("No body text was found to obfuscate.")

        # Validate every selected character against the base font first, so a
        # missing glyph stops the build before any file is written.
        base_font_obj = TTFont(base_font)
        base_cmap = base_font_obj.getBestCmap() or {}
        for _path, rel, _text, _tree, _all_nodes, selected in pages:
            for node, _block in selected:
                for char in node.value:
                    if char.isspace():
                        continue
                    if ord(char) not in base_cmap:
                        raise BuildError(
                            f"{rel}: text character {char!r} (U+{ord(char):04X}) has no "
                            f"glyph in the base font ({base_font.name}). Text near: "
                            f"{node.value.strip()[:70]!r}"
                        )

        chars = collect_charset(pages)
        mapping = build_mapping(chars, base_cmap)
        whitespace_chars = set()
        for _path, _rel, _text, _tree, _all_nodes, selected in pages:
            for node, _block in selected:
                whitespace_chars.update(ch for ch in node.value if ch.isspace())

        # Build the font first (to a temp file) so its bytes can stamp the
        # version query used in the page links and the stylesheet. Nothing is
        # written to its real path or to the pages until every check passes.
        out_font.parent.mkdir(parents=True, exist_ok=True)
        tmp_font = out_font.with_name(out_font.name + ".build")
        try:
            if tmp_font.exists():
                tmp_font.unlink()
            build_font(base_font, tmp_font, mapping, whitespace_chars)
            font_version = hashlib.sha256(tmp_font.read_bytes()).hexdigest()[:10]
            versioned_css, css_version = version_css(css_text, font_version)

            outputs = []
            cipher_total = 0
            block_total = 0
            pages_changed = 0
            for page in pages:
                new_text, ciphers, blocks = rewrite_page(
                    page, mapping, css_version, font_version
                )
                outputs.append((page[0], new_text))
                cipher_total += ciphers
                block_total += blocks
                if ciphers:
                    pages_changed += 1

            # Everything verified. Write the font, stylesheet, pages, then map.
            os.replace(tmp_font, out_font)
            css_path.write_text(versioned_css, encoding="utf-8")
            for path, new_text in outputs:
                old_text = path.read_text(encoding="utf-8")
                if new_text != old_text:
                    path.write_text(new_text, encoding="utf-8")
        finally:
            if tmp_font.exists():
                try:
                    tmp_font.unlink()
                except OSError:
                    pass

        stats = {
            "pages_scanned": len(pages),
            "pages_changed": pages_changed,
            "blocks": block_total,
            "text_nodes": cipher_total,
            "characters": len(mapping),
            "font_bytes": out_font.stat().st_size,
            "font_version": font_version,
            "css_version": css_version,
        }
        write_map(map_path, mapping, stats)

        print(
            f"obfuscated {cipher_total} text nodes in {block_total} blocks "
            f"across {pages_changed}/{len(pages)} pages; "
            f"{len(mapping)} characters mapped; "
            f"font: {out_font.relative_to(root) if out_font.is_relative_to(root) else out_font} "
            f"({out_font.stat().st_size} bytes, v={font_version}); map: {map_path}"
        )
        return 0
    except BuildError as exc:
        print(f"obfuscate: error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
