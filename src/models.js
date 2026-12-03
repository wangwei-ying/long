// 模型：全部来自 Blender 烘焙好的资源（assets/models/*.glb + assets/manifest.json），运行时不再拼模型。
// 烘焙源头在 tools/assets/（程序建模 → export_assets.mjs → bake_assets.py）。
// 这里只做：加载、克隆模板、按清单挂上会动的部分（货堆开关、动物、叶团和炊烟的着色器面片、粟苗实例）
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { applyDetail, applySnow } from './materials.js';
import { spriteMesh } from './trees.js';

export const LOD_DIST = 26;
// 夜里会亮的材质：窗户（带窗棂纹样）、灯笼
export const glowMats = [];
const glow = (color, emissive) => { const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0, roughness: 0.6, metalness: 0 }); glowMats.push(m); return m; };
const GLOW = { window: applyDetail(glow(0x6b5a3a, 0xffc46b), 'lattice'), lantern: applyDetail(glow(0xb2302a, 0xff5a2a), 'plain') };

let manifest = null;
const T = {};          // 模型名 → 模板（gltf 场景）
const MAT = {};        // 模型名 → 它那一份材质（全城同款共用，后台换高清贴图时直接改它）
export const assetStats = { count: 0, bytes: 0, ms: 0 };
// 下载地址：单页版用内嵌的 data URL；网页版先从本站取，取不到再走 jsDelivr 的 GitHub 镜像（国内访问 github.io 不稳时）
const MIRRORS = ['cdn', 'fastly', 'gcore'].map(h => `https://${h}.jsdelivr.net/gh/wangwei-ying/long@main/`);
const sources = rel => {
  const inline = typeof window !== 'undefined' && window.__ASSETS?.[rel];
  return inline ? [inline] : [`assets/${rel}`, ...MIRRORS.map(m => `${m}assets/${rel}`)];
};
// 单页版内嵌的资源直接解码，不用 fetch（预览页的内容安全策略不许页面发请求）
async function inlineBytes(rel) {
  const d = typeof window !== 'undefined' && window.__ASSETS?.[rel];
  if (!d || !d.startsWith('data:')) return null;   // 多文件版给的是相对地址，照常 fetch
  const bin = atob(d.slice(d.indexOf(',') + 1)), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  if (!d.startsWith('data:application/gzip')) return u.buffer;
  // 用浏览器自带的 gzip 解压（Response 只是读流，不发请求），再还原打包时转置差分过的几何
  return unpackGlb(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
// 单页版的 glb：tools/pack_dist.py 把顶点按字节转置 + 逐顶点差分、索引按差分 + zigzag + 字节转置，好让 gzip 压得更小。这里原样还原
function unpackGlb(buf) {
  const dv = new DataView(buf);
  if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546C67) return buf;
  const jlen = dv.getUint32(12, true);
  const js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jlen)));
  const marks = js.extras?.jsPack;
  if (!marks) return buf;
  const bin = 20 + jlen + 8, u8 = new Uint8Array(buf);
  for (const m of marks) {
    const v = js.bufferViews[m.view], off = bin + (v.byteOffset || 0), len = v.byteLength, src = u8.slice(off, off + len);
    if (m.kind === 'vertex') {
      const st = m.stride, n = len / st;
      for (let c = 0; c < st; c++) { let acc = 0; const base = c * n; for (let r = 0; r < n; r++) { acc = (acc + src[base + r]) & 255; u8[off + r * st + c] = acc; } }
    } else {
      const sz = m.size, n = len / sz;
      let prev = 0;
      for (let r = 0; r < n; r++) {
        let z = 0;
        for (let b = sz - 1; b >= 0; b--) z = z * 256 + src[b * n + r];
        prev += z % 2 ? -(z + 1) / 2 : z / 2;
        let val = prev;
        for (let b = 0; b < sz; b++) { u8[off + r * sz + b] = val % 256; val = Math.floor(val / 256); }
      }
    }
  }
  return buf;
}
// 每个地址最多试两次，每次 40 秒超时
async function fetchAsset(rel, as = 'arrayBuffer') {
  const inline = await inlineBytes(rel);
  if (inline) return as === 'json' ? JSON.parse(new TextDecoder().decode(inline)) : inline;
  let last = null;
  for (const url of sources(rel)) for (let k = 0; k < 2; k++) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 40000);
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res[as]();
    } catch (e) { last = e; await new Promise(r => setTimeout(r, 400 * (k + 1))); }
    finally { clearTimeout(timer); }
  }
  throw new Error(`${rel}：${last?.name === 'AbortError' ? '下载超时' : last?.message || last}`);
}

export async function loadAssets(onProgress = () => {}) {
  const t0 = performance.now();
  manifest = await fetchAsset('manifest.json', 'json');
  const loader = new GLTFLoader();
  // 单页版内嵌的模型没有 meshopt 压缩，就不加载解压器（它要用 WebAssembly，严格的安全策略下会报错）
  if (!window.__ASSETS) loader.setMeshoptDecoder((await import('../vendor/addons/meshopt_decoder.module.js')).MeshoptDecoder);
  const names = Object.keys(manifest.assets);
  let done = 0, next = 0;
  // 同时最多下 6 个，免得网络不好时一下子全挤爆
  const worker = async () => {
    while (next < names.length) {
      const n = names[next++];
      const buf = await fetchAsset(`models/${n}.glb`);
      assetStats.bytes += buf.byteLength;
      try { T[n] = prepare(n, (await loader.parseAsync(buf, '')).scene); }
      catch (e) { throw new Error(`models/${n}.glb 解析失败：${e.message}`); }
      onProgress(++done / names.length, n);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  assetStats.count = names.length;
  assetStats.ms = Math.round(performance.now() - t0);
}

// 先下低清、进游戏后后台补高清：assets/models_hd/ 里是精绘大图集版（清单 index.json），
// 下好一个就把它的贴图换进那一份共用材质，全城同款建筑一起变清晰。取不到就一直用低清，不报错
export const hdStats = { total: 0, done: 0, bytes: 0 };
export async function upgradeTextures(onProgress = () => {}) {
  if (typeof window !== 'undefined' && window.__ASSETS && !window.__ASSETS['models_hd/index.json']) return;   // 单页版没带高清
  let names;
  try { names = (await fetchAsset('models_hd/index.json', 'json')).filter(n => MAT[n]); } catch { return; }
  hdStats.total = names.length;
  const loader = new GLTFLoader();
  if (!window.__ASSETS) loader.setMeshoptDecoder((await import('../vendor/addons/meshopt_decoder.module.js')).MeshoptDecoder);
  let next = 0;
  const worker = async () => {
    while (next < names.length) {
      const n = names[next++];
      try {
        const buf = await fetchAsset(`models_hd/${n}.glb`);
        hdStats.bytes += buf.byteLength;
        let src = null;
        (await loader.parseAsync(buf, '')).scene.traverse(o => { if (!src && o.isMesh && o.material.map) src = o.material; });
        const mat = MAT[n];
        if (src) for (const k of ['map', 'normalMap', 'roughnessMap']) {
          if (!src[k] || !mat[k]) continue;   // 低清高清带的贴图种类一致；不一致就不换，免得重编着色器
          const old = mat[k]; src[k].anisotropy = k === 'map' ? 8 : 4; mat[k] = src[k]; old.dispose();
        }
      } catch (e) { console.warn(`高清贴图 ${n} 没取到，继续用低清`, e.message); }
      onProgress(++hdStats.done / names.length, n);
    }
  };
  await Promise.all([worker(), worker()]);   // 同时只下两个，不跟游戏抢带宽
}

// 压缩后的模型：带名字的节点下挂着网格，网格带一个反量化变换。把这层变换烘进几何（转成浮点），网格归位，
// 之后「名字节点 → 网格」的关系就简单了：腿的关节、货堆开关、实例池都直接用
function flatten(mesh) {
  mesh.updateMatrix();
  const m = mesh.matrix, src = mesh.geometry, g = new THREE.BufferGeometry(), v = new THREE.Vector3();
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const conv = (attr, f) => { const a = new Float32Array(attr.count * attr.itemSize); for (let i = 0; i < attr.count; i++) f(attr, i, a); return new THREE.BufferAttribute(a, attr.itemSize); };
  g.setAttribute('position', conv(src.attributes.position, (at, i, a) => { v.fromBufferAttribute(at, i).applyMatrix4(m); a.set([v.x, v.y, v.z], i * 3); }));
  if (src.attributes.normal) g.setAttribute('normal', conv(src.attributes.normal, (at, i, a) => { v.fromBufferAttribute(at, i).applyMatrix3(nm).normalize(); a.set([v.x, v.y, v.z], i * 3); }));
  if (src.attributes.uv) g.setAttribute('uv', conv(src.attributes.uv, (at, i, a) => { a[i * 2] = at.getX(i); a[i * 2 + 1] = at.getY(i); }));
  if (src.index) g.setIndex(src.index);
  g.computeBoundingSphere();
  mesh.geometry = g;
  mesh.position.set(0, 0, 0); mesh.quaternion.identity(); mesh.scale.set(1, 1, 1); mesh.updateMatrix();
}
const roleOf = o => { for (let p = o; p; p = p.parent) if (p.name && /^(glow__|pile__|cargo__|fill__|leg__|main|lod|body|inner)/.test(p.name)) return p.name; return ''; };

// 每个模型一套材质：烘焙图集 + 油画笔触（随画风切换）；灯窗换回发光材质
function prepare(name, scene) {
  let mat = null;
  const meshes = []; scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) flatten(o);
  scene.traverse(o => {
    if (!o.isMesh) return;
    const role = roleOf(o);
    if (role.startsWith('glow__')) { o.material = GLOW[role.slice(6)] || GLOW.window; o.userData.glow = true; return; }
    const m = o.material;
    if (m.map && !mat) {
      m.map.anisotropy = 4;
      // 精绘烘焙的模型带粗糙度贴图（glTF 的 metallicRoughness，粗糙度在 G 通道）
      mat = new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap || null, roughnessMap: m.roughnessMap || null, roughness: m.roughnessMap ? 1 : 0.85, metalness: 0, side: THREE.DoubleSide });
      if (m.roughnessMap) m.map.anisotropy = 8;
      if (m.normalMap) mat.normalScale.copy(m.normalScale);
      MAT[name] = mat;
      applyDetail(mat, 'plain');
      if (['building', 'prop', 'trunk', 'ruin'].includes(manifest.assets[name].cat)) applySnow(mat);   // 冬天屋顶、树枝积雪
    }
  });
  const cat = manifest.assets[name].cat, shadow = cat !== 'geom';
  scene.traverse(o => {
    if (!o.isMesh) return;
    if (mat && !o.userData.glow) o.material = mat;
    o.castShadow = shadow && !(cat === 'animal' && /hen|chicken|duck|goose/.test(name));
    o.receiveShadow = true;
  });
  return scene;
}
const inst = name => { if (!T[name]) throw new Error(`没有模型 ${name}`); return T[name].clone(true); };
const named = (root, prefix) => { const out = []; root.traverse(o => { if (o.name.startsWith(prefix)) out.push(o); }); return out; };

// ---------- 建筑 ----------
export function buildingAsset(type, level = 0, size = 1) { return type === 'house' ? `house${level}` : type === 'ruin' ? `ruin${size}` : manifest.assets[type] ? type : `${type}${Math.min(2, level)}`; }   // 大工程按期数换模型
// opt.instanced：主体、远景版、灯窗不挂在建筑上，交给渲染器的实例池（同款建筑一次画完）；
// 列在 userData.statics 里：[{ key, role, geo, mat, rel }]，rel 是它相对建筑原点的矩阵
export function makeBuilding(type, level = 0, size = 1, opt = {}) {
  const name = buildingAsset(type, level, size), M = manifest.assets[name];
  const g = new THREE.Group(), body = inst(name);
  g.add(body);
  g.userData.asset = name;
  const main = body.getObjectByName('main'), lod = body.getObjectByName('lod');
  if (opt.instanced) {
    body.updateMatrixWorld(true);
    const statics = [];
    for (const node of [main, lod, ...named(body, 'glow__')]) {
      if (!node) continue;
      const role = node === main ? 'main' : node === lod ? 'lod' : 'glow';
      node.traverse(o => { if (o.isMesh) statics.push({ key: `${name}|${node.name}|${o.name}`, role, geo: o.geometry, mat: o.material, rel: o.matrixWorld.clone() }); });
      node.parent.remove(node);
    }
    g.userData.statics = statics;
    g.userData.hasLod = !!lod;
  } else if (main && lod) {   // 主体 + 远景减面版
    const L = new THREE.LOD(), hi = new THREE.Group();
    main.parent.remove(main); lod.parent.remove(lod);
    hi.add(main); for (const gl of named(body, 'glow__')) { gl.parent.remove(gl); hi.add(gl); }
    L.addLevel(hi, 0); L.addLevel(lod, LOD_DIST);
    body.add(L);
  }
  // 货堆：按库存显示几件
  const piles = {};
  for (const o of named(body, 'pile__')) { const [, key, i] = o.name.split('__'); (piles[key] ||= [])[+i] = o; o.visible = false; }
  g.userData.piles = piles;
  g.userData.spots = M.spots || [];
  // 叶团（院里的树、竹）与炊烟：着色器面片
  if (M.sprites?.length) g.add(spriteMesh(M.sprites));
  if (M.activeSprites?.length) { const smoke = spriteMesh(M.activeSprites); g.add(smoke); g.userData.activeOnly = [smoke]; }
  // 圈里、院里的动物
  if (M.animals?.length) {
    g.userData.animals = M.animals.map(a => {
      const obj = makeAnimal(a.kind);
      obj.position.set(a.x, 0, a.z); obj.rotation.y = a.ry;
      if (a.plough) {   // 农田：水牛拉犁，农夫扶犁
        const p = inst('plough'), farmer = makeWalker('hoe');
        farmer.position.set(0, 0, -0.42); p.add(farmer);
        obj.add(p); obj.userData.plough = p;
      }
      g.add(obj);
      return { obj, kind: a.kind, bounds: a.bounds, mode: a.mode };
    });
  }
  // 粟苗、牧草：同一株几何的实例，颜色随长势变
  if (M.crops) {
    const geo = T[M.crops.asset].getObjectByProperty('isMesh', true).geometry;
    const mat = applyDetail(new THREE.MeshStandardMaterial({ color: { grass: 0x7f9a48, rice: 0x5f9a3a, wheat: 0x6f9a3a }[M.crops.asset] || 0x5d8a3a, roughness: 0.9, side: THREE.DoubleSide }), 'plain');
    const im = new THREE.InstancedMesh(geo, mat, M.crops.count);
    im.instanceMatrix.array.set(M.crops.matrices); im.instanceMatrix.needsUpdate = true;
    im.castShadow = true; im.receiveShadow = true;
    const crops = new THREE.Group(); crops.add(im); g.add(crops);
    g.userData.crops = crops; g.userData.cropMat = mat;
  }
  return g;
}

// ---------- 步行者（含作坊工位上的姿势） ----------
export function makeWalker(kind) {
  const name = `walker_${kind}`, M = manifest.assets[name];
  const g = new THREE.Group(), body = inst(name);
  g.add(body);
  g.userData.inner = body.getObjectByName('inner') || body;
  const cargo = {};
  for (const o of named(body, 'cargo__')) { cargo[o.name.slice(7)] = o; o.visible = false; }
  if (Object.keys(cargo).length) g.userData.cargo = cargo;
  const fill = {};
  for (const o of named(body, 'fill__')) { const [, key, i] = o.name.split('__'); (fill[key] ||= [])[+i] = o; o.visible = false; }
  if (Object.keys(fill).length) g.userData.fill = fill;
  if (M.animals?.length) g.userData.animals = M.animals.map(a => {
    const an = makeAnimal(a.kind);
    an.position.set(a.x, a.y, a.z); an.rotation.y = a.ry; an.scale.setScalar(a.s);
    g.add(an);
    return an;
  });
  return g;
}

// ---------- 家禽家畜：身子 + 可摆动的腿 ----------
export function makeAnimal(kind) {
  const a = new THREE.Group(), body = inst(`animal_${kind}`);
  a.add(body);
  a.userData.body = body.getObjectByName('body') || body;
  a.userData.legs = named(body, 'leg__').sort((x, y) => +x.name.slice(5) - +y.name.slice(5));
  a.userData.kind = kind;
  return a;
}

// ---------- 小件、地图树 ----------
export const makeProp = name => inst(name);
export function treeVariants() {
  return manifest.trees.map((t, i) => {
    const mesh = T[`trunk${i}`].getObjectByProperty('isMesh', true);
    const V = a => new THREE.Vector3(...a);
    return { kind: t.kind, geo: mesh.geometry, mat: mesh.material, center: V(t.center), clusters: t.clusters.map(c => ({ p: V(c.p), s: c.s, t: c.t })) };
  });
}
