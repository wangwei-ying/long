# 第二步：在 Blender（bpy，无界面）里给所有模型重做材质、烘焙图集、减面，导出 glb。
# 用法：<装了 bpy 的 python> tools/assets/bake_assets.py [模型名...]   不给名字就全烘
#   读 tools/assets/.cache/<模型>.json（export_assets.mjs 导出），写 assets/models/<模型>.glb
# 同一模型的所有部件共用一张图集；主体合并成一块，货堆、货物、腿等保留成单独节点（运行时开关或摆动）
import bpy, bmesh, json, math, os, sys, time, glob
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CACHE = os.path.join(ROOT, 'tools', 'assets', '.cache')
OUT = os.path.join(ROOT, 'assets', 'models')
os.makedirs(OUT, exist_ok=True)
LOD_RATIO = 0.3
# 精绘：用 Poly Haven（CC0）的真实贴图做表面细节（tools/assets/fetch_textures.sh 下载到 tools/assets/tex/）
# 设环境变量 JS_HQ=1 时启用：倒角、真实贴图、2048 烘焙、另烘粗糙度
TEX_DIR = os.path.join(ROOT, 'tools', 'assets', 'tex')
HQ = os.environ.get('JS_HQ') == '1' and os.path.isdir(TEX_DIR)
# 材质种类 → (贴图, 每格重复次数)。一格约十米。贴图由 gen_textures.py 用生图 API 生成（中式写实：白灰墙、青砖、朱漆、青石板、小青瓦…）
TEX = {
    'plaster': ('cn_lime_wall', 3.5), 'stone': ('cn_grey_brick', 4.0), 'paving': ('cn_bluestone', 3.0),
    'wood': ('cn_old_wood', 5.0), 'timber': ('cn_red_lacquer', 5.0), 'thatch': ('cn_thatch', 3.0), 'earth': ('cn_rammed_earth', 3.0),
}
ROOF_TEX, ROOF_REP = 'cn_roof_tiles', (15 / 11.0, 17 / 40.0)   # 生成的瓦面一张约 11 垄、40 层
_img_cache, _mean_cache = {}, {}
def tex_img(name, kind):
    key = f'{name}_{kind}'
    try:
        if key in _img_cache and _img_cache[key].name in bpy.data.images: return _img_cache[key]
    except ReferenceError: pass   # 换模型时场景清空，缓存里的图已被释放
    path = os.path.join(TEX_DIR, f'{name}_{kind}.jpg')
    if not os.path.exists(path): path = os.path.join(TEX_DIR, f'{name}_{kind}_2k.jpg')
    img = bpy.data.images.load(path, check_existing=True)
    if kind != 'diff': img.colorspace_settings.name = 'Non-Color'
    _img_cache[key] = img
    return img
def tex_mean(name, kind):
    key = f'{name}_{kind}'
    if key not in _mean_cache:
        a = np.array(tex_img(name, kind).pixels[:], dtype=np.float32).reshape(-1, 4)[::7, :3]
        _mean_cache[key] = np.maximum(a.mean(axis=0), 1e-3)
    return _mean_cache[key]

def to_blender(x, y, z):  # three（Y 朝上）→ Blender（Z 朝上）；glTF 导出时再转回来
    return (x, -z, y)

def res_for(name, cat, size):
    if HQ and cat == 'building': return 2048
    if cat == 'building':
        if name.startswith('house'): return 768 if int(name[5:]) >= 3 else 512
        if name.startswith(('drumtower', 'wenmiao')): return 1024 if name.endswith('2') else 768   # 大工程：落成的模型细节多
        return {1: 512, 2: 768, 3: 512}.get(size, 512)
    return {'walker': 128, 'animal': 128, 'trunk': 128, 'prop': 64}.get(cat, 128)

# ---------- 材质节点 ----------
def nodes_for(mat, part):
    nt = mat.node_tree; N = nt.nodes; L = nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    bsdf = N.new('ShaderNodeBsdfPrincipled')
    L.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    bsdf.inputs['Roughness'].default_value = part['rough']
    base = N.new('ShaderNodeRGB'); base.outputs[0].default_value = (*part['color'], 1)
    obj = N.new('ShaderNodeTexCoord')
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(obj.outputs['Object'], sep.inputs[0])

    def math_(op, a, b=None, v=None):
        m = N.new('ShaderNodeMath'); m.operation = op
        if isinstance(a, (int, float)): m.inputs[0].default_value = a
        else: L.new(a, m.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)): m.inputs[1].default_value = b
            else: L.new(b, m.inputs[1])
        return m.outputs[0]
    def noise(vec, scale, detail=3, rough=0.5, distort=0.0):
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = distort
        if vec is not None: L.new(vec, n.inputs['Vector'])
        return n.outputs['Fac']
    def mapping(vec, scale):
        m = N.new('ShaderNodeMapping'); m.inputs['Scale'].default_value = scale; L.new(vec, m.inputs['Vector']); return m.outputs[0]
    def mul_color(col, fac):  # col × fac（fac 是灰度）
        mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
        L.new(col, mix.inputs[6]); c = N.new('ShaderNodeCombineColor'); L.new(fac, c.inputs[0]); L.new(fac, c.inputs[1]); L.new(fac, c.inputs[2])
        L.new(c.outputs[0], mix.inputs[7]); return mix.outputs[2]
    def mix_color(a, b, fac):
        mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'
        if isinstance(fac, float): mix.inputs['Factor'].default_value = fac
        else: L.new(fac, mix.inputs['Factor'])
        if isinstance(a, tuple): mix.inputs[6].default_value = a
        else: L.new(a, mix.inputs[6])
        if isinstance(b, tuple): mix.inputs[7].default_value = b
        else: L.new(b, mix.inputs[7])
        return mix.outputs[2]
    def remap(v, lo, hi):  # v∈[0,1] → [lo,hi]
        return math_('ADD', math_('MULTIPLY', v, hi - lo), lo)

    col = base.outputs[0]
    height = None   # 凹凸高度：烘成法线贴图
    kind = part['kind']; key = part['key']
    X, Y, Z = sep.outputs[0], sep.outputs[1], sep.outputs[2]   # Blender 坐标：Z 朝上

    # ---- 精绘：真实贴图只取细节（色图除以它的平均色），整体颜色仍是模型原色 ----
    def photo(texname, vec, proj='BOX'):
        out = {}
        for k in ('diff', 'disp', 'rough'):
            t = N.new('ShaderNodeTexImage'); t.image = tex_img(texname, k); t.projection = proj
            if proj == 'BOX': t.projection_blend = 0.25
            t.interpolation = 'Linear'; L.new(vec, t.inputs['Vector']); out[k] = t.outputs['Color']
        m = tex_mean(texname, 'diff')
        norm = N.new('ShaderNodeMix'); norm.data_type = 'RGBA'; norm.blend_type = 'MULTIPLY'; norm.inputs['Factor'].default_value = 1
        L.new(out['diff'], norm.inputs[6]); norm.inputs[7].default_value = (1 / m[0], 1 / m[1], 1 / m[2], 1)
        out['detail'] = norm.outputs[2]
        bw = N.new('ShaderNodeRGBToBW'); L.new(out['disp'], bw.inputs[0]); out['h'] = bw.outputs[0]
        rbw = N.new('ShaderNodeRGBToBW'); L.new(out['rough'], rbw.inputs[0]); out['r'] = rbw.outputs[0]
        out['rmean'] = float(tex_mean(texname, 'rough').mean())
        return out
    def mul_rgb(a, b):
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
        L.new(a, mx.inputs[6]); L.new(b, mx.inputs[7]); return mx.outputs[2]
    def set_rough(ph, lo=0.25, hi=1.0):
        r = math_('MULTIPLY', ph['r'], part['rough'] / max(ph['rmean'], 0.05))
        r = math_('MINIMUM', math_('MAXIMUM', r, lo), hi)
        L.new(r, bsdf.inputs['Roughness'])
    if HQ and kind in TEX and kind not in ('tile', 'glaze'):
        texname, rep = TEX[kind]
        ph = photo(texname, mapping(obj.outputs['Object'], (rep, rep, rep)))
        if kind == 'stone':
            # 石作：朝上的面（台基、台阶面、地面）铺青石板，侧面砌青砖
            geo = N.new('ShaderNodeNewGeometry'); gs = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], gs.inputs[0])
            top = math_('GREATER_THAN', gs.outputs[2], 0.7)
            ph2 = photo('cn_bluestone', mapping(obj.outputs['Object'], (3.0, 3.0, 3.0)))
            ph = dict(ph, detail=mix_color(ph['detail'], ph2['detail'], top),
                      h=math_('ADD', ph['h'], math_('MULTIPLY', math_('SUBTRACT', ph2['h'], ph['h']), top)),
                      r=math_('ADD', ph['r'], math_('MULTIPLY', math_('SUBTRACT', ph2['r'], ph['r']), top)))
        col = mul_rgb(col, ph['detail'])
        if kind == 'plaster':
            # 白灰墙：斑驳剥落处露出青砖、墙根返潮泥渍、檐下雨痕
            ph2 = photo('cn_grey_brick', mapping(obj.outputs['Object'], (4.0, 4.0, 4.0)))
            # 只在墙脚一带零星剥落（墙脚返潮最容易掉皮）
            low = math_('LESS_THAN', math_('ADD', Z, math_('MULTIPLY', noise(obj.outputs['Object'], 9, 2), 0.12)), 0.2)
            peel = math_('MULTIPLY', math_('GREATER_THAN', noise(obj.outputs['Object'], 7.0, 4, 0.55), 0.68), low)
            col = mix_color(col, mul_rgb(mul_color(base.outputs[0], math_('ADD', 0, 0.42)), ph2['detail']), math_('MULTIPLY', peel, 0.85))
            grime = math_('LESS_THAN', math_('ADD', Z, math_('MULTIPLY', noise(obj.outputs['Object'], 12, 2), 0.05)), 0.07)
            col = mix_color(col, mul_color(col, math_('ADD', 0, 0.55)), math_('MULTIPLY', grime, 0.8))
            streak = math_('MULTIPLY', noise(mapping(obj.outputs['Object'], (30, 30, 1.5)), 1.0, 2), 1.0)
            col = mix_color(col, mul_color(col, math_('ADD', 0, 0.82)), math_('MULTIPLY', math_('GREATER_THAN', streak, 0.62), 0.5))
            height = math_('ADD', ph['h'], math_('MULTIPLY', peel, 0.4))
        else:
            height = ph['h']
        set_rough(ph)
        L.new(col, bsdf.inputs['Base Color'])
        bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.8 if kind in ('stone', 'paving', 'thatch') else 0.5
        bump.inputs['Distance'].default_value = 0.006
        L.new(height, bump.inputs['Height']); L.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
        return bsdf
    if kind in ('tile', 'glaze') and part.get('R'):
        uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'roof'
        rs = N.new('ShaderNodeSeparateXYZ'); L.new(uv.outputs[0], rs.inputs[0])
        u, s = rs.outputs[0], rs.outputs[1]
        row = remap(math_('COSINE', math_('MULTIPLY', u, 2 * math.pi * 15)), 0.5, 1.0)        # 瓦垄
        course = math_('FRACT', math_('MULTIPLY', s, 17))
        course = math_('SMOOTH_MIN', math_('MULTIPLY', course, 3.3), 1.0, 0.2) if False else math_('MINIMUM', math_('MULTIPLY', course, 3.3), 1.0)
        shade = math_('ADD', math_('MULTIPLY', row, 0.6 if kind == 'tile' else 0.45), math_('MULTIPLY', course, 0.18))
        shade = math_('ADD', shade, 0.34 if kind == 'tile' else 0.5)
        height = math_('ADD', math_('MULTIPLY', row, 0.7), math_('MULTIPLY', course, 0.3))
        jitter = remap(noise(mapping(obj.outputs['Object'], (40, 40, 40)), 1.0, 1), 0.9, 1.08)
        col = mul_color(col, math_('MULTIPLY', shade, jitter))
        if HQ:
            # 瓦面质感：瓦片的釉色、风化、青苔，沿屋面 UV 铺（一垄宽约一片瓦）
            ruv = N.new('ShaderNodeMapping'); ruv.inputs['Scale'].default_value = (ROOF_REP[0], ROOF_REP[1], 1); L.new(uv.outputs[0], ruv.inputs['Vector'])
            ph = photo(ROOF_TEX, ruv.outputs[0], proj='FLAT')
            gray = N.new('ShaderNodeRGBToBW'); L.new(ph['detail'], gray.inputs[0])
            col = mix_color(col, mul_rgb(col, ph['detail']), 0.75 if kind == 'tile' else 0.3)
            height = math_('ADD', height, math_('MULTIPLY', ph['h'], 0.35))
            set_rough(ph, 0.3 if kind == 'glaze' else 0.5)
        if kind == 'tile':  # 青苔、雨痕
            mr = N.new('ShaderNodeMapRange'); mr.clamp = True   # 细碎、边缘柔和的青苔，只把瓦色往暗绿里压
            L.new(noise(obj.outputs['Object'], 10.0, 4), mr.inputs['Value']); mr.inputs['From Min'].default_value = 0.6; mr.inputs['From Max'].default_value = 0.75
            tint = N.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'MULTIPLY'; tint.inputs['Factor'].default_value = 1
            L.new(col, tint.inputs[6]); tint.inputs[7].default_value = (0.85, 1.0, 0.62, 1)
            col = mix_color(col, tint.outputs[2], math_('MULTIPLY', mr.outputs['Result'], 0.55))
    elif kind == 'thatch':
        rs = mapping(obj.outputs['Object'], (70, 70, 6))
        st = noise(rs, 1.0, 2, 0.6, 2.0)
        col = mul_color(col, remap(st, 0.62, 1.15))
        height = st
        col = mix_color(col, (0.18, 0.15, 0.09, 1), math_('MULTIPLY', math_('GREATER_THAN', noise(obj.outputs['Object'], 5.0, 3), 0.62), 0.35))
    elif kind in ('wood', 'timber', 'bark'):
        w = N.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'Z'
        w.inputs['Scale'].default_value = 28; w.inputs['Distortion'].default_value = 6; w.inputs['Detail'].default_value = 3
        L.new(obj.outputs['Object'], w.inputs['Vector'])
        col = mul_color(col, remap(w.outputs['Fac'], 0.78 if kind != 'timber' else 0.88, 1.08))
        height = math_('MULTIPLY', w.outputs['Fac'], 0.4)
    elif kind == 'earth':
        w = N.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'Z'
        w.inputs['Scale'].default_value = 40; w.inputs['Distortion'].default_value = 3
        L.new(obj.outputs['Object'], w.inputs['Vector'])
        col = mul_color(col, math_('MULTIPLY', remap(w.outputs['Fac'], 0.85, 1.05), remap(noise(obj.outputs['Object'], 30, 4), 0.85, 1.1)))
    elif kind in ('stone', 'paving'):
        b = N.new('ShaderNodeTexBrick'); b.inputs['Scale'].default_value = 14 if kind == 'stone' else 10
        b.inputs['Mortar Size'].default_value = 0.025; b.inputs['Color1'].default_value = (1, 1, 1, 1); b.inputs['Color2'].default_value = (0.82, 0.8, 0.78, 1)
        b.inputs['Mortar'].default_value = (0.45, 0.43, 0.4, 1)
        L.new(obj.outputs['Object'], b.inputs['Vector'])
        col = mix_color(col, mul_color(col, b.outputs['Color']), 1.0)
        height = b.outputs['Fac']
        col = mul_color(col, remap(noise(obj.outputs['Object'], 20, 4), 0.85, 1.1))
    elif kind == 'plaster':
        col = mul_color(col, remap(noise(obj.outputs['Object'], 25, 5, 0.6), 0.9, 1.04))
        grime = math_('LESS_THAN', math_('ADD', Z, math_('MULTIPLY', noise(obj.outputs['Object'], 12, 2), 0.06)), 0.09)   # 墙根泥渍
        col = mix_color(col, mul_color(col, math_('ADD', 0, 0.62)), math_('MULTIPLY', grime, 0.8))
    elif kind == 'painted':
        # 额枋彩画：青绿为主，朱红点缀，沿长度方向分段
        ramp = N.new('ShaderNodeValToRGB'); r = ramp.color_ramp; r.interpolation = 'CONSTANT'
        r.elements[0].position = 0.0; r.elements[0].color = (0.12, 0.32, 0.36, 1)
        r.elements[1].position = 0.4; r.elements[1].color = (0.16, 0.42, 0.28, 1)
        e = r.elements.new(0.7); e.color = (0.62, 0.16, 0.1, 1)
        e = r.elements.new(0.85); e.color = (0.8, 0.62, 0.22, 1)
        t = math_('FRACT', math_('MULTIPLY', math_('ADD', X, Y), 7.0))
        L.new(t, ramp.inputs[0]); col = ramp.outputs[0]
    else:
        col = mul_color(col, remap(noise(obj.outputs['Object'], 18, 3), 0.9, 1.08))
    # 统一的油画笔触：方向性的短笔痕，冷暖微变
    if not HQ:
        brush = noise(mapping(obj.outputs['Object'], (9, 9, 60)), 1.0, 2, 0.5, 1.2)
        col = mul_color(col, remap(brush, 0.9, 1.08))
    L.new(col, bsdf.inputs['Base Color'])
    if height is not None:
        bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.6; bump.inputs['Distance'].default_value = 0.004
        L.new(height, bump.inputs['Height']); L.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return bsdf


def build_obj(part, name):
    me = bpy.data.meshes.new(name)
    P = part['P']; I = part['I']
    me.from_pydata([to_blender(P[i], P[i + 1], P[i + 2]) for i in range(0, len(P), 3)], [], [(I[i], I[i + 1], I[i + 2]) for i in range(0, len(I), 3)])
    me.validate(clean_customdata=False)
    if part.get('R'):
        uvl = me.uv_layers.new(name='roof'); R = part['R']
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index; uvl.data[li].uv = (R[vi * 2], R[vi * 2 + 1])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = to_blender(*part.get('loc', [0, 0, 0]))
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(40))
    return ob

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = name; ob.data.name = name
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(ob.data); bm.free()
    ob.data.set_sharp_from_angle(angle=math.radians(35))
    return ob

def decimate(ob, ratio):
    d = ob.modifiers.new('dec', 'DECIMATE'); d.ratio = ratio; d.use_collapse_triangulate = True
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier='dec')
    ob.data.set_sharp_from_angle(angle=math.radians(35))

def srgb_to_lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lin_to_srgb(c): return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.clip(c, 0, None), 1 / 2.4) - 0.055)

def bake_asset(name):
    t0 = time.time()
    data = json.load(open(os.path.join(CACHE, f'{name}.json')))
    cat = data['cat']
    man = json.load(open(os.path.join(ROOT, 'assets', 'manifest.json')))['assets'].get(name, {})
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.world = bpy.data.worlds.new('w')
    mats, roles = {}, {}
    for k, part in enumerate(data['parts']):
        ob = build_obj(part, f"{part['role']}#{k}")
        role = part['role']
        roles.setdefault(role, []).append(ob)
        if role.startswith('glow__') or role == 'geom':
            m = bpy.data.materials.get(role if role != 'geom' else name) or bpy.data.materials.new(role if role != 'geom' else name)
            ob.data.materials.append(m); continue
        mk = part['key'] + ':' + part['kind']
        if mk not in mats:
            m = bpy.data.materials.new(mk); m.use_nodes = True; nodes_for(m, part); mats[mk] = m
        ob.data.materials.append(mats[mk])
    # 小件先减面（球体分段太细）
    if cat in ('walker', 'animal', 'trunk'):
        for role, objs in roles.items():
            for o in objs:
                if len(o.data.polygons) > 120: decimate(o, 0.45 if cat != 'trunk' else 0.5)   # 树干大半被叶团遮住，地图大了树多，减一半面
    bake = [o for r, objs in roles.items() if not (r.startswith('glow__') or r == 'geom') for o in objs]
    if HQ and cat == 'building':
        for o in bake:
            if len(o.data.polygons) > 400: continue   # 屋顶等曲面本来就够细
            bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = 0.006; bv.segments = 2; bv.limit_method = 'ANGLE'
            bv.angle_limit = math.radians(40); bv.use_clamp_overlap = True
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier='bevel')
    final_mat = None
    if bake:
        # 所有要烘焙的部件一起展 UV、共用一张图集
        for o in bake:
            uv = o.data.uv_layers.new(name='bake'); o.data.uv_layers.active = uv
        bpy.ops.object.select_all(action='DESELECT')
        for o in bake: o.select_set(True)
        bpy.context.view_layer.objects.active = bake[0]
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.008, area_weight=0.0)
        bpy.ops.uv.pack_islands(margin=0.006)
        bpy.ops.object.mode_set(mode='OBJECT')
        res = res_for(name, cat, man.get('size', 1))
        ground = None
        if cat in ('building', 'walker', 'animal', 'trunk'):
            bpy.ops.mesh.primitive_plane_add(size=4.0, location=(0, 0, -0.001)); ground = bpy.context.object
        col_img = bpy.data.images.new('col', res, res, alpha=False)
        ao_res = res // 2 if res >= 2048 else res   # 环境光遮蔽很柔，大图集用半分辨率烘焙再放大，省四分之三时间
        ao_img = bpy.data.images.new('ao', ao_res, ao_res, alpha=False, float_buffer=True); ao_img.colorspace_settings.name = 'Non-Color'
        def set_target(img):
            for m in mats.values():
                nt = m.node_tree
                n = nt.nodes.get('bake_target') or nt.nodes.new('ShaderNodeTexImage'); n.name = 'bake_target'; n.image = img
                uvn = nt.nodes.get('bake_uv') or nt.nodes.new('ShaderNodeUVMap'); uvn.name = 'bake_uv'; uvn.uv_map = 'bake'
                if not n.inputs['Vector'].links: nt.links.new(uvn.outputs[0], n.inputs['Vector'])
                nt.nodes.active = n
        bpy.ops.object.select_all(action='DESELECT')
        for o in bake: o.select_set(True)
        bpy.context.view_layer.objects.active = bake[0]
        sc.render.bake.margin = 4 if res <= 128 else 6
        set_target(col_img); sc.cycles.samples = 4
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True)
        set_target(ao_img); sc.cycles.samples = 32 if res >= 512 else 16
        bpy.ops.object.bake(type='AO', use_clear=True)
        nrm_img = None
        if cat == 'building':
            nrm_img = bpy.data.images.new(f'{name}_n', res, res, alpha=False); nrm_img.colorspace_settings.name = 'Non-Color'
            set_target(nrm_img); sc.cycles.samples = 2
            bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', use_clear=True)
            nrm_img.scale(res // 2, res // 2)   # 法线贴图半分辨率，省体积
        rough_img = None
        if HQ and cat == 'building':
            rough_img = bpy.data.images.new(f'{name}_r', res, res, alpha=False); rough_img.colorspace_settings.name = 'Non-Color'
            set_target(rough_img); sc.cycles.samples = 2
            bpy.ops.object.bake(type='ROUGHNESS', use_clear=True)
            rough_img.scale(res // 2, res // 2)
        if ao_res != res: ao_img.scale(res, res)
        c = np.array(col_img.pixels[:]).reshape(-1, 4); a = np.array(ao_img.pixels[:]).reshape(-1, 4)[:, :1]
        ao = 0.38 + 0.62 * np.clip(a, 0, 1) ** 0.8
        srgb = lin_to_srgb(srgb_to_lin(c[:, :3]) * ao)
        final = bpy.data.images.new(name, res, res, alpha=False)
        final.pixels[:] = np.concatenate([np.clip(srgb, 0, 1), np.ones((len(srgb), 1))], axis=1).ravel()
        if ground: bpy.data.objects.remove(ground)
        final_mat = bpy.data.materials.new(name); final_mat.use_nodes = True
        b = final_mat.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.85
        tex = final_mat.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = final
        final_mat.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
        if rough_img:
            rt = final_mat.node_tree.nodes.new('ShaderNodeTexImage'); rt.image = rough_img
            sepc = final_mat.node_tree.nodes.new('ShaderNodeSeparateColor')
            final_mat.node_tree.links.new(rt.outputs['Color'], sepc.inputs[0]); final_mat.node_tree.links.new(sepc.outputs['Green'], b.inputs['Roughness'])
        if nrm_img:
            ntex = final_mat.node_tree.nodes.new('ShaderNodeTexImage'); ntex.image = nrm_img
            nmap = final_mat.node_tree.nodes.new('ShaderNodeNormalMap'); nmap.uv_map = 'bake'
            final_mat.node_tree.links.new(ntex.outputs['Color'], nmap.inputs['Color']); final_mat.node_tree.links.new(nmap.outputs['Normal'], b.inputs['Normal'])
        for o in bake:
            o.data.materials.clear(); o.data.materials.append(final_mat)
            for p in o.data.polygons: p.material_index = 0
            for un in [u.name for u in o.data.uv_layers if u.name != 'bake']: o.data.uv_layers.remove(o.data.uv_layers[un])
    # 按身份合并、命名
    out = []
    for role, objs in roles.items():
        if role.startswith('leg__'):
            for o in objs: o.name = role; o.data.name = role
            out.extend(objs); continue
        name_ = {'static': 'main', 'inner': 'inner_body'}.get(role, role)
        out.append(join(objs, name_))
    obj = {o.name: o for o in out}
    if 'main' in obj and cat == 'building' and len(obj['main'].data.polygons) > 1500:
        lod = obj['main'].copy(); lod.data = obj['main'].data.copy(); lod.name = 'lod'; sc.collection.objects.link(lod)
        decimate(lod, LOD_RATIO); out.append(lod)
    if cat == 'walker':   # 身体、货物挂在 inner 下（运行时 inner 上下颠、前后俯仰）
        inner = bpy.data.objects.new('inner', None); sc.collection.objects.link(inner)
        for o in out: o.parent = inner
        out.append(inner)
    bpy.ops.object.select_all(action='DESELECT')
    for o in out: o.select_set(True)
    path = os.path.join(OUT, f'{name}.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_image_format='WEBP', export_image_quality=80,
                              export_apply=True, export_yup=True, export_normals=True, export_texcoords=True, export_materials='EXPORT',
                              export_animations=False, export_extras=False)
    tris = sum(len(p.vertices) - 2 for o in out if o.type == 'MESH' for p in o.data.polygons)
    print(f'{name}: {len(out)} 节点 {tris} 三角形 {os.path.getsize(path) // 1024} KB {time.time() - t0:.1f}s', flush=True)

names = sys.argv[1:] or sorted(os.path.basename(p)[:-5] for p in glob.glob(os.path.join(CACHE, '*.json')))
for n in names:
    try: bake_asset(n)
    except Exception as e: print(f'{n}: 失败 {e}', flush=True)
