# 单页版专用：把 glb 里内嵌的 WebP 贴图重新压一遍（降一点清晰度和画质），让 dist/index.html 放得进预览页的 16 MB 上限。
# 网页版（GitHub Pages）用的 assets/ 原文件不动。
# 用法：python3 tools/shrink_textures.py 输入.glb 输出.glb [缩放比例 0.75] [画质 72]
import io, json, struct, sys
from PIL import Image

def pad4(b, fill=b'\0'):
    return b + fill * ((4 - len(b) % 4) % 4)

def shrink(src, dst, scale=0.75, quality=72):
    data = open(src, 'rb').read()
    magic, ver, total = struct.unpack_from('<III', data, 0)
    assert magic == 0x46546C67, '不是 glb'
    off, js, binc = 12, None, b''
    while off < len(data):
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A: js = json.loads(chunk)
        elif ctype == 0x004E4942: binc = chunk
        off += 8 + clen
    views = js.get('bufferViews', [])
    images = {im['bufferView']: im for im in js.get('images', []) if 'bufferView' in im}
    new_bin, changed = bytearray(), 0
    for vi, v in enumerate(views):
        raw = binc[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
        im = images.get(vi)
        if im is not None and im.get('mimeType') in ('image/webp', 'image/png', 'image/jpeg'):
            img = Image.open(io.BytesIO(raw))
            w, h = img.size
            if max(w, h) > 128:
                img = img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
            out = io.BytesIO()
            img.save(out, 'WEBP', quality=quality, method=6)
            if len(out.getvalue()) < len(raw):
                raw = out.getvalue(); im['mimeType'] = 'image/webp'; changed += 1
        # 每段按 4 字节对齐
        while len(new_bin) % 4: new_bin.append(0)
        v['byteOffset'] = len(new_bin); v['byteLength'] = len(raw)
        new_bin += raw
    while len(new_bin) % 4: new_bin.append(0)
    js['buffers'][0]['byteLength'] = len(new_bin)
    jb = pad4(json.dumps(js, separators=(',', ':')).encode(), b' ')
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(new_bin))
    out += struct.pack('<II', len(jb), 0x4E4F534A) + jb + struct.pack('<II', len(new_bin), 0x004E4942) + bytes(new_bin)
    open(dst, 'wb').write(out)
    return changed

if __name__ == '__main__':
    a = sys.argv[1:]
    n = shrink(a[0], a[1], float(a[2]) if len(a) > 2 else 0.75, int(a[3]) if len(a) > 3 else 72)
    print(n)
