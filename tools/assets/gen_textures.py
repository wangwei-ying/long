# 用生图 API 生成中式建筑材质贴图（写实、无缝平铺），并推算高度图、粗糙度图
# 用法：OPENAI_IMAGE_KEY=... python3 tools/assets/gen_textures.py [名字...]   不给名字就全生成（已有的跳过，加 --force 重生）
# 输出 tools/assets/tex/<名字>_diff.jpg、_disp.jpg、_rough.jpg（bake_assets.py 的精绘模式读这些）
import base64, json, os, sys, urllib.request
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'tools', 'assets', 'tex')
os.makedirs(OUT, exist_ok=True)

COMMON = ('Seamless tileable texture, photorealistic material scan, perfectly flat orthographic view straight at the surface, '
          'no perspective, no horizon, no objects, evenly diffuse overcast lighting with no cast shadows, the material fills the entire frame edge to edge. ')
# 名字 → (提示词, 平均粗糙度)
TEXTURES = {
    'cn_roof_tiles': ('Traditional Chinese small grey clay roof tiles (xiao qing wa) seen from directly above: parallel vertical channels of overlapping '
                      'concave tiles separated by rows of convex cover tiles, dark blue-grey fired clay, weathered, faint lichen and moss, rain stains.', 0.7),
    'cn_lime_wall': ('Traditional Huizhou Chinese whitewashed lime plaster wall, off-white, uniform overall with soft subtle grey water stains, '
                     'very faint hairline cracks and fine trowel texture, no large patches, no distinct features, homogeneous.', 0.9),
    'cn_grey_brick': ('Traditional Chinese blue-grey fired bricks (qing zhuan) laid in running bond, thin pale lime mortar joints, worn edges, '
                      'subtle color variation between bricks, slightly weathered.', 0.85),
    'cn_red_lacquer': ('Weathered vermilion red lacquered wood of an old Chinese temple column, vertical wood grain visible under cracked and faded '
                       'cinnabar paint, small chips revealing dark brown wood.', 0.55),
    'cn_old_wood': ('Old dark brown weathered wooden boards of a traditional Chinese house, vertical planks with worn grain, dry cracks, '
                    'dust in the seams.', 0.85),
    'cn_bluestone': ('Old Chinese bluestone flagstone paving seen from above: many irregular random-sized grey-blue stone slabs of varied shapes, '
                     'worn smooth by centuries of footsteps, narrow dark joints with soil and tiny moss, slight color variation per stone.', 0.75),
    'cn_rammed_earth': ('Traditional Chinese rammed earth wall (hang tu) with faint horizontal compaction layers, ochre brown soil mixed with small '
                        'pebbles and bits of straw, slightly eroded.', 0.95),
    'cn_thatch': ('Old rice-straw thatched roof seen from above, dense weathered golden-grey straw strands all running in one direction, '
                  'uniform, homogeneous, no distinct patches or features.', 0.95),
}


def generate(prompt):
    key = os.environ['OPENAI_IMAGE_KEY']
    body = json.dumps({'model': os.environ.get('IMAGE_MODEL', 'gpt-image-2'), 'prompt': COMMON + prompt, 'size': '1024x1024', 'quality': 'high', 'n': 1}).encode()
    req = urllib.request.Request('https://api.openai.com/v1/images/generations', data=body,
                                 headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=300) as r:
        d = json.load(r)
    return Image.open(__import__('io').BytesIO(base64.b64decode(d['data'][0]['b64_json']))).convert('RGB')


def make_tileable(img, band=0.18):
    """把图错开半幅，再在原图接缝附近淡入：四边就能接上（适合不规则的材质，规则图案只在接缝带略有重影）"""
    a = np.asarray(img, dtype=np.float32)
    h, w = a.shape[:2]
    b = np.roll(np.roll(a, h // 2, axis=0), w // 2, axis=1)   # 错开后，原来的四边跑到了中间十字上
    # 权重：靠近图边（错开后的图在这里没有接缝）用错开图，其余用原图
    def edge(n):
        x = np.abs(np.arange(n) - (n - 1) / 2) / ((n - 1) / 2)   # 中心 0，边上 1
        return np.clip((x - (1 - band * 2)) / (band * 2), 0, 1)
    m = np.maximum(edge(h)[:, None], edge(w)[None, :])
    m = m * m * (3 - 2 * m)
    out = a * (1 - m[..., None]) + b * m[..., None]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def derive(img, rough_mean):
    g = np.asarray(img.convert('L'), dtype=np.float32) / 255
    # 高度：亮度去掉大尺度明暗（高通）后归一
    blur = np.asarray(img.convert('L').filter(ImageFilter.GaussianBlur(24)), dtype=np.float32) / 255
    hgt = g - blur
    hgt = (hgt - hgt.min()) / max(1e-4, hgt.max() - hgt.min())
    hgt = np.asarray(Image.fromarray((hgt * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), dtype=np.float32) / 255
    # 粗糙度：缝里、暗处更糙，平整亮面略光
    rough = np.clip(rough_mean + (0.5 - hgt) * 0.25, 0.05, 1)
    return (Image.fromarray((hgt * 255).astype(np.uint8)), Image.fromarray((rough * 255).astype(np.uint8)))


def main():
    force = '--force' in sys.argv
    names = [a for a in sys.argv[1:] if not a.startswith('--')] or list(TEXTURES)
    for n in names:
        path = os.path.join(OUT, f'{n}_diff.jpg')
        if os.path.exists(path) and not force:
            print(n, '已有，跳过'); continue
        prompt, rm = TEXTURES[n]
        raw = generate(prompt)
        raw.save(os.path.join(OUT, f'{n}_raw.png'))
        tile = make_tileable(raw)
        tile.save(path, quality=92)
        hgt, rough = derive(tile, rm)
        hgt.save(os.path.join(OUT, f'{n}_disp.jpg'), quality=92)
        rough.save(os.path.join(OUT, f'{n}_rough.jpg'), quality=92)
        print(n, '完成', flush=True)


if __name__ == '__main__':
    main()
