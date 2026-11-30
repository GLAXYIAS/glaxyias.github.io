#!/usr/bin/env python3
"""Rewrite the admin PM log into conversation cards and wire in the new assets."""
from pathlib import Path

root = Path(".")
js_path = root / "chat" / "chat.js"
html_path = root / "chat" / "chat.html"
block_path = root / ".github" / "nx-pm-block.js"

js = js_path.read_text(encoding="utf-8")
if "nxTogglePmOlder" in js:
    print("chat.js already patched")
else:
    start = js.index("    // --- ADMIN MASTER PM LOG ---")
    end = js.index("    window.deletePrivateMsg = async (id) => {", start)
    block = block_path.read_text(encoding="utf-8")
    js = js[:start] + block + js[end:]
    js_path.write_text(js, encoding="utf-8")
    print("chat.js patched ->", len(js), "bytes")

html = html_path.read_text(encoding="utf-8")
needle = '    <link rel="stylesheet" href="lightbox.css">\n'
if "nx-pm-log.css" not in html:
    html = html.replace(
        needle,
        needle
        + '    <link rel="stylesheet" href="nx-pm-log.css?v=20261130pmcards1">\n'
        + '    <link rel="stylesheet" href="nx-image-filter.css?v=20261130nudefilter1">\n',
        1,
    )
if 'chat.js?v=20261127-ipspam1' in html:
    html = html.replace(
        '<script src="chat.js?v=20261127-ipspam1"></script>',
        '<script src="chat.js?v=20261130pmcards1"></script>',
        1,
    )
media = '<script src="nx-chat-media.js?v=20261129media1"></script>'
if "nx-image-filter.js" not in html:
    html = html.replace(
        media,
        media + '\n<script src="nx-image-filter.js?v=20261130nudefilter1"></script>',
        1,
    )
html_path.write_text(html, encoding="utf-8")
print("chat.html patched ->", len(html), "bytes")

problems = [
    token
    for token in (
        "nx-pm-log.css",
        "nx-image-filter.css",
        "nx-image-filter.js",
        "chat.js?v=20261130pmcards1",
    )
    if token not in html
]
if problems:
    raise SystemExit("missing from chat.html: " + ", ".join(problems))
print("all chat.html tags present")
