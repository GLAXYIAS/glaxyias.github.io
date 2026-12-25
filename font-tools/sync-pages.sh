#!/usr/bin/env bash
# Download the two self-hostable MSN builds into the repo (run by CI).
set -eu
UA="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

get() { # base out rel
  mkdir -p "$(dirname "$2/$3")"
  curl -fsSL --retry 3 --max-time 300 -A "$UA" -e "https://www.msn.com/" -o "$2/$3" "$1/$3"
  echo "$(wc -c <"$2/$3") $3"
}

Z="https://playgama.cdn.msnfun.com/9pj26p2hgv4v/v2"
ZD="lessons/french-drill-9d4b29"
for f in index.html manifest.json \
  "Build/f-262027ec0a.js" \
  "Build/f-d4711e0c05.bin" \
  "Build/f-e3292ebdfe.bin" \
  "Build/f-0a49e32ab1.bin"; do
  get "$Z" "$ZD" "$f"
done

R="https://codelab.situscms.com/game/ragdollarchers"
RD="lessons/spelling-notes-02b27d"
for f in index.html style.css logo.jpeg spinner.png vs/f-1d2131e6b8.js \
  Build/v111.loader.js \
  Build/6697b6deba8b617c67b69c55dcd07cb1.data.bin \
  Build/b3397c29f6878557c1c614cbf9e196ea.wasm.bin \
  Build/0be3c3ee7115b26e1ae28e643afdf1f2.js.bin; do
  get "$R" "$RD" "$f"
done

# Same ad-free Playgama bridge the other Playgama game uses.
cp lessons/philosophy-notes-f3c39d/f-b8a0675390.js "$ZD/f-b8a0675390.js"
echo "mirror complete"
