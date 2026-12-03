// 第一步：把程序建模的源头导出成 JSON（每个模型的部件 + 一份清单），交给 Blender 烘焙。
// 用法：node tools/assets/export_assets.mjs     输出 tools/assets/.cache/<模型>.json 与 assets/manifest.json
// 部件按身份分开：static（主体，烘焙后合并）、pile__货__序号（货堆，单独开关）、glow__window/lantern（夜里发光）、
// inner / cargo__货 / fill__货__序号（步行者的身体、车上的货、挑子里的货）、body / leg__序号（动物身子、可摆动的腿）、geom（只要几何，颜色在运行时定）
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { makeBuilding, makeWalker, makeAnimal, makeFlag, makePlough, makeBridge, makeOreRocks, makeBoat, makeRoadblock, M } from './source.js';
import { makeTreeVariants } from './tree_source.js';
import { BUILDINGS } from '../../src/config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE = join(ROOT, 'tools', 'assets', '.cache');
mkdirSync(CACHE, { recursive: true });
const NAME = new Map(Object.entries(M).map(([k, m]) => [m, k]));
const r4 = v => Math.round(v * 1e4) / 1e4;

// 一个网格 → 部件（顶点换算到所属节点的局部坐标）
function part(mesh, rootInv, role, loc = [0, 0, 0]) {
  const mat = mesh.material, key = NAME.get(mat) || (mat.color ? 'c' + mat.color.getHexString() : 'anon');   // 没登记名字的材质按颜色区分，免得烘焙时并成一种
  const geo = mesh.geometry, pos = geo.attributes.position, nrm = geo.attributes.normal, roof = geo.attributes.aRoof;
  const m4 = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
  const n3 = new THREE.Matrix3().getNormalMatrix(m4);
  const v = new THREE.Vector3(), P = [], N = [], R = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m4); P.push(r4(v.x - loc[0]), r4(v.y - loc[1]), r4(v.z - loc[2]));
    if (nrm) { v.fromBufferAttribute(nrm, i).applyMatrix3(n3).normalize(); N.push(r4(v.x), r4(v.y), r4(v.z)); }
    if (roof) R.push(r4(roof.getX(i)), r4(roof.getY(i)));
  }
  const I = geo.index ? Array.from(geo.index.array) : [...Array(pos.count).keys()];
  const ck = mat.customProgramCacheKey && mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? String(mat.customProgramCacheKey()) : '';
  const kind = ck.startsWith('detail-') ? ck.slice(7) : 'plain';
  return { role, loc, key, kind, color: mat.color ? [mat.color.r, mat.color.g, mat.color.b] : [0.6, 0.6, 0.6], rough: mat.roughness ?? 0.85, P, N, R: roof ? R : null, I };
}
// 叶团、炊烟：记下实例数据，运行时用着色器画
function spriteRecords(mesh, rootInv) {
  const a = mesh.geometry.attributes, n = mesh.geometry.instanceCount ?? 1, out = [];
  const m4 = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld), v = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    v.fromArray(a.iPos.array, k * 3).applyMatrix4(m4);
    out.push([r4(v.x), r4(v.y), r4(v.z), ...Array.from(a.iData.array.slice(k * 4, k * 4 + 4)).map(r4), ...Array.from(a.iMisc.array.slice(k * 4, k * 4 + 4)).map(r4)]);
  }
  return out;
}
const geomOnly = {};
const assets = {};
function save(name, cat, parts, extra = {}) {
  writeFileSync(join(CACHE, `${name}.json`), JSON.stringify({ name, cat, parts }));
  assets[name] = { cat, ...extra };
  const tris = parts.reduce((s, p) => s + p.I.length / 3, 0);
  console.log(`${name.padEnd(14)} ${cat.padEnd(8)} ${String(parts.length).padStart(3)} 块 ${String(Math.round(tris)).padStart(6)} 三角形`);
}

function exportBuilding(name, g, size) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const parts = [], man = { size, spots: g.userData.spots || [], piles: {}, sprites: [], activeSprites: [], animals: [], crops: null };
  const skip = new Set();
  for (const a of g.userData.animals || []) {
    a.obj.traverse(o => skip.add(o));
    man.animals.push({ kind: a.kind, x: r4(a.obj.position.x), z: r4(a.obj.position.z), ry: r4(a.obj.rotation.y), bounds: a.bounds, mode: a.mode, plough: !!a.obj.userData.plough });
  }
  const pileOf = new Map();
  for (const [key, list] of Object.entries(g.userData.piles || {})) { man.piles[key] = list.length; list.forEach((item, i) => item.traverse(o => pileOf.set(o, `pile__${key}__${i}`))); }
  const active = new Set(g.userData.activeOnly || []);
  g.traverse(o => {
    if (skip.has(o) || !o.isMesh) return;
    if (o.userData.sprite) { (active.has(o) ? man.activeSprites : man.sprites).push(...spriteRecords(o, inv)); return; }
    if (o.isInstancedMesh) {
      const asset = { meadow: 'grass', paddy: 'rice', wheatfield: 'wheat' }[name] || 'crop';
      geomOnly[asset] = o;
      man.crops = { asset, count: o.count, matrices: Array.from(o.instanceMatrix.array.slice(0, o.count * 16)).map(r4) };
      return;
    }
    const key = NAME.get(o.material);
    const role = pileOf.get(o) || (key === 'window' || key === 'lantern' ? `glow__${key}` : 'static');
    parts.push(part(o, inv, role));
  });
  save(name, 'building', parts, man);
}

function exportWalker(kind) {
  const g = makeWalker(kind); g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const inner = g.userData.inner, parts = [], man = { cargo: Object.keys(g.userData.cargo || {}), fill: {}, animals: [] };
  const roleOf = new Map();
  for (const [k, grp] of Object.entries(g.userData.cargo || {})) grp.traverse(o => roleOf.set(o, `cargo__${k}`));
  for (const [k, list] of Object.entries(g.userData.fill || {})) { man.fill[k] = list.length; list.forEach((o, i) => roleOf.set(o, `fill__${k}__${i}`)); }
  inner.traverse(o => { if (o.isMesh) parts.push(part(o, inv, roleOf.get(o) || 'inner')); });
  for (const a of g.userData.animals || []) man.animals.push({ kind: a.userData.kind, x: r4(a.position.x), y: r4(a.position.y), z: r4(a.position.z), ry: r4(a.rotation.y), s: r4(a.scale.x) });
  save(`walker_${kind}`, 'walker', parts, man);
}

function exportAnimal(kind) {
  const a = makeAnimal(kind); a.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(a.matrixWorld).invert();
  const parts = [];
  a.userData.body.traverse(o => { if (o.isMesh) parts.push(part(o, inv, 'body')); });
  a.userData.legs.forEach((l, i) => parts.push(part(l, inv, `leg__${i}`, [r4(l.position.x), r4(l.position.y), r4(l.position.z)])));
  save(`animal_${kind}`, 'animal', parts, { legs: a.userData.legs.length });
}

// ---------- 建筑 ----------
const SIZES = { farm: 3 };
for (let lv = 0; lv <= 7; lv++) exportBuilding(`house${lv}`, makeBuilding('house', lv, 1), 1);
for (const [t, d] of Object.entries(BUILDINGS)) {
  if (['select', 'road', 'clear', 'house', 'ruin', 'pave', 'roadblock'].includes(t)) continue;
  if (d.monument) { for (let st = 0; st < 3; st++) exportBuilding(`${t}${st}`, makeBuilding(t, st, d.size), d.size); continue; }   // 大工程：地基、起架、落成三期
  exportBuilding(t, makeBuilding(t, 0, d.size), d.size);
}
for (const s of [1, 2, 3]) exportBuilding(`ruin${s}`, makeBuilding('ruin', 0, s), s);
// ---------- 步行者（含作坊里干活的姿势） ----------
for (const k of ['immigrant', 'cart', 'hauler', 'porter', 'peddler', 'priest', 'teller', 'scholar', 'actor', 'fireman', 'watchman', 'mason', 'caravan', 'doctor', 'cartHorse', 'haulerHorse', 'taxman', 'constable',
  'hoe', 'pick', 'weave', 'stoke', 'dig', 'carry', 'work', 'serve', 'bow']) exportWalker(k);
// ---------- 家禽家畜 ----------
for (const k of ['buffalo', 'pig', 'sheep', 'dog', 'donkey', 'donkeyPacked', 'hen', 'chicken', 'duck', 'goose', 'horse']) exportAnimal(k);
// ---------- 小件 ----------
for (const [name, g] of [['flag_red', makeFlag('red')], ['flag_gold', makeFlag('gold')], ['plough', makePlough()], ['bridge', makeBridge()], ['ore_rocks0', makeOreRocks(0)], ['ore_rocks1', makeOreRocks(1)], ['boat', makeBoat()], ['roadblock', makeRoadblock()]]) {
  g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), parts = [];
  g.traverse(o => { if (o.isMesh) parts.push(part(o, inv, 'static')); });
  save(name, 'prop', parts);
}
// 粟苗、牧草：只要几何（颜色随长势在运行时变）
for (const [name, im] of Object.entries(geomOnly)) {
  const fake = new THREE.Mesh(im.geometry, im.material); fake.updateMatrixWorld(true);
  save(name, 'geom', [part(fake, new THREE.Matrix4(), 'geom')]);
}
// ---------- 地图树：15 种树干 + 叶团位置 ----------
const trees = makeTreeVariants().map((v, i) => {
  const bark = new THREE.MeshStandardMaterial({ color: 0x4d3b2d, roughness: 0.95 });
  bark.customProgramCacheKey = () => 'detail-bark';
  const mesh = new THREE.Mesh(v.geo, bark); mesh.updateMatrixWorld(true);
  save(`trunk${i}`, 'trunk', [part(mesh, new THREE.Matrix4(), 'static')]);
  return { kind: v.kind, center: [r4(v.center.x), r4(v.center.y), r4(v.center.z)], clusters: v.clusters.map(c => ({ p: [r4(c.p.x), r4(c.p.y), r4(c.p.z)], s: r4(c.s), t: c.t })) };
});
mkdirSync(join(ROOT, 'assets'), { recursive: true });
writeFileSync(join(ROOT, 'assets', 'manifest.json'), JSON.stringify({ assets, trees }));
console.log(`共 ${Object.keys(assets).length} 个模型；清单写入 assets/manifest.json`);
