# 第四步：高清 / 低清分开。精绘烘焙（JS_HQ=1）的大图集模型挪到 assets/models_hd/，
# assets/models/ 里换成贴图缩到四分之一的低清版：启动只下低清，进游戏后后台再补高清贴图（src/models.js 的 upgradeTextures）。
# 用法：python3 tools/assets/split_hd.py [模型名...]   不给名字就处理 assets/models/ 里所有带 1024 以上贴图的模型
# 要在 compress.mjs 之后跑（读的是压缩过的 glb，会先解压再缩图，最后两份都重新压缩）
import io, json, os, struct, subprocess, sys, tempfile
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from shrink_textures import shrink

MODELS = os.path.join(ROOT, 'assets', 'models')
HD = os.path.join(ROOT, 'assets', 'models_hd')
GLTFPACK = os.path.join(ROOT, 'node_modules', '.bin', 'gltfpack')
SCALE, QUALITY = 0.25, 78


def max_texture(path):
    data = open(path, 'rb').read()
    off, js, binc = 12, None, b''
    while off < len(data):
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A: js = json.loads(chunk)
        elif ctype == 0x004E4942: binc = chunk
        off += 8 + clen
    best = 0
    for im in js.get('images', []):
        v = js['bufferViews'][im['bufferView']]
        raw = binc[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
        best = max(best, max(Image.open(io.BytesIO(raw)).size))
    return best


def main():
    os.makedirs(HD, exist_ok=True)
    names = sys.argv[1:] or sorted(f[:-4] for f in os.listdir(MODELS) if f.endswith('.glb'))
    index = set()
    idx_path = os.path.join(HD, 'index.json')
    if os.path.exists(idx_path): index = set(json.load(open(idx_path)))
    tmp = tempfile.mkdtemp()
    for n in names:
        src = os.path.join(MODELS, f'{n}.glb')
        if max_texture(src) < 1024:
            continue   # 已是低清（或本来就是小图），跳过
        hd = os.path.join(HD, f'{n}.glb')
        os.replace(src, hd)
        plain, small = os.path.join(tmp, f'{n}.glb'), os.path.join(tmp, f'{n}.s.glb')
        subprocess.run([GLTFPACK, '-i', hd, '-o', plain, '-kn', '-km', '-noq'], check=True, capture_output=True)   # 解压成浮点几何，免得重压时二次量化
        shrink(plain, small, SCALE, QUALITY)
        subprocess.run([GLTFPACK, '-i', small, '-o', src, '-cc', '-kn', '-km'], check=True, capture_output=True)
        index.add(n)
        print(f'{n}: 高清 {os.path.getsize(hd) // 1024} KB → 低清 {os.path.getsize(src) // 1024} KB', flush=True)
    json.dump(sorted(index), open(idx_path, 'w'))


if __name__ == '__main__':
    main()
