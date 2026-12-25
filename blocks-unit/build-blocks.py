import json, os, re, subprocess, zipfile
from png_codec import decode_png, encode_png_rgba, png_rgba_pixels

# The official game page embeds assets.epk as an inline Brotli payload.
local_epk = os.environ.get("XRAY_LOCAL_EPK")
if local_epk:
    epk_path = local_epk
else:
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
    epk_path = "assets.epk"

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

files = load_epk(epk_path)
models = [line.strip() for line in open("blocks-unit/block-list.txt") if line.strip()]

def resolve_model(model, seen=None):
    if seen is None: seen = set()
    if model in seen: return {}, None
    seen.add(model)
    p = "assets/minecraft/models/" + model + ".json"
    if p not in files: return {}, None
    d = json.loads(files[p])
    tex = {}
    parent = d.get("parent")
    if parent:
        par = parent.split(":", 1)[1] if parent.startswith("minecraft:") else parent
        tex, _ = resolve_model(par, seen)
    tex.update(d.get("textures", {}))
    return tex, d

def resolve_tex(tex, key):
    v = tex[key]
    for _ in range(10):
        if isinstance(v, str) and v.startswith("#"):
            v = tex[v[1:]]
        else:
            return v
    raise ValueError("texture reference loop: " + key)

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
    "version": "1.4.0",
    "description": "Toggle X-Ray on and off with the X key in Eaglercraft 26.2. Reload the page after installing.",
    "authors": ["Glaxyias"],
    "icon": "icon.png",
    "main": "main.lua",
    "api": 1,
    "minecraft": ["26.2"],
}
with open(base + "/metadata.json", "w") as f:
    json.dump(meta, f, indent=2)

for src, dst in [
    ("blocks-unit/module.lua", "main.lua"),
    ("blocks-unit/terrain.fsh", "assets/minecraft/shaders/core/terrain.fsh"),
    ("blocks-unit/lightmap.fsh", "assets/minecraft/shaders/core/lightmap.fsh"),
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

# Mark filler-block textures with a wireframe mask in the alpha channel:
#   opaque textures: wireframe line = 254, interior = 253
#   semi-transparent textures (ice, alpha 190): line = 188, interior = 187
#   cutout pixels (alpha 0) stay 0
# The terrain shader discards interior texels while X-Ray is on, so only the
# texture-coloured wireframe remains. With X-Ray off, both values render normally.
def is_wire(lx, ly):
    # Block border plus a center cross, so a missing block (hole) is visible too.
    return lx in (0, 15) or ly in (0, 15) or lx == 8 or ly == 8

for p in paths:
    w, h, rows = decode_png(files[p])
    alphas = {a for row in rows for r, g, b, a in row}
    uniform_mark = None
    if len(alphas) == 1:
        only = next(iter(alphas))
        if only not in (0, 255):
            assert only == 190, "unexpected uniform alpha in " + p
            uniform_mark = 188
    out = []
    for y, row in enumerate(rows):
        orow = []
        for x, (r, g, b, a) in enumerate(row):
            if a == 0:
                pass
            elif uniform_mark is not None:
                a = uniform_mark if is_wire(x % 16, y % 16) else uniform_mark - 1
            elif a == 255:
                a = 254 if is_wire(x % 16, y % 16) else 253
            else:
                raise AssertionError("unexpected alpha %d in %s" % (a, p))
            orow.append((r, g, b, a))
        out.append(orow)
    dst = base + "/" + p
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, "wb") as f:
        f.write(encode_png_rgba(w, h, out))

# Ore models: keep the normal cube (with cullface) and add a second, identical
# cube with no cullface. Unculled quads are always drawn, even when the ore is
# fully buried in stone. Its texture is marked with alpha 252, so the terrain
# shader hides the inner cube while X-Ray is off and shows it while X-Ray is on.
ORE_MODELS = [
    "coal_ore", "copper_ore", "diamond_ore", "emerald_ore", "gold_ore",
    "iron_ore", "lapis_ore", "redstone_ore",
    "deepslate_coal_ore", "deepslate_copper_ore", "deepslate_diamond_ore",
    "deepslate_emerald_ore", "deepslate_gold_ore", "deepslate_iron_ore",
    "deepslate_lapis_ore", "deepslate_redstone_ore",
    "nether_gold_ore", "nether_quartz_ore", "ancient_debris",
]
DIRS = ["down", "up", "north", "south", "west", "east"]
filler_tex_paths = set(paths)
marked_ore_textures = {}

for ore in ORE_MODELS:
    assert ore not in models, "ore is also a filler model: " + ore
    tex, _ = resolve_model("block/" + ore)
    assert tex, "missing ore model: " + ore
    face_tex = {d: resolve_tex(tex, d) for d in DIRS}
    particle = resolve_tex(tex, "particle") if "particle" in tex else face_tex["north"]
    inner = {}
    for t in sorted(set(face_tex.values())):
        assert t.startswith("minecraft:"), "bad texture name " + t
        rel = t.split(":", 1)[1]
        src_path = "assets/minecraft/textures/" + rel + ".png"
        assert src_path in files, "missing ore texture " + src_path
        assert src_path not in filler_tex_paths, "ore texture is also filler: " + src_path
        base_name = rel.split("/")[-1]
        marked_rel = "block/xray_inner_" + base_name
        dst_path = base + "/assets/minecraft/textures/" + marked_rel + ".png"
        if dst_path not in marked_ore_textures:
            w, h, rows = decode_png(files[src_path])
            out = []
            for row in rows:
                orow = []
                for r, g, b, a in row:
                    assert a in (0, 255), "unexpected ore alpha in " + src_path
                    orow.append((r, g, b, 252 if a > 0 else 0))
                out.append(orow)
            os.makedirs(os.path.dirname(dst_path), exist_ok=True)
            with open(dst_path, "wb") as f:
                f.write(encode_png_rgba(w, h, out))
            marked_ore_textures[dst_path] = True
        inner[t] = "minecraft:" + marked_rel
    textures = {"particle": particle}
    for d in DIRS:
        textures["outer_" + d] = face_tex[d]
        textures["inner_" + d] = inner[face_tex[d]]
    outer_faces = {d: {"texture": "#outer_" + d, "cullface": d} for d in DIRS}
    inner_faces = {d: {"texture": "#inner_" + d} for d in DIRS}
    model = {
        "parent": "minecraft:block/block",
        "textures": textures,
        "elements": [
            {"from": [0, 0, 0], "to": [16, 16, 16], "faces": outer_faces},
            {"from": [0, 0, 0], "to": [16, 16, 16], "faces": inner_faces},
        ],
    }
    dst = base + "/assets/minecraft/models/block/" + ore + ".json"
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, "w") as f:
        json.dump(model, f, separators=(",", ":"))

out = "resources/study-kit.zip"
if os.path.exists(out):
    os.remove(out)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, dirs, names in os.walk(base):
        dirs.sort()
        for name in sorted(names):
            full = os.path.join(root, name)
            z.write(full, os.path.relpath(full, base))
print("built", out, os.path.getsize(out), "bytes")
