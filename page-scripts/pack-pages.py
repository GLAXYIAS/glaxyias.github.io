#!/usr/bin/env python3
"""Scramble the page text in the deployed site copy.

The readable HTML is packed into a small scrambled blob. A short loader at the
top of the page rebuilds the real head and body in the browser, so the site
looks and works the same while the served file has no readable page text.
"""

import base64
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Game pages keep their own HTML so game scripts and relative assets keep working.
# Bundled third-party tools are left alone for the same reason. Every other
# public HTML page is part of the scrambled set, and a page that cannot be
# packed stops the deploy instead of going out readable.
SKIP_PREFIXES = (
    ".git/",
    ".github/",
    "node_modules/",
    "lessons/",
    "activities/lab-sim/",
    "activities/planet-notes/",
    "activities/study-desktop/",
)

RAW_TEXT_TAGS = {"script", "style", "textarea", "title", "xmp"}
TAG_START = re.compile(r"</?\s*([a-zA-Z][a-zA-Z0-9:-]*)")

DECOY_HEAD = """<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="description" content="Study Hall: free practice pages, reference notes and learning tools.">
<title>Study Hall</title>"""

DECOY_BODY = """<noscript>
  <main>
    <h1>Study Hall</h1>
    <p>Free practice pages, reference notes and study tools for every grade level.</p>
    <h2>Study areas</h2>
    <ul>
      <li>Reading and writing practice</li>
      <li>Math and science drills</li>
      <li>Quick reference notes</li>
    </ul>
    <p>New practice sets are added each week.</p>
  </main>
</noscript>"""

LOADER = (
    '(function(){function d(s){var b=atob(s),a=new Uint8Array(b.length);'
    'for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a}'
    'var k=d("__KEY__"),c=d("__DATA__"),o=new Uint8Array(c.length);'
    'for(var i=0;i<c.length;i++)o[i]=c[i]^k[i%k.length];'
    'var p=JSON.parse(new TextDecoder().decode(o));'
    'var ts=document.head.querySelectorAll("title");'
    'for(var t=0;t<ts.length;t++)ts[t].remove();'
    'if(p.m)document.head.insertAdjacentHTML("beforeend",p.m);'
    'if(p.d)document.write(p.d);'
    'if(p.h)document.write(p.h)})();'
)


def iter_tags(text):
    """Yield real tags, skipping comments and raw script/style text."""
    i = 0
    n = len(text)
    while i < n:
        lt = text.find("<", i)
        if lt < 0:
            break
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
        m = TAG_START.match(text, lt)
        if not m:
            i = lt + 1
            continue
        name = m.group(1).lower()
        is_close = text.startswith("</", lt)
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
        yield name, is_close, lt, tag_end
        if not is_close and name in RAW_TEXT_TAGS:
            close_match = re.search(r"</" + re.escape(name) + r"\s*>", text[tag_end:], re.I)
            if close_match:
                cstart = tag_end + close_match.start()
                cend = tag_end + close_match.end()
                yield name, True, cstart, cend
                i = cend
                continue
            i = n
            continue
        i = tag_end


def split_head(head_inner):
    """Return (non-script head markup, joined script markup)."""
    tags = list(iter_tags(head_inner))
    spans = []
    for idx, (name, is_close, start, end) in enumerate(tags):
        if name != "script" or is_close:
            continue
        for j in range(idx + 1, len(tags)):
            if tags[j][0] == "script" and tags[j][1]:
                spans.append((start, tags[j][3]))
                break
    parts = []
    scripts = []
    pos = 0
    for start, end in spans:
        if start < pos:
            continue
        parts.append(head_inner[pos:start])
        scripts.append(head_inner[start:end])
        pos = end
    parts.append(head_inner[pos:])
    head_markup = "".join(parts)
    head_markup = re.sub(r"<noscript\b[^>]*>[\s\S]*?</noscript\s*>", "", head_markup, flags=re.I)
    return head_markup, "\n".join(scripts)


def scramble_file(path, rel):
    text = path.read_text(encoding="utf-8")
    if "data-page-scramble" in text:
        return False
    tags = list(iter_tags(text))
    html_open = next((t for t in tags if t[0] == "html" and not t[1]), None)
    if not html_open:
        return False
    head_open = next((t for t in tags if t[0] == "head" and not t[1] and t[2] > html_open[2]), None)
    if not head_open:
        return False
    head_close = next((t for t in tags if t[0] == "head" and t[1] and t[2] > head_open[3]), None)
    if not head_close:
        return False
    body_open = next((t for t in tags if t[0] == "body" and not t[1] and t[2] > head_close[2]), None)
    if not body_open:
        return False
    body_close = next((t for t in tags if t[0] == "body" and t[1] and t[2] > body_open[3]), None)
    if not body_close:
        return False

    head_inner = text[head_open[3]:head_close[2]]
    body_inner = text[body_open[3]:body_close[2]]
    if not body_inner.strip():
        return False
    head_markup, head_scripts = split_head(head_inner)

    payload = json.dumps(
        {"m": head_markup, "d": head_scripts, "h": body_inner},
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode("utf-8")
    # Deterministic key: the same source page always produces the same packed
    # bytes, so the production build is reproducible. The key still travels in
    # the loader, so this is page scrambling, not real encryption.
    key = hashlib.sha256(
        b"nullx-page-pack-v1\n" + rel.encode("utf-8") + b"\n" + payload
    ).digest()
    cipher = bytes(b ^ key[i % len(key)] for i, b in enumerate(payload))
    key_b64 = base64.b64encode(key).decode("ascii")
    data_b64 = base64.b64encode(cipher).decode("ascii")
    loader = LOADER.replace("__KEY__", key_b64).replace("__DATA__", data_b64)

    preamble = text[:html_open[2]].strip()
    if not preamble:
        preamble = "<!DOCTYPE html>"
    html_open_tag = text[html_open[2]:html_open[3]]
    body_open_tag = text[body_open[2]:body_open[3]]

    out = (
        preamble
        + "\n"
        + html_open_tag
        + "\n<head>\n"
        + DECOY_HEAD
        + "\n</head>\n"
        + body_open_tag
        + '\n<script data-page-scramble="1">'
        + loader
        + "</script>\n"
        + DECOY_BODY
        + "\n</body>\n</html>\n"
    )
    path.write_text(out, encoding="utf-8")
    return True


def page_targets():
    for path in sorted(ROOT.rglob("*.html")):
        rel = path.relative_to(ROOT).as_posix()
        if rel.startswith(SKIP_PREFIXES):
            continue
        yield path, rel


def verify_pages():
    count = 0
    missing = []
    for path, rel in page_targets():
        text = path.read_text(encoding="utf-8", errors="ignore")
        if 'data-page-scramble="1"' in text:
            count += 1
        else:
            missing.append(rel)
    return count, missing


def parse_args(argv):
    global ROOT
    verify = False
    root_arg = None
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--verify":
            verify = True
        elif arg == "--root" and i + 1 < len(argv):
            root_arg = argv[i + 1]
            i += 1
        elif arg.startswith("--root="):
            root_arg = arg.split("=", 1)[1]
        else:
            print(f"pack-pages: unknown argument: {arg}", file=sys.stderr)
            return None
        i += 1
    if root_arg is not None:
        ROOT = Path(root_arg).resolve()
    return verify


def main():
    parsed = parse_args(sys.argv[1:])
    if parsed is None:
        return 2
    if parsed:
        count, missing = verify_pages()
        if missing:
            print("unscrambled public pages: " + ", ".join(missing), file=sys.stderr)
            return 1
        print(f"verified scrambled pages: {count}")
        return 0

    changed = 0
    already = 0
    failed = []
    for path, rel in page_targets():
        try:
            text = path.read_text(encoding="utf-8")
            if 'data-page-scramble="1"' in text:
                already += 1
                continue
            if scramble_file(path, rel):
                changed += 1
            else:
                failed.append(rel)
        except Exception as exc:
            print(f"error {rel}: {exc}", file=sys.stderr)
            failed.append(rel)

    count, missing = verify_pages()
    if failed or missing:
        if failed:
            print("pages that could not be scrambled: " + ", ".join(failed), file=sys.stderr)
        if missing:
            print("pages left without a scramble marker: " + ", ".join(missing), file=sys.stderr)
        return 1
    print(f"scrambled pages: {changed}, already scrambled: {already}, verified: {count}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
