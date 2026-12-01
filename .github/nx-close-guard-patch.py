import io
import sys

path = 'index.html'
source = io.open(path, encoding='utf-8').read()

if 'nx-close-guard.js' in source:
    print('index.html already loads the close guard')
    sys.exit(0)

anchor = '  <script src="JS/nx-icons.js?v=1" defer></script>\n'
count = source.count(anchor)
if count != 1:
    raise SystemExit('expected the nx-icons script tag once, found %d' % count)

line = '  <script src="JS/nx-close-guard.js?v=20261201close1" defer></script>\n'
source = source.replace(anchor, anchor + line, 1)
io.open(path, 'w', encoding='utf-8', newline='').write(source)
print('index.html now loads the close guard')
