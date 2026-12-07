import re
import urllib.request
from pathlib import Path

BASE = 'https://raw.githubusercontent.com/GLAXYIAS/glaxyias.github.io/main/'

def get(path):
    with urllib.request.urlopen(BASE + path) as r:
        return r.read().decode('utf-8')

def put(path, text):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding='utf-8')

index = get('index.html')
start = index.index('<div id="nx-auth-gate"')
end = index.index('<div id="educational-cloak"')
gate = index[start:end].rstrip() + '\n'

js = get('JS/nx-auth.js')
js = js.replace(
    "    if (/failed to fetch|network|load failed/i.test(message)) {\n"
    "      return 'Cannot reach the sign-in server. Check your internet and try again.';\n"
    "    }\n"
    "    if (/blocked/i.test(message)) {\n"
    "      return 'This network is blocked. You cannot sign in from here.';\n"
    "    }",
    "    if (/blocked/i.test(message)) {\n"
    "      return 'This network is blocked. You cannot sign in from here.';\n"
    "    }\n"
    "    if (/failed to fetch|network|load failed/i.test(message)) {\n"
    "      return 'Cannot reach the sign-in server. Check your internet and try again.';\n"
    "    }"
)
js = js.replace(
    "            if (!res.ok || !data || data.success !== true || !data.user) {\n"
    "              throw errorFrom(res, data, 'Incorrect credentials.');\n"
    "            }\n"
    "            if (data.needsPasswordReset) {\n"
    "              return { needsReset: true, data: data };\n"
    "            }",
    "            if (data && data.needsPasswordReset) {\n"
    "              return { needsReset: true, data: data };\n"
    "            }\n"
    "            if (!res.ok || !data || data.success !== true || !data.user) {\n"
    "              throw errorFrom(res, data, 'Incorrect credentials.');\n"
    "            }"
)
marker = "    if (mode !== 'signup' && name.length > 30) {"
pos = js.index(marker)
pos = js.index("    if (!password) {\n", pos)
js = js[:pos] + "    if (!password && mode === 'signup') {\n" + js[pos + len("    if (!password) {\n"):]
put('JS/nx-auth.js', js)

for path in ('index.html', 'chat/chat.html', 'Login/login.html'):
    put(path, get(path).replace('nx-auth.js?v=20261207users4', 'nx-auth.js?v=20261207users5'))

for path in ('Settings/settings.html', 'Settings/newsettings.html', 'calculator/index.html'):
    page = get(path)
    page = page.replace('</head>', '  <link rel="stylesheet" href="/CSS/nx-auth.css?v=20261207auth8">\n  <script src="/JS/nx-auth.js?v=20261207users5"></script>\n</head>', 1)
    match = re.search(r'<body[^>]*>', page)
    if not match:
        raise SystemExit('No body in ' + path)
    page = page[:match.end()] + '\n\n' + gate + page[match.end():]
    put(path, page)

print('done')
