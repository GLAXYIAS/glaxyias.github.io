import json, math, os, shutil, struct, zipfile, zlib

def png_chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)

def png_rgba_pixels(w, h, pixels):
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw += pixels[y * w * 4:(y + 1) * w * 4]
    return (b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + png_chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + png_chunk(b"IEND", b""))

base = "downloads/fullbright-build"
shutil.rmtree(base, ignore_errors=True)
os.makedirs(base + "/assets/minecraft/shaders/core", exist_ok=True)

meta = {
    "id": "fullbright262",
    "name": "Full Bright 26.2",
    "version": "1.0.1",
    "description": "Toggle Full Bright on and off with the G key in Eaglercraft 26.2. Makes dark places look like daytime. Reload the page after installing.",
    "authors": ["Glaxyias"],
    "icon": "icon.png",
    "main": "main.lua",
    "api": 1,
    "minecraft": ["26.2"],
}
with open(base + "/metadata.json", "w") as f:
    json.dump(meta, f, indent=2)

for src, dst in [
    ("fullbright-src/main.lua", "main.lua"),
    ("fullbright-src/lightmap.fsh", "assets/minecraft/shaders/core/lightmap.fsh"),
]:
    with open(src, "rb") as a, open(base + "/" + dst, "wb") as b:
        b.write(a.read())

# Mod icon: a bright sun on a dark checker background.
RAYS = [(math.cos(i * math.pi / 4), math.sin(i * math.pi / 4)) for i in range(8)]
icon = bytearray()
for y in range(64):
    for x in range(64):
        r, g, b, a = 18, 22, 30, 255
        if ((x // 8) + (y // 8)) % 2 == 0:
            r, g, b = 23, 28, 38
        dx = x - 31.5
        dy = y - 31.5
        dist = math.sqrt(dx * dx + dy * dy)
        is_ray = False
        for ux, uy in RAYS:
            along = dx * ux + dy * uy
            across = abs(-dx * uy + dy * ux)
            if 18.5 <= along <= 27.0 and across <= 2.1:
                is_ray = True
                break
        if is_ray:
            r, g, b = 255, 186, 48
        if dist <= 16.0:
            if dist > 14.2:
                r, g, b = 219, 118, 24
            else:
                t = max(0.0, min(1.0, (y - 17.0) / 30.0))
                r = int(255)
                g = int(242 - 92 * t)
                b = int(120 - 82 * t)
                if dist < 9.0 and dx < -2.0 and dy < -2.0:
                    r, g, b = 255, 250, 190
        icon += bytes((r, g, b, a))
with open(base + "/icon.png", "wb") as f:
    f.write(png_rgba_pixels(64, 64, bytes(icon)))

out = "downloads/fullbright-eaglercraft-26.2.zip"
if os.path.exists(out):
    os.remove(out)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, dirs, names in os.walk(base):
        dirs.sort()
        for name in sorted(names):
            full = os.path.join(root, name)
            z.write(full, os.path.relpath(full, base))
shutil.rmtree(base, ignore_errors=True)
print("built", out, os.path.getsize(out), "bytes")
