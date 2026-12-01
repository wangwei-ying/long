# 单页版专用：把 glb 压得更小，好放进预览页的 16 MB 上限（网页版用的 assets/ 原文件不动）。
# 1. 内嵌贴图重新编码成 WebP（缩小一点、画质略降）
# 2. 顶点数据按字节转置 + 逐顶点差分，索引按差分 + zigzag + 字节转置——数据长度不变，只是 gzip 压得更狠；
#    浏览器里 src/models.js 读 extras.jsPack 原样还原（纯 JS，不用 WebAssembly，严格的内容安全策略下也能跑）
# 用法：python3 tools/pack_dist.py 输入.glb 输出.glb [贴图缩放 0.75] [WebP 画质 72]
import io, json, struct, sys
import numpy as np
from PIL import Image

def read_glb(path):
    d = open(path, 'rb').read()
    assert struct.unpack_from('<I', d, 0)[0] == 0x46546C67, '不是 glb'
    off, js, binc = 12, None, b''
    while off < len(d):
        clen, ctype = struct.unpack_from('<II', d, off)
        ch = d[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A: js = json.loads(ch)
        elif ctype == 0x004E4942: binc = ch
        off += 8 + clen
    return js, binc

def write_glb(path, js, binc):
    jb = json.dumps(js, separators=(',', ':')).encode()
    jb += b' ' * ((4 - len(jb) % 4) % 4)
    binc = bytes(binc) + b'\0' * ((4 - len(binc) % 4) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(binc))
    out += struct.pack('<II', len(jb), 0x4E4F534A) + jb + struct.pack('<II', len(binc), 0x004E4942) + binc
    open(path, 'wb').write(out)

def pack(src, dst, scale=0.75, quality=72):
    js, binc = read_glb(src)
    views = js.get('bufferViews', [])
    images = {im['bufferView']: im for im in js.get('images', []) if 'bufferView' in im}
    index_views = {}
    for m in js.get('meshes', []):
        for p in m['primitives']:
            if 'indices' in p:
                a = js['accessors'][p['indices']]
                index_views[a['bufferView']] = a['componentType']
    out, marks = bytearray(), []
    for vi, v in enumerate(views):
        raw = binc[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
        im = images.get(vi)
        if im is not None:
            img = Image.open(io.BytesIO(raw))
            if max(img.size) > 128: img = img.resize((max(1, int(img.size[0] * scale)), max(1, int(img.size[1] * scale))), Image.LANCZOS)
            b = io.BytesIO(); img.save(b, 'WEBP', quality=quality, method=6)
            if len(b.getvalue()) < len(raw): raw = b.getvalue(); im['mimeType'] = 'image/webp'
        elif vi in index_views and index_views[vi] in (5123, 5125):
            dt = np.uint16 if index_views[vi] == 5123 else np.uint32
            size = np.dtype(dt).itemsize
            if len(raw) % size == 0:
                a = np.frombuffer(raw, dtype=dt).astype(np.int64)
                d = np.diff(a, prepend=0)
                z = ((d << 1) ^ (d >> 63)).astype(dt)
                raw = z.view(np.uint8).reshape(-1, size).T.copy().tobytes()
                marks.append({'view': vi, 'kind': 'index', 'size': size})
        elif v.get('byteStride') and len(raw) % v['byteStride'] == 0 and len(raw) >= v['byteStride'] * 4:
            st = v['byteStride']
            m = np.frombuffer(raw, dtype=np.uint8).reshape(-1, st).astype(np.int16)
            raw = np.diff(m, axis=0, prepend=0).astype(np.uint8).T.copy().tobytes()
            marks.append({'view': vi, 'kind': 'vertex', 'stride': st})
        while len(out) % 4: out.append(0)
        v['byteOffset'] = len(out); v['byteLength'] = len(raw)
        out += raw
    while len(out) % 4: out.append(0)
    js['buffers'][0]['byteLength'] = len(out)
    if marks: js.setdefault('extras', {})['jsPack'] = marks
    write_glb(dst, js, out)

if __name__ == '__main__':
    a = sys.argv[1:]
    pack(a[0], a[1], float(a[2]) if len(a) > 2 else 0.75, int(a[3]) if len(a) > 3 else 72)
