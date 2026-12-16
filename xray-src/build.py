import json, os, re, subprocess, zipfile
from pnglib import decode_png, encode_png_rgba, png_rgba_pixels

# The official game page embeds assets.epk as an inline Brotli payload.
page = "https://glaeesas.github.io/eaglercraft-games-1/Eaglercraft%2026.2%20Official%202026-11.html"
raw_page = subprocess.run(["curl", "-fsSL", page], check=True, capture_output=True).stdout
m = re.search(rb'<' + b'script type="application/octet-stream" id="eag-inline-assets-br"[^>]*>\s*(.*?)\s*</' + b'script>', raw_page, re.S)
assert m, "inline assets payload not found"
with open("assets-br.b64", "wb") as f:
    f.write(m.group(1))
subprocess.run(["node", "-e",
    "const fs=require('fs'),zlib=require('zlib');"
    "fs.writeFileSync('assets.epk',zlib.brotliDecompressSync("
    "Buffer.from(fs.readFileSync('assets-br.b64','utf8'),'base64')));"],
    check=True)

def load_epk(path):
    s = open(path, "rb").read()
    files = {}
    pos = 0
    while True:
        i = s.find(b">FILE", pos)
        if i < 0:
            break
        p = i + 5
        n = 0
        shift = 0
        while True:
            b = s[p]
            p += 1
            n |= (b & 0x7f) << shift
            if not (b & 0x80):
                break
            shift += 7
        name = s[p:p + n].decode("utf-8", "replace")
        p += n
        size = int.from_bytes(s[p:p + 4], "big")
        p += 8
        length = size - 5
        files[name] = s[p:p + length]
        pos = p + length + 1
    return files

files = load_epk("assets.epk")
models = [line.strip() for line in open("xray-src/models.txt") if line.strip()]

def collect(model, seen=None):
    if seen is None: seen = set()
    if model in seen: return set()
    seen.add(model)
    p = "assets/minecraft/models/" + model + ".json"
    if p not in files: return set()
    d = json.loads(files[p]); tex = set()
    for k, v in d.get("textures", {}).items():
        if isinstance(v, str) and not v.startswith("#"): tex.add(v)
    if "parent" in d:
        par = d["parent"]
        par = par.split(":", 1)[1] if par.startswith("minecraft:") else par
        tex |= collect(par, seen)
    return tex

texs = set()
for m in models: texs |= collect("block/" + m)
paths = sorted({"assets/minecraft/textures/" + t.replace("minecraft:", "") + ".png" for t in texs})
assert len(paths) == 100, "expected 100 filler textures, got " + str(len(paths))

base = "downloads/xray-build"
os.makedirs(base + "/assets/minecraft/shaders/core", exist_ok=True)

meta = {
    "id": "xray262",
    "name": "X-Ray 26.2",
    "version": "1.2.0",
    "description": "Toggle X-Ray on and off with the X key in Eaglercraft 26.2.",
    "authors": ["Glaxyias"],
    "icon": "icon.png",
    "main": "main.lua",
    "api": 1,
    "minecraft": ["26.2", "26.3"],
}
with open(base + "/metadata.json", "w") as f:
    json.dump(meta, f, indent=2)

for src, dst in [
    ("xray-src/main.lua", "main.lua"),
    ("xray-src/terrain.fsh", "assets/minecraft/shaders/core/terrain.fsh"),
    ("xray-src/lightmap.fsh", "assets/minecraft/shaders/core/lightmap.fsh"),
]:
    with open(src, "rb") as a, open(base + "/" + dst, "wb") as b:
        b.write(a.read())

# Mod icon: a small blue diamond on a dark checker background.
icon = bytearray()
for y in range(64):
    for x in range(64):
        r, g, b, a = 18, 22, 30, 255
        if ((x // 8) + (y // 8)) % 2 == 0:
            r, g, b = 23, 28, 38
        dist = abs(x - 31.5) / 21.0 + abs(y - 31.5) / 25.0
        if dist <= 1.0:
            if dist > 0.86:
                r, g, b = 10, 45, 70
            else:
                t = y / 63.0
                r, g, b = int(70 + 80 * (1 - t)), int(205 + 40 * (1 - t)), 245
                if x + y < 54:
                    r, g, b = 190, 250, 255
        icon += bytes((r, g, b, a))
with open(base + "/icon.png", "wb") as f:
    f.write(png_rgba_pixels(64, 64, bytes(icon)))

# Mark filler-block textures: alpha 254/255 (or 188/255 for uniform-alpha textures).
for p in paths:
    w, h, rows = decode_png(files[p])
    alphas = {a for row in rows for r, g, b, a in row}
    uniform_mark = None
    if len(alphas) == 1:
        only = next(iter(alphas))
        if only not in (0, 255):
            uniform_mark = 188 if only == 190 else only - 1
    out = []
    for row in rows:
        orow = []
        for r, g, b, a in row:
            if a == 255: a = 254
            elif a == 0: pass
            elif uniform_mark is not None: a = uniform_mark
            orow.append((r, g, b, a))
        out.append(orow)
    dst = base + "/" + p
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, "wb") as f:
        f.write(encode_png_rgba(w, h, out))

out = "downloads/xray-eaglercraft-26.2.zip"
if os.path.exists(out):
    os.remove(out)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, dirs, names in os.walk(base):
        dirs.sort()
        for name in sorted(names):
            full = os.path.join(root, name)
            z.write(full, os.path.relpath(full, base))
print("built", out, os.path.getsize(out), "bytes")
