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

def to_blender(x, y, z):  # three（Y 朝上）→ Blender（Z 朝上）；glTF 导出时再转回来
    return (x, -z, y)

def res_for(name, cat, size):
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
        if kind == 'tile':  # 青苔、雨痕
            moss = math_('GREATER_THAN', noise(obj.outputs['Object'], 4.0, 4), 0.62)
            col = mix_color(col, mul_color(col, math_('ADD', 0, 0.9)), 0.0)
            col = mix_color(col, (0.16, 0.2, 0.12, 1), math_('MULTIPLY', moss, 0.35))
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
        ao_img = bpy.data.images.new('ao', res, res, alpha=False, float_buffer=True); ao_img.colorspace_settings.name = 'Non-Color'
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
