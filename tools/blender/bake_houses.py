# 第二步：在 Blender（bpy，无界面）里给 8 级民居重做材质、烘焙贴图、减面，导出 glb。
# 用法：<装了 bpy 的 python> tools/blender/bake_houses.py [级别...]
#   读 tools/blender/.cache/house{n}.json（export_houses.mjs 导出），写 assets/houses/house{n}.glb
# 每户导出：main（主体，一张烘焙图集）、lod（远景减面版，共用同一张图）、glow_window / glow_lantern（夜里会亮的部件，运行时换回发光材质）
import bpy, bmesh, json, math, os, sys, time
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CACHE = os.path.join(ROOT, 'tools', 'blender', '.cache')
OUT = os.path.join(ROOT, 'assets', 'houses')
os.makedirs(OUT, exist_ok=True)
RES = {0: 256, 1: 512, 2: 512, 3: 1024, 4: 1024, 5: 1024, 6: 1024, 7: 1024}
LOD_RATIO = 0.3

def to_blender(x, y, z):  # three（Y 朝上）→ Blender（Z 朝上）；glTF 导出时再转回来
    return (x, -z, y)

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

def build_part(part, name):
    me = bpy.data.meshes.new(name)
    P = part['P']; I = part['I']
    verts = [to_blender(P[i], P[i + 1], P[i + 2]) for i in range(0, len(P), 3)]
    faces = [(I[i], I[i + 1], I[i + 2]) for i in range(0, len(I), 3)]
    me.from_pydata(verts, [], faces)
    me.validate(clean_customdata=False)
    if part.get('R'):
        uvl = me.uv_layers.new(name='roof')
        R = part['R']
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                uvl.data[li].uv = (R[vi * 2], R[vi * 2 + 1])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    # 按角度平滑：圆柱、屋面曲线光滑，墙角保持锐利
    for p in me.polygons: p.use_smooth = True
    try: ob.modifiers.new('ws', 'WEIGHTED_NORMAL')
    except Exception: pass
    ob.data.set_sharp_from_angle(angle=math.radians(40))
    return ob

def bake_level(level):
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24
    data = json.load(open(os.path.join(CACHE, f'house{level}.json')))
    mats = {}
    bake_objs, glow_objs = [], []
    for k, part in enumerate(data['parts']):
        ob = build_part(part, f"{part['key']}_{k}")
        if part['glow']:
            ob.name = 'glow_' + part['key']; glow_objs.append(ob); continue
        mk = part['key'] + ':' + part['kind']
        if mk not in mats:
            m = bpy.data.materials.new(mk); m.use_nodes = True; nodes_for(m, part); mats[mk] = m
        ob.data.materials.append(mats[mk])
        bake_objs.append(ob)
    # 合并成一个主体
    bpy.ops.object.select_all(action='DESELECT')
    for ob in bake_objs: ob.select_set(True)
    bpy.context.view_layer.objects.active = bake_objs[0]
    for ob in bake_objs:
        bpy.context.view_layer.objects.active = ob
        for mod in list(ob.modifiers): bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.context.view_layer.objects.active = bake_objs[0]
    bpy.ops.object.join()
    main = bpy.context.view_layer.objects.active; main.name = 'main'
    # 合并同一位置的重复顶点（同材质零件之间），减小体积
    bm = bmesh.new(); bm.from_mesh(main.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(main.data); bm.free()
    # 合并顶点后重新按角度标硬边：墙角、屋脊保持棱角，圆柱、屋面曲线才平滑
    main.data.set_sharp_from_angle(angle=math.radians(35))
    # 新建烘焙用 UV
    bake_uv = main.data.uv_layers.new(name='bake')
    main.data.uv_layers.active = bake_uv
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.006, area_weight=0.0)
    bpy.ops.uv.pack_islands(margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    # 地面：只为环境光遮蔽提供接地阴影，不导出
    bpy.ops.mesh.primitive_plane_add(size=3.0, location=(0, 0, -0.001)); ground = bpy.context.object; ground.name = 'ground'
    res = RES[level]
    col_img = bpy.data.images.new('col', res, res, alpha=False); col_img.colorspace_settings.name = 'sRGB'
    ao_img = bpy.data.images.new('ao', res, res, alpha=False, float_buffer=True); ao_img.colorspace_settings.name = 'Non-Color'
    def set_target(img):
        for m in mats.values():
            nt = m.node_tree
            n = nt.nodes.get('bake_target') or nt.nodes.new('ShaderNodeTexImage'); n.name = 'bake_target'; n.image = img
            uvn = nt.nodes.get('bake_uv') or nt.nodes.new('ShaderNodeUVMap'); uvn.name = 'bake_uv'; uvn.uv_map = 'bake'
            if not n.inputs['Vector'].links: nt.links.new(uvn.outputs[0], n.inputs['Vector'])
            nt.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT'); main.select_set(True); bpy.context.view_layer.objects.active = main
    sc.render.bake.margin = 6
    set_target(col_img); sc.cycles.samples = 4
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True)
    set_target(ao_img); sc.cycles.samples = 48
    sc.world = bpy.data.worlds.new('w')
    bpy.ops.object.bake(type='AO', use_clear=True)
    nrm_img = bpy.data.images.new(f'house{level}_n', res, res, alpha=False); nrm_img.colorspace_settings.name = 'Non-Color'
    set_target(nrm_img); sc.cycles.samples = 4
    bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', use_clear=True)
    # 合成：颜色 × 环境光遮蔽（保留一点底色，不要死黑）
    c = np.array(col_img.pixels[:]).reshape(-1, 4); a = np.array(ao_img.pixels[:]).reshape(-1, 4)[:, :1]
    ao = 0.38 + 0.62 * np.clip(a, 0, 1) ** 0.8
    # col 是 sRGB 编码的像素值；在线性空间里相乘再转回去
    lin = np.where(c[:, :3] <= 0.04045, c[:, :3] / 12.92, ((c[:, :3] + 0.055) / 1.055) ** 2.4) * ao
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(np.clip(lin, 0, None), 1 / 2.4) - 0.055)
    final = bpy.data.images.new(f'house{level}', res, res, alpha=False)
    final.pixels[:] = np.concatenate([np.clip(srgb, 0, 1), np.ones((len(srgb), 1))], axis=1).ravel()
    final.file_format = 'JPEG'
    # 换成只用烘焙图的单一材质，删掉多余 UV
    bpy.data.objects.remove(ground)
    fm = bpy.data.materials.new(f'house{level}'); fm.use_nodes = True
    b = fm.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.85
    tex = fm.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = final
    fm.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
    ntex = fm.node_tree.nodes.new('ShaderNodeTexImage'); ntex.image = nrm_img
    nmap = fm.node_tree.nodes.new('ShaderNodeNormalMap'); nmap.uv_map = 'bake'
    fm.node_tree.links.new(ntex.outputs['Color'], nmap.inputs['Color']); fm.node_tree.links.new(nmap.outputs['Normal'], b.inputs['Normal'])
    main.data.materials.clear(); main.data.materials.append(fm)
    for p in main.data.polygons: p.material_index = 0
    for uvname in [u.name for u in main.data.uv_layers if u.name != 'bake']: main.data.uv_layers.remove(main.data.uv_layers[uvname])
    # 远景减面版
    lod = main.copy(); lod.data = main.data.copy(); lod.name = 'lod'; sc.collection.objects.link(lod)
    dec = lod.modifiers.new('dec', 'DECIMATE'); dec.ratio = LOD_RATIO; dec.use_collapse_triangulate = True
    bpy.ops.object.select_all(action='DESELECT'); lod.select_set(True); bpy.context.view_layer.objects.active = lod
    bpy.ops.object.modifier_apply(modifier='dec')
    lod.data.set_sharp_from_angle(angle=math.radians(35))
    # 灯窗：保留几何，材质名告诉运行时换回发光材质
    for g in glow_objs:
        gm = bpy.data.materials.get(g.name) or bpy.data.materials.new(g.name)
        g.data.materials.clear(); g.data.materials.append(gm)
    # 导出
    bpy.ops.object.select_all(action='DESELECT')
    for ob in [main, lod, *glow_objs]: ob.select_set(True)
    path = os.path.join(OUT, f'house{level}.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_image_format='WEBP', export_image_quality=82,
                              export_apply=True, export_yup=True, export_normals=True, export_texcoords=True, export_materials='EXPORT',
                              export_animations=False, export_extras=False)
    tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    print(f'house{level}: 主体 {tri(main)} 三角形，远景 {tri(lod)}，灯窗 {len(glow_objs)} 块，贴图 {res}²，{os.path.getsize(path) // 1024} KB，用时 {time.time() - t0:.1f} 秒', flush=True)

levels = [int(a) for a in sys.argv[1:]] or list(range(8))
for lv in levels: bake_level(lv)
