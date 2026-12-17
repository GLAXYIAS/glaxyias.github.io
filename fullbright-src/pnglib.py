import struct, zlib

def png_chunks(data):
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "not png"
    pos = 8
    out = []
    while pos < len(data):
        ln = struct.unpack(">I", data[pos:pos + 4])[0]
        typ = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        out.append((typ, body))
        if typ == b"IEND":
            break
    return out

def paeth(a, b, c):
    p = a + b - c
    pa = abs(p - a); pb = abs(p - b); pc = abs(p - c)
    return a if pa <= pb and pa <= pc else (b if pb <= pc else c)

def decode_png(data):
    plte = None; trns = None; idat = b""; ihdr = None
    for typ, body in png_chunks(data):
        if typ == b"IHDR": ihdr = struct.unpack(">IIBBBBB", body)
        elif typ == b"PLTE": plte = body
        elif typ == b"tRNS": trns = body
        elif typ == b"IDAT": idat += body
    w, h, bd, ct, comp, filt, inter = ihdr
    assert inter == 0, "interlaced png not supported"
    ch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ct]
    bpp_bits = ch * bd
    stride = (w * bpp_bits + 7) // 8
    bpp = max(1, (bpp_bits + 7) // 8)
    raw = zlib.decompress(idat)
    rows = []; prev = bytearray(stride); q = 0
    for y in range(h):
        ft = raw[q]; q += 1
        line = bytearray(raw[q:q + stride]); q += stride
        if ft == 1:
            for i in range(bpp, stride): line[i] = (line[i] + line[i - bpp]) & 255
        elif ft == 2:
            for i in range(stride): line[i] = (line[i] + prev[i]) & 255
        elif ft == 3:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif ft == 4:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]; c = prev[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + paeth(a, b, c)) & 255
        elif ft != 0:
            raise ValueError("bad png filter " + str(ft))
        rows.append(line); prev = line
    out = []
    for y in range(h):
        line = rows[y]; row = []; vals = []
        if bd < 8:
            for byte in line:
                for k in range(8 // bd):
                    vals.append((byte >> (8 - bd * (k + 1))) & ((1 << bd) - 1))
            vals = vals[:w * ch]
        else:
            vals = list(line)
        if ct == 3:
            for x in range(w):
                idx = vals[x]
                r = plte[idx * 3]; g = plte[idx * 3 + 1]; b = plte[idx * 3 + 2]
                a = trns[idx] if trns and idx < len(trns) else 255
                row.append((r, g, b, a))
        elif ct == 0:
            maxv = (1 << bd) - 1
            for x in range(w):
                v = vals[x]; gray = (v * 255) // maxv if bd < 8 else v
                if trns:
                    raw_t = int.from_bytes(trns[:2], "big") if len(trns) >= 2 else None
                    a = 0 if (raw_t is not None and v == raw_t) else 255
                else:
                    a = 255
                row.append((gray, gray, gray, a))
        elif ct == 4:
            for x in range(w):
                g = vals[x * 2]
                a = vals[x * 2 + 1] if bd == 8 else (vals[x * 2 + 1] * 255) // ((1 << bd) - 1)
                if bd < 8: g = (g * 255) // ((1 << bd) - 1)
                row.append((g, g, g, a))
        elif ct == 2:
            if bd == 8:
                for x in range(w): row.append((vals[x * 3], vals[x * 3 + 1], vals[x * 3 + 2], 255))
            else:
                maxv = (1 << bd) - 1
                for x in range(w):
                    row.append(((vals[x * 3] * 255) // maxv, (vals[x * 3 + 1] * 255) // maxv, (vals[x * 3 + 2] * 255) // maxv, 255))
        elif ct == 6:
            for x in range(w): row.append((vals[x * 4], vals[x * 4 + 1], vals[x * 4 + 2], vals[x * 4 + 3]))
        out.append(row)
    return w, h, out

def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)

def encode_png_rgba(w, h, rows):
    raw = bytearray()
    for row in rows:
        raw.append(0)
        for r, g, b, a in row: raw += bytes((r, g, b, a))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))

def png_rgba_pixels(w, h, pixels):
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw += pixels[y * w * 4:(y + 1) * w * 4]
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))
