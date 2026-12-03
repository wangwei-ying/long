// 程序化建模：民居三级、水井、农田、粮仓、集市、祠庙、园林、步行者
import * as THREE from 'three';
import { applyDetail as D } from '../../src/materials.js';
import { rectRoof, polyRoof, mergeGeos, tubeGeo } from './roofs.js';
import { foliageSprite, mergeSprites } from '../../src/trees.js';
// 烘焙源头：这里是程序建模，只在 tools/assets/export_assets.mjs 里运行，导出给 Blender 烘焙；游戏运行时不再用它

const geoCache = new Map();
const cached = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };

// 所有模型材质都带油画笔触（见 materials.js 的 brushPaint）
const std = (color, r = 0.85, extra = {}) => D(new THREE.MeshStandardMaterial({ color, roughness: r, metalness: 0, ...extra }), 'plain');
export const glowMats = [];
const glow = (color, emissive) => {
  const m = std(color, 0.6, { emissive, emissiveIntensity: 0 });
  glowMats.push(m);
  return m;
};

export const M = {
  earth: D(std(0xb08a5f), 'earth'), plaster: D(std(0xece5d5), 'plaster'), plinth: D(std(0x8c877d), 'stone'), stone: D(std(0xaaa597), 'stone'),
  timber: D(std(0x9a3325, 0.6), 'timber'), wood: D(std(0x765239), 'wood'), thatch: D(std(0xbb9858, 1), 'thatch'), tile: D(std(0x535a62, 0.75), 'tile'),
  ridge: std(0x363b41, 0.7), glazeY: D(std(0xd8a535, 0.45), 'glaze'), glazeG: D(std(0x2f735f, 0.5), 'glaze'), bronze: std(0x6d5a3a, 0.4, { metalness: 0.6 }),
  door: D(std(0x5a2a1c), 'wood'), paving: D(std(0xa9a396, 0.95), 'paving'), dirt: std(0x8b7254, 1), pond: std(0x3f7f8c, 0.15),
  painted: D(std(0xffffff, 0.7), 'painted'), ridgeGold: std(0xb8862c, 0.45),
  celadon: std(0x8db5a2, 0.3), terracotta: D(std(0xa3653f, 0.75), 'earth'), soot: std(0x1e1a17, 1), cocoon: std(0xf1ece0, 0.8), lionStone: D(std(0xb9b3a4, 0.9), 'plaster'),
  leaf: std(0x4f7a35), leafDark: std(0x2f5530), bamboo: std(0x6f9a45), straw: std(0xcaa866),
  skin: std(0xe0b48a), crop: std(0x5d8a3a, 0.9),
  clothRed: std(0xa8382b), clothBlue: std(0x3d5f86), clothOchre: std(0xc08a3a), clothGreen: std(0x4d7a55),
  window: D(glow(0x6b5a3a, 0xffc46b), 'lattice'), lantern: glow(0xb2302a, 0xff5a2a),
  fish: std(0x9aa6ab, 0.35), meat: std(0x8a3b2a, 0.6), fat: std(0xe8d8c4, 0.7), teaLeaf: std(0x4f6e33, 0.8), lotus: std(0xe6a2b2, 0.6),
  ore: D(std(0x5a4840, 0.9), 'stone'), iron: std(0x34312e, 0.45, { metalness: 0.5 }), herb: std(0x7d8a4c, 0.9), herbFlower: std(0x8a6aa8, 0.8),
  lacquerRed: std(0x8e1f16, 0.22), lacquerBlack: std(0x1c1614, 0.18), pig: std(0x6a5a52, 0.85), net: std(0x3a3a34, 0.95), hay: std(0xc9a85a, 1),
};

function boxGeo(w, h, d) { return cached(`b${w},${h},${d}`, () => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); return g; }); }
function cylGeo(rt, rb, h, s) { const n = Math.min(16, Math.max(s, 12)); return cached(`c${rt},${rb},${h},${n}`, () => { const g = new THREE.CylinderGeometry(rt, rb, h, n); g.translate(0, h / 2, 0); return g; }); }
function coneGeo(r, h, s) { const n = s <= 4 ? s : Math.min(16, Math.max(s, 12)); return cached(`k${r},${h},${n}`, () => { const g = new THREE.ConeGeometry(r, h, n); g.translate(0, h / 2, 0); return g; }); }
function sphGeo(r) { return cached(`s${r}`, () => new THREE.SphereGeometry(r, 14, 10)); }
// 太湖石：噪声起伏的光滑曲面
function rockGeo(r, seed = 1, ws = 20, hs = 14) {
  return cached(`rock${r},${seed},${ws}`, () => {
    const g = new THREE.SphereGeometry(r, ws, hs), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = v.clone().normalize();
      const d = 1 + 0.22 * Math.sin(n.x * 5 + seed) * Math.cos(n.y * 4 - seed) + 0.12 * Math.sin(n.z * 9 + n.y * 7 + seed * 2) - 0.18 * Math.max(0, Math.sin(n.x * 11 + n.z * 6));
      v.multiplyScalar(d);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
}

function add(g, geo, mat, x = 0, y = 0, z = 0, ry = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  g.add(m);
  return m;
}
const box = (g, w, h, d, mat, x, y, z, ry) => add(g, boxGeo(w, h, d), mat, x, y, z, ry);
const cyl = (g, rt, rb, h, s, mat, x, y, z) => add(g, cylGeo(rt, rb, h, s), mat, x, y, z);

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 屋顶：见 roofs.js。几何体按参数缓存，所有同款屋顶共享
const ORN = {
  chiwen: [[-0.012, 0], [0.004, 0.03], [0.01, 0.065], [-0.004, 0.096], [-0.03, 0.104], [-0.048, 0.088], [-0.046, 0.07]],
  flick: [[-0.01, 0], [0.02, 0.006], [0.045, 0.02], [0.064, 0.045], [0.074, 0.075], [0.07, 0.09]],
};
function ornamentGeo(kind, s) {
  return cached(`orn${kind}${s}`, () => {
    const pts = ORN[kind].map(([u, v]) => new THREE.Vector3(u * s, v * s, 0));
    return tubeGeo(pts, (kind === 'chiwen' ? 0.034 : 0.026) * s, (kind === 'chiwen' ? 0.03 : 0.02) * s);
  });
}
function roofData(o) {
  return cached('R' + JSON.stringify(o), () => {
    const d = o.n ? polyRoof(o) : rectRoof(o);
    d.ridgeGeo = d.ridges.length ? mergeGeos(d.ridges) : null;
    return d;
  });
}
function roof(g, L, S, rise, mat, gableMat, x, y, z, opts = {}) {
  const { ry = 0, ridgeMat = M.ridge, ornament, ridge = true, ornScale = 1, ...geo } = { type: 'gable', over: 0.08, thick: 0.035, lift: 0.03, p: 1.7, ...opts };
  const d = roofData({ L, S, rise, ...geo });
  const r = new THREE.Group();
  add(r, d.shell, mat);
  if (gableMat && d.fill) add(r, d.fill, gableMat);
  if (ridge) {
    if (d.ridgeGeo) add(r, d.ridgeGeo, ridgeMat);
    const orn = ornament ?? (geo.type === 'gable' ? 'flick' : 'chiwen');
    if (orn !== 'none') for (const e of d.ends) {
      const m = add(r, ornamentGeo(orn, ornScale), ridgeMat, e.x, e.y, e.z);
      if (e.x < 0) m.rotation.y = Math.PI;
    }
    for (const t of d.tips) add(r, sphGeo(0.016 * ornScale), M.ridge, t.x, t.y, t.z);
    for (const b of d.beasts) {
      add(r, boxGeo(0.018, 0.018, 0.024), ridgeMat, b.x, b.y, b.z);
      add(r, sphGeo(0.011), ridgeMat, b.x, b.y + 0.024, b.z);
    }
  }
  r.position.set(x, y, z);
  r.rotation.y = ry;
  g.add(r);
  return r;
}
function pavilionRoof(g, n, R, rise, mat, x, y, z, opts = {}) {
  const d = roofData({ n, R, rise, thick: 0.02, p: 1.5, corner: 0.07, flare: 0.04, tipLen: 0.035, rot: Math.PI / n, ...opts });
  const r = new THREE.Group();
  add(r, d.shell, mat);
  if (d.ridgeGeo) add(r, d.ridgeGeo, M.ridge);
  add(r, cylGeo(0.012, 0.02, 0.04, 16), M.glazeY, 0, rise - 0.01, 0);
  add(r, sphGeo(0.022), M.glazeY, 0, rise + 0.05, 0);
  r.position.set(x, y, z);
  g.add(r);
  return r;
}

// 斗拱 + 彩画额枋：沿 X 方向一排，挂在檐下
function brackets(g, L, y, z, n) {
  box(g, L, 0.045, 0.03, M.painted, 0, y - 0.05, z);
  for (let k = 0; k < n; k++) {
    const x = -L / 2 + (k + 0.5) * (L / n);
    box(g, 0.04, 0.03, 0.05, M.timber, x, y - 0.005, z + 0.01);
    box(g, 0.075, 0.018, 0.035, M.painted, x, y + 0.022, z + 0.02);
    box(g, 0.035, 0.02, 0.07, M.timber, x, y + 0.04, z + 0.025);
  }
}
function lanternPair(g, x0, x1, y, z) {
  for (const x of [x0, x1]) {
    box(g, 0.006, 0.05, 0.006, M.wood, x, y + 0.07, z);
    cyl(g, 0.035, 0.035, 0.07, 10, M.lantern, x, y, z);
  }
}
function balustrade(g, w, d, y, x0 = 0, z0 = 0, gap = 0) {
  const post = (x, z) => box(g, 0.025, 0.08, 0.025, M.stone, x0 + x, y, z0 + z);
  const rail = (len, x, z, ry) => box(g, len, 0.015, 0.018, M.stone, x0 + x, y + 0.055, z0 + z, ry);
  for (let k = 0; k <= Math.round(w / 0.2); k++) { const x = -w / 2 + k * (w / Math.round(w / 0.2)); post(x, -d / 2); if (Math.abs(x) > gap / 2 + 0.01) post(x, d / 2); }
  for (let k = 1; k < Math.round(d / 0.2); k++) { const z = -d / 2 + k * (d / Math.round(d / 0.2)); post(-w / 2, z); post(w / 2, z); }
  rail(w, 0, -d / 2, 0); rail(d, -w / 2, 0, Math.PI / 2); rail(d, w / 2, 0, Math.PI / 2);
  const side = (w - gap) / 2;
  rail(side, -w / 2 + side / 2, d / 2, 0); rail(side, w / 2 - side / 2, d / 2, 0);
}
function stoneLion(g, x, y, z) {
  box(g, 0.08, 0.05, 0.1, M.stone, x, y, z);
  const body = add(g, sphGeo(0.045, 1), M.lionStone, x, y + 0.085, z - 0.01); body.scale.set(1, 1.15, 1.2);
  add(g, sphGeo(0.035, 1), M.lionStone, x, y + 0.15, z + 0.02);
}

// ---------- 货堆与工位 ----------
// 货堆：一组小件，渲染器按库存数量决定显示几件
function pile(g, key, items) { const list = ((g.userData.piles ||= {})[key] ||= []); for (const m of items) { m.visible = false; list.push(m); } }
const SILK_COLS = () => [M.clothRed, M.clothBlue, M.clothOchre, M.clothGreen];
// 毛布：本色、靛蓝、赭石、灰褐
let _cloths = null;
const CLOTHS = () => (_cloths ||= [D(std(0xd8ccb2, 0.95), 'plaster'), D(std(0x3a4a6a, 0.95), 'plaster'), D(std(0x9a6a3a, 0.95), 'plaster'), D(std(0x6a625a, 0.95), 'plaster')]);
const ITEM = {
  food: (g, x, y, z, k = 0) => { const m = add(g, sphGeo(0.06), M.straw, x, y + 0.045, z); m.scale.set(1, 0.75, 0.85); m.rotation.y = k * 0.7; return m; },
  pottery: (g, x, y, z, k = 0) => add(g, latheGeo('vase', VASE), k % 3 ? M.terracotta : M.celadon, x, y, z),
  silk: (g, x, y, z, k = 0) => { const m = box(g, 0.13, 0.03, 0.075, SILK_COLS()[k % 4], x, y, z); m.rotation.y = (k % 2) * 0.12; return m; },
  cocoon: (g, x, y, z) => {
    const b = new THREE.Group();
    add(b, latheGeo('basket', [[0.0, 0], [0.03, 0.0], [0.042, 0.02], [0.045, 0.045], [0.04, 0.047], [0.036, 0.022], [0.0, 0.01]]), M.straw, 0, 0, 0);
    const c = add(b, sphGeo(0.04), M.cocoon, 0, 0.04, 0); c.scale.set(1, 0.45, 1);
    b.position.set(x, y, z); g.add(b); return b;
  },
  fish: (g, x, y, z, k = 0) => { const m = add(g, sphGeo(0.04), M.fish, x, y + 0.02, z); m.scale.set(1.7, 0.45, 0.6); m.rotation.y = k * 0.9; return m; },
  meat: (g, x, y, z, k = 0) => { const m = add(g, sphGeo(0.045), k % 3 ? M.meat : M.fat, x, y + 0.035, z); m.scale.set(1.2, 0.75, 0.85); m.rotation.y = k * 0.6; return m; },
  tea: (g, x, y, z) => {
    const b = new THREE.Group();
    add(b, latheGeo('basket', [[0.0, 0], [0.03, 0.0], [0.042, 0.02], [0.045, 0.045], [0.04, 0.047], [0.036, 0.022], [0.0, 0.01]]), M.straw, 0, 0, 0);
    const c = add(b, sphGeo(0.04), M.teaLeaf, 0, 0.042, 0); c.scale.set(1, 0.5, 1);
    b.position.set(x, y, z); g.add(b); return b;
  },
  sap: (g, x, y, z) => {
    const b = new THREE.Group();
    add(b, cylGeo(0.032, 0.028, 0.06, 12), M.wood, 0, 0, 0);
    add(b, cylGeo(0.028, 0.028, 0.004, 12), M.lacquerBlack, 0, 0.058, 0);
    b.position.set(x, y, z); g.add(b); return b;
  },
  wood: (g, x, y, z, k = 0) => {
    const b = new THREE.Group();
    for (const [dx, dy] of [[-0.03, 0], [0.03, 0], [0, 0.05]]) { const l = add(b, cylGeo(0.026, 0.026, 0.16, 10), M.wood, dx, dy + 0.026, 0); l.rotation.z = Math.PI / 2; l.position.x = dx - 0.08 + 0.08; }
    b.position.set(x, y, z); b.rotation.y = (k % 2) * 0.15; g.add(b); return b;
  },
  lacquer: (g, x, y, z, k = 0) => { const m = box(g, 0.1, 0.045, 0.075, k % 3 === 1 ? M.lacquerBlack : M.lacquerRed, x, y, z); m.rotation.y = (k % 2) * 0.2; return m; },
  milk: (g, x, y, z) => {
    const b = new THREE.Group();
    add(b, cylGeo(0.028, 0.024, 0.06, 12), M.wood, 0, 0, 0);
    add(b, cylGeo(0.025, 0.025, 0.004, 12), AM.white, 0, 0.056, 0);
    b.position.set(x, y, z); g.add(b); return b;
  },
  egg: (g, x, y, z) => {
    const b = new THREE.Group();
    add(b, latheGeo('basket', [[0.0, 0], [0.03, 0.0], [0.042, 0.02], [0.045, 0.045], [0.04, 0.047], [0.036, 0.022], [0.0, 0.01]]), M.straw, 0, 0, 0);
    for (const [ex, ez] of [[-0.012, 0], [0.012, 0.008], [0, -0.012], [0.004, 0.014]]) { const e = add(b, sphGeo(0.011), AM.white, ex, 0.042, ez); e.scale.set(1, 1.3, 1); }
    b.position.set(x, y, z); g.add(b); return b;
  },
  hay: (g, x, y, z) => {
    const b = new THREE.Group();
    add(b, cylGeo(0.07, 0.075, 0.08, 14), M.hay, 0, 0, 0);
    add(b, coneGeo(0.075, 0.07, 14), M.hay, 0, 0.08, 0);
    b.position.set(x, y, z); g.add(b); return b;
  },
  feed: (g, x, y, z, k = 0) => { const m = add(g, sphGeo(0.045), M.clothOchre, x, y + 0.035, z); m.scale.set(1, 0.8, 0.75); m.rotation.y = k; return m; },
  wool: (g, x, y, z, k = 0) => {
    const b = new THREE.Group();
    for (const [dx, dy, dz, r] of [[0, 0.035, 0, 0.04], [0.025, 0.05, 0.01, 0.028], [-0.022, 0.048, -0.008, 0.03], [0.005, 0.068, 0.0, 0.026]]) add(b, sphGeo(r), AM.wool, dx, dy, dz);
    b.position.set(x, y, z); b.rotation.y = k; g.add(b); return b;
  },
  cloth: (g, x, y, z, k = 0) => { const m = add(g, cylGeo(0.026, 0.026, 0.14, 12), CLOTHS()[k % 4], x, y + 0.026, z); m.rotation.z = Math.PI / 2; m.position.x = x; return m; },
  rice: (g, x, y, z, k = 0) => { const m = add(g, sphGeo(0.055), M.cocoon, x, y + 0.04, z); m.scale.set(0.9, 0.8, 1.1); m.rotation.y = k * 0.8; return m; },
  wheat: (g, x, y, z) => { const m = add(g, cylGeo(0.03, 0.045, 0.15, 12), M.hay, x, y, z); m.rotation.z = 0.06; return m; },
  tools: (g, x, y, z, k = 0) => {
    const b = new THREE.Group();
    box(b, 0.13, 0.05, 0.08, M.wood, 0, 0, 0);
    for (let n = 0; n < 3; n++) { const h = box(b, 0.008, 0.008, 0.14, M.wood, -0.04 + n * 0.04, 0.055, 0); h.rotation.x = 0.1 * (n - 1); box(b, 0.03, 0.01, 0.02, M.iron, -0.04 + n * 0.04, 0.058, 0.07); }
    b.position.set(x, y, z); b.rotation.y = (k % 2) * 0.3; g.add(b); return b;
  },
  stone: (g, x, y, z, k = 0) => { const m = box(g, 0.13, 0.07, 0.09, k % 3 ? M.stone : M.plinth, x, y, z); m.rotation.y = (k % 2) * 0.12; return m; },
  ore: (g, x, y, z, k = 0) => { const m = add(g, rockGeo(0.055, 31 + k * 3), M.ore, x, y + 0.03, z); m.scale.set(1.1, 0.75, 1); return m; },
  iron: (g, x, y, z, k = 0) => {
    if (k % 2) { const b = new THREE.Group(); const h = add(b, cylGeo(0.006, 0.006, 0.16, 8), M.wood, 0, 0.01, 0); h.rotation.z = Math.PI / 2; h.position.x = -0.08 + 0.08; box(b, 0.04, 0.008, 0.05, M.iron, 0.07, 0.006, 0); b.position.set(x, y, z); b.rotation.y = k * 0.4; g.add(b); return b; }
    const m = add(g, latheGeo('wok', [[0.0, 0], [0.02, 0], [0.045, 0.012], [0.058, 0.03], [0.055, 0.032], [0.0, 0.01]]), M.iron, x, y, z); return m;
  },
  wine: (g, x, y, z) => {
    const b = new THREE.Group();
    add(b, latheGeo('jar', JAR), M.terracotta, 0, 0, 0);
    add(b, cylGeo(0.03, 0.03, 0.012, 12), M.clothRed, 0, 0.118, 0);
    b.position.set(x, y, z); g.add(b); return b;
  },
  herb: (g, x, y, z, k = 0) => {
    const b = new THREE.Group();
    add(b, latheGeo('basket', [[0.0, 0], [0.03, 0.0], [0.042, 0.02], [0.045, 0.045], [0.04, 0.047], [0.036, 0.022], [0.0, 0.01]]), M.straw, 0, 0, 0);
    const c = add(b, sphGeo(0.04), k % 2 ? M.herb : M.clothOchre, 0, 0.042, 0); c.scale.set(1, 0.45, 1);
    b.position.set(x, y, z); g.add(b); return b;
  },
  sheaf: (g, x, y, z) => { const m = add(g, cylGeo(0.035, 0.05, 0.16, 16), M.straw, x, y, z); m.rotation.z = 0.08; return m; },
  grain: (g, x, y, z) => {
    const b = new THREE.Group();
    add(b, latheGeo('basket', [[0.0, 0], [0.03, 0.0], [0.042, 0.02], [0.045, 0.045], [0.04, 0.047], [0.036, 0.022], [0.0, 0.01]]), M.straw, 0, 0, 0);
    const c = add(b, sphGeo(0.04), M.clothOchre, 0, 0.04, 0); c.scale.set(1, 0.4, 1);
    b.position.set(x, y, z); g.add(b); return b;
  },
};
// 一排排摆放：n 件，cols 列，间距 dx/dz，叠层高 dy（每 layer 件换一层）
function lay(g, key, kind, n, x0, y0, z0, cols, dx, dz, layer = 99, dy = 0.06) {
  const items = [];
  for (let k = 0; k < n; k++) {
    const l = Math.floor(k / layer), kk = k % layer;
    items.push(ITEM[kind](g, x0 + (kk % cols) * dx + l * dx * 0.5, y0 + l * dy, z0 + Math.floor(kk / cols) * dz, k));
  }
  pile(g, key, items);
}
function spot(g, x, z, ry, act) { (g.userData.spots ||= []).push({ x, z, ry, act }); }

// 合批：把一座建筑里不会变的零件按材质合成少数几个网格，大幅减少绘制调用
function mergeStatic(root, exclude = new Set()) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map(), victims = [];
  const walk = o => {
    if (exclude.has(o)) return;
    if (o !== root && o.isMesh && !o.isInstancedMesh && !o.userData.sprite) {
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const geo = o.geometry.clone().applyMatrix4(m);
      if (!byMat.has(o.material)) byMat.set(o.material, []);
      byMat.get(o.material).push(geo);
      victims.push(o);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  for (const v of victims) v.parent.remove(v);
  for (const [mat, geos] of byMat) {
    const merged = mergeGeos(geos);
    for (const gg of geos) gg.dispose();
    root.add(new THREE.Mesh(merged, mat));
  }
}

function finish(g) {
  const keep = new Set();
  for (const list of Object.values(g.userData.piles || {})) for (const o of list) keep.add(o);
  for (const o of g.userData.activeOnly || []) keep.add(o);
  for (const an of g.userData.animals || []) keep.add(an.obj);
  mergeSprites(g, keep);
  mergeStatic(g, keep);
  g.traverse(o => { if (o.isMesh && !o.userData.noShadow) { o.castShadow = true; o.receiveShadow = true; } });
  // 货堆初始隐藏（traverse 不改 visible）
  return g;
}

// ---------- 家禽家畜 ----------
// 大牲口：身子合成一块，四条腿单独挂在髋部可前后摆；家禽：整只一起动（踱步、啄食）
const AM = {
  buffalo: std(0x4a4542, 0.85), horn: std(0xd8ccb0, 0.5), pig: std(0x2f2927, 0.8), snout: std(0xc89a8c, 0.7),
  wool: D(std(0xe6dfcf, 1), 'plaster'), sheepFace: std(0x2e2a26, 0.8), dog: std(0xb88a4e, 0.85), dogDark: std(0x5a4230, 0.85),
  donkey: std(0x6e665c, 0.85), belly: std(0xc8c0b0, 0.85), hen: std(0xa8602e, 0.8), white: std(0xeeeae0, 0.75),
  comb: std(0xc8302a, 0.6), beak: std(0xd8962a, 0.5), duckHead: std(0x2f5a3a, 0.5), eye: std(0x141210, 0.3),
  horse: std(0x7a4a2a, 0.75), mane: std(0x2a1e18, 0.85), hoof: std(0x2a2420, 0.6),
};
function legGeo(r, h) { return cached(`leg${r},${h}`, () => { const g = new THREE.CylinderGeometry(r * 0.8, r, h, 8); g.translate(0, -h / 2, 0); return g; }); }
function ellip(g, r, sx, sy, sz, mat, x, y, z) { const m = add(g, sphGeo(r), mat, x, y, z); m.scale.set(sx, sy, sz); return m; }
// 动物朝 +z 走
export function makeAnimal(kind) {
  const a = new THREE.Group(), body = new THREE.Group();
  a.add(body);
  const legs = [];
  const leg = (r, h, mat, x, y, z) => { const m = add(a, legGeo(r, h), mat, x, y, z); legs.push(m); return m; };
  let shadow = true;
  if (kind === 'buffalo') {
    ellip(body, 0.1, 0.85, 0.75, 1.55, AM.buffalo, 0, 0.15, 0);
    ellip(body, 0.06, 0.9, 0.85, 1.1, AM.buffalo, 0, 0.19, 0.1);           // 肩峰
    ellip(body, 0.048, 0.85, 0.85, 1.3, AM.buffalo, 0, 0.15, 0.2);          // 头
    ellip(body, 0.03, 1.1, 0.8, 0.8, AM.buffalo, 0, 0.13, 0.26);            // 口鼻
    for (const s of [-1, 1]) {
      const h = add(body, cached('horn', () => { const t = new THREE.TorusGeometry(0.05, 0.009, 6, 12, Math.PI * 0.8); return t; }), AM.horn, s * 0.035, 0.19, 0.19);
      h.rotation.set(0, s > 0 ? 0 : Math.PI, s * -0.2);
      ellip(body, 0.012, 1, 1, 1, AM.eye, s * 0.035, 0.165, 0.245);
    }
    const tail = add(body, cylGeo(0.006, 0.004, 0.12, 6), AM.buffalo, 0, 0.08, -0.15); tail.rotation.x = 0.25;
    for (const [x, z] of [[-0.045, 0.1], [0.045, 0.1], [-0.045, -0.1], [0.045, -0.1]]) leg(0.017, 0.11, AM.buffalo, x, 0.11, z);
  } else if (kind === 'pig') {
    ellip(body, 0.06, 0.95, 0.85, 1.45, AM.pig, 0, 0.065, 0);
    ellip(body, 0.035, 1, 0.95, 1, AM.pig, 0, 0.07, 0.085);
    add(body, cylGeo(0.016, 0.018, 0.02, 10), AM.snout, 0, 0.062, 0.11).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) { const e = ellip(body, 0.016, 1, 0.4, 1.2, AM.pig, s * 0.025, 0.1, 0.08); e.rotation.z = s * 0.6; ellip(body, 0.006, 1, 1, 1, AM.eye, s * 0.02, 0.08, 0.11); }
    ellip(body, 0.03, 1.2, 0.5, 1.4, AM.snout, 0, 0.035, 0);                // 粉肚皮
    const tail = add(body, cached('pigtail', () => new THREE.TorusGeometry(0.01, 0.003, 5, 10, Math.PI * 1.5)), AM.pig, 0, 0.08, -0.085); tail.rotation.y = Math.PI / 2;
    for (const [x, z] of [[-0.025, 0.045], [0.025, 0.045], [-0.025, -0.045], [0.025, -0.045]]) leg(0.011, 0.035, AM.pig, x, 0.035, z);
  } else if (kind === 'sheep') {
    for (const [x, y, z, r] of [[0, 0.085, 0, 0.055], [0.02, 0.095, 0.04, 0.04], [-0.02, 0.095, -0.04, 0.042], [0, 0.1, 0, 0.045], [0.025, 0.08, -0.02, 0.04], [-0.025, 0.08, 0.02, 0.04]]) ellip(body, r, 1, 0.9, 1.1, AM.wool, x, y, z);
    ellip(body, 0.026, 0.8, 0.9, 1.3, AM.sheepFace, 0, 0.1, 0.075);
    for (const s of [-1, 1]) { const e = ellip(body, 0.012, 1.4, 0.5, 0.8, AM.sheepFace, s * 0.025, 0.11, 0.065); e.rotation.z = s * -0.4; }
    for (const [x, z] of [[-0.022, 0.035], [0.022, 0.035], [-0.022, -0.035], [0.022, -0.035]]) leg(0.007, 0.05, AM.sheepFace, x, 0.05, z);
  } else if (kind === 'dog') {
    ellip(body, 0.04, 0.8, 0.8, 1.6, AM.dog, 0, 0.075, 0);
    ellip(body, 0.026, 0.95, 1, 1.15, AM.dog, 0, 0.105, 0.065);
    ellip(body, 0.014, 0.9, 0.8, 1.3, AM.dogDark, 0, 0.097, 0.09);
    for (const s of [-1, 1]) { const e = add(body, coneGeo(0.01, 0.025, 4), AM.dog, s * 0.015, 0.12, 0.06); e.rotation.z = s * -0.25; }
    const tail = add(body, cached('dogtail', () => new THREE.TorusGeometry(0.018, 0.006, 5, 10, Math.PI * 1.3)), AM.dog, 0, 0.1, -0.06); tail.rotation.y = Math.PI / 2; tail.rotation.z = 0.6;
    for (const [x, z] of [[-0.016, 0.035], [0.016, 0.035], [-0.016, -0.035], [0.016, -0.035]]) leg(0.008, 0.055, AM.dog, x, 0.055, z);
  } else if (kind === 'donkey' || kind === 'donkeyPacked') {
    ellip(body, 0.06, 0.8, 0.8, 1.6, AM.donkey, 0, 0.13, 0);
    const neck = add(body, cylGeo(0.022, 0.03, 0.08, 10), AM.donkey, 0, 0.15, 0.08); neck.rotation.x = 0.7;
    ellip(body, 0.03, 0.8, 0.85, 1.4, AM.donkey, 0, 0.2, 0.12);
    ellip(body, 0.018, 1, 0.9, 1, AM.belly, 0, 0.19, 0.155);
    for (const s of [-1, 1]) { const e = add(body, coneGeo(0.008, 0.05, 6), AM.donkey, s * 0.013, 0.22, 0.105); e.rotation.z = s * -0.25; e.rotation.x = -0.3; }
    const tail = add(body, cylGeo(0.004, 0.003, 0.08, 6), AM.donkey, 0, 0.1, -0.09); tail.rotation.x = 0.3;
    for (const [x, z] of [[-0.025, 0.06], [0.025, 0.06], [-0.025, -0.06], [0.025, -0.06]]) leg(0.01, 0.1, AM.donkey, x, 0.1, z);
    if (kind === 'donkeyPacked') for (const sx of [-1, 1]) ellip(body, 0.04, 0.7, 1, 1.1, M.clothOchre, sx * 0.06, 0.16, 0);
  } else if (kind === 'horse') {
    ellip(body, 0.07, 0.75, 0.78, 1.65, AM.horse, 0, 0.19, 0);
    const neck = add(body, cylGeo(0.026, 0.038, 0.13, 12), AM.horse, 0, 0.21, 0.09); neck.rotation.x = 0.55;
    const head = ellip(body, 0.032, 0.75, 0.8, 1.7, AM.horse, 0, 0.32, 0.15); head.rotation.x = 0.5;
    const mane = box(body, 0.012, 0.11, 0.05, AM.mane, 0, 0.24, 0.075); mane.rotation.x = 0.55;
    for (const s2 of [-1, 1]) { const e = add(body, coneGeo(0.008, 0.03, 6), AM.horse, s2 * 0.014, 0.35, 0.125); e.rotation.z = s2 * -0.2; ellip(body, 0.006, 1, 1, 1, AM.eye, s2 * 0.02, 0.33, 0.16); }
    const tail = add(body, cylGeo(0.012, 0.006, 0.14, 8), AM.mane, 0, 0.1, -0.12); tail.rotation.x = 0.35;
    for (const [x, z] of [[-0.028, 0.075], [0.028, 0.075], [-0.028, -0.075], [0.028, -0.075]]) leg(0.012, 0.15, AM.horse, x, 0.15, z);
    // 马比水牛高大：整体放大
    body.scale.setScalar(1.35);
    for (const l of legs) { l.scale.setScalar(1.35); l.position.multiplyScalar(1.35); }
  } else if (kind === 'hen' || kind === 'chicken') {
    const mat = kind === 'hen' ? AM.hen : AM.white;
    ellip(body, 0.028, 0.85, 0.85, 1.15, mat, 0, 0.035, 0);
    ellip(body, 0.016, 1, 1, 1, mat, 0, 0.06, 0.022);
    const tail = ellip(body, 0.016, 0.5, 1.1, 0.9, mat, 0, 0.05, -0.028); tail.rotation.x = -0.5;
    ellip(body, 0.008, 0.5, 1, 1.2, AM.comb, 0, 0.075, 0.022);
    add(body, coneGeo(0.005, 0.012, 4), AM.beak, 0, 0.058, 0.04).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) add(body, cylGeo(0.0025, 0.0025, 0.012, 4), AM.beak, s * 0.008, 0, 0);
    shadow = false;
  } else if (kind === 'duck' || kind === 'goose') {
    const goose = kind === 'goose';
    ellip(body, goose ? 0.04 : 0.03, 0.85, 0.7, 1.35, AM.white, 0, goose ? 0.04 : 0.025, 0);
    if (goose) { const n = add(body, cylGeo(0.009, 0.012, 0.07, 8), AM.white, 0, 0.06, 0.035); n.rotation.x = 0.25; }
    ellip(body, goose ? 0.017 : 0.016, 1, 1, 1.15, goose ? AM.white : AM.duckHead, 0, goose ? 0.13 : 0.05, goose ? 0.052 : 0.032);
    ellip(body, 0.008, 1.1, 0.5, 1.8, AM.beak, 0, goose ? 0.127 : 0.047, goose ? 0.072 : 0.05);
    if (goose) ellip(body, 0.006, 1, 1, 1, AM.beak, 0, 0.14, 0.064);
    const tail = ellip(body, 0.012, 1, 0.6, 1, AM.white, 0, goose ? 0.05 : 0.035, goose ? -0.045 : -0.035); tail.rotation.x = -0.5;
    shadow = false;
  }
  mergeStatic(body);
  a.traverse(o => { if (o.isMesh) { o.castShadow = shadow; o.receiveShadow = false; o.userData.noShadow = !shadow; } });
  a.userData.legs = legs;
  a.userData.body = body;
  a.userData.kind = kind;
  return a;
}
// 往建筑里放一只会动的动物：bounds 是它活动的范围（建筑局部坐标 [x0, z0, x1, z1]）
function animal(g, kind, x, z, bounds, mode = 'wander', ry = 0) {
  const a = makeAnimal(kind);
  a.position.set(x, 0, z); a.rotation.y = ry;
  g.add(a);
  (g.userData.animals ||= []).push({ obj: a, kind, bounds, mode });
  return a;
}

// ---------- 民居 ----------

// ---------- 生活细节（精绘）：门脸、对联、台阶、柴垛、水缸、晾衣、篱笆、菜畦…… ----------
const DM = { paper: std(0xb3261c, 0.85), gold: std(0xc9963a, 0.5), vat: std(0x2c2a27, 0.35), water: std(0x2e4a4c, 0.08), log: D(std(0x8a6a48, 0.95), 'wood'), cut: std(0xc9a77a, 0.9), sack: D(std(0xd3c4a0, 1), 'thatch'), pot: D(std(0x9a5a3a, 0.8), 'earth') };
// 门：门框、门槛、门簪、对联（左右）+ 横批 + 门上「福」
function doorway(g, x, y, z, w, h, opts = {}) {
  const t = 0.014;
  for (const s of [-1, 1]) box(g, 0.018, h + 0.01, t, M.timber, x + s * (w / 2 + 0.009), y, z + 0.002);
  box(g, w + 0.05, 0.02, t, M.timber, x, y + h, z + 0.002);
  box(g, w + 0.02, 0.012, 0.03, M.stone, x, y, z + 0.008);
  for (const s of [-0.3, 0.3]) cyl(g, 0.007, 0.007, 0.012, 8, M.ridgeGold, x + s * w, y + h + 0.004, z + 0.014);
  if (opts.couplet !== false) {
    for (const s of [-1, 1]) box(g, 0.022, h * 0.72, 0.003, DM.paper, x + s * (w / 2 + 0.032), y + h * 0.16, z + 0.004);
    box(g, w * 0.8, 0.022, 0.003, DM.paper, x, y + h + 0.022, z + 0.004);
    const fu = box(g, 0.03, 0.03, 0.003, DM.paper, x, y + h * 0.58, z + 0.008); fu.rotation.z = Math.PI / 4;
    box(g, 0.012, 0.012, 0.002, DM.gold, x, y + h * 0.58 + 0.003, z + 0.011);
  }
}
// 窗：窗框 + 窗台
function windowFrame(g, x, y, z, w, h) {
  for (const s of [-1, 1]) box(g, 0.012, h + 0.012, 0.012, M.timber, x + s * (w / 2 + 0.006), y - 0.006, z + 0.004);
  box(g, w + 0.03, 0.012, 0.012, M.timber, x, y + h, z + 0.004);
  box(g, w + 0.04, 0.012, 0.026, M.wood, x, y - 0.012, z + 0.01);
}
// 台阶：n 级，宽 w，朝 +z
function steps(g, x, z, w, n = 2, ry = 0) {
  const s = new THREE.Group();
  for (let k = 0; k < n; k++) box(s, w - k * 0.02, 0.022 * (n - k), 0.045, M.stone, 0, 0, k * -0.04);
  s.position.set(x, 0, z); s.rotation.y = ry; g.add(s);
}
// 柴垛：一摞横放的柴，端面露出浅色木茬
function woodpile(g, x, z, ry = 0, rows = 3, cols = 4) {
  const s = new THREE.Group(), r = 0.016, L = 0.18;
  for (let a = 0; a < rows; a++) for (let b = 0; b < cols - (a % 2); b++) {
    const px = (b - (cols - 1) / 2) * r * 2 + (a % 2) * r, py = r + a * r * 1.7;
    const lg = add(s, cylGeo(r, r, L, 8), DM.log, px, py, -L / 2); lg.rotation.x = Math.PI / 2; lg.position.set(px, py, -L / 2);
    const end = add(s, cylGeo(r * 0.92, r * 0.92, 0.003, 8), DM.cut, px, py, L / 2); end.rotation.x = Math.PI / 2; end.position.set(px, py, L / 2 - 0.001);
  }
  box(s, cols * r * 2 + 0.02, 0.012, L + 0.03, M.wood, 0, 0, 0);
  s.position.set(x, 0, z); s.rotation.y = ry; g.add(s);
}
// 大水缸（黑釉，盛着水）
function waterVat(g, x, z, s = 1) {
  const v = add(g, latheGeo('vat', [[0.0, 0], [0.045, 0], [0.07, 0.04], [0.075, 0.08], [0.068, 0.11], [0.072, 0.115], [0.0, 0.115]], 14), DM.vat, x, 0, z);
  v.scale.setScalar(s);
  add(g, cylGeo(0.064 * s, 0.064 * s, 0.003, 14), DM.water, x, 0.104 * s, z);
}
// 盆栽：陶盆 + 一团叶
function pottedPlant(g, x, z, s = 1, y = 0) {
  add(g, cylGeo(0.03 * s, 0.022 * s, 0.035 * s, 10), DM.pot, x, y, z);
  g.add(foliageSprite(0, 0.045 * s, x, y + 0.06 * s, z));
}
// 晾衣竿：两根竹竿一根横杆，挂几件衣服
function laundry(g, x, z, len, ry = 0) {
  const s = new THREE.Group();
  for (const e of [-len / 2, len / 2]) cyl(s, 0.006, 0.007, 0.26, 6, M.bamboo, e, 0, 0);
  const bar = add(s, cylGeo(0.004, 0.004, len, 6), M.bamboo, 0, 0.25, 0); bar.rotation.z = Math.PI / 2; bar.position.set(0, 0.25, 0);
  const cl = [M.clothBlue, M.cocoon, M.clothOchre, M.clothBlue, M.clothRed];
  for (let k = 0; k < Math.max(2, Math.floor(len / 0.08)); k++) box(s, 0.05, 0.07 + (k % 2) * 0.02, 0.004, cl[k % cl.length], -len / 2 + 0.05 + k * 0.08, 0.17 - (k % 2) * 0.02, 0);
  s.position.set(x, 0, z); s.rotation.y = ry; g.add(s);
}
// 竹篱笆：一段，从 (x0,z) 到 (x1,z)
function bambooFence(g, x0, x1, z, h = 0.1) {
  const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 0.035));
  for (let k = 0; k <= n; k++) { const m = box(g, 0.008, h + (k % 2) * 0.012, 0.008, M.bamboo, x0 + (x1 - x0) * k / n, 0, z); m.rotation.y = k * 0.7; }
  for (const y of [h * 0.35, h * 0.8]) box(g, Math.abs(x1 - x0), 0.007, 0.007, M.wood, (x0 + x1) / 2, y, z + 0.006);
}
function bambooFenceZ(g, x, z0, z1, h = 0.1) {
  const s = new THREE.Group(); bambooFence(s, z0, z1, 0, h); s.rotation.y = -Math.PI / 2; s.position.set(x, 0, 0); g.add(s);
}
// 菜畦：几垄土上长着菜
function vegPatch(g, x, z, w, d) {
  box(g, w, 0.02, d, M.dirt, x, 0, z);
  for (let r = 0; r < 3; r++) for (let k = 0; k < Math.floor(w / 0.05); k++) {
    const m = add(g, coneGeo(0.016, 0.03, 5), r % 2 ? M.leaf : M.bamboo, x - w / 2 + 0.03 + k * 0.05, 0.02, z - d / 2 + (r + 0.5) * d / 3); m.rotation.y = k;
  }
}
// 农具靠墙
function hoe(g, x, z, ry = 0) {
  const s = new THREE.Group();
  const h = add(s, cylGeo(0.005, 0.005, 0.24, 6), M.wood, 0, 0, 0); h.rotation.z = 0.25;
  box(s, 0.04, 0.012, 0.025, M.iron, -0.055, 0.22, 0.0);
  s.position.set(x, 0, z); s.rotation.y = ry; g.add(s);
}
// 檐下挂的一串辣椒 / 玉米
function hangString(g, x, y, z, mat = DM.paper, n = 6) {
  box(g, 0.003, 0.012 * n + 0.02, 0.003, M.straw, x, y - 0.012 * n - 0.02, z);
  for (let k = 0; k < n; k++) { const m = add(g, sphGeo(0.009), mat, x + (k % 2 ? 0.006 : -0.006), y - 0.012 * (k + 1), z); m.scale.set(0.8, 1.3, 0.8); }
}
// 石桌两凳
function stoneTable(g, x, z) {
  cyl(g, 0.02, 0.028, 0.06, 10, M.stone, x, 0, z); cyl(g, 0.055, 0.055, 0.012, 14, M.stone, x, 0.06, z);
  for (const [dx, dz] of [[0.08, 0], [-0.08, 0.02]]) cyl(g, 0.02, 0.024, 0.04, 10, M.stone, x + dx, 0, z + dz);
}
// 麻袋
function sack(g, x, y, z, ry = 0) { const m = add(g, sphGeo(0.05), DM.sack, x, y + 0.035, z); m.scale.set(1.2, 0.75, 0.85); m.rotation.y = ry; return m; }
// 木桶（铁箍）
function barrel(g, x, z, s = 1) {
  add(g, latheGeo('barrel', [[0.0, 0], [0.04, 0], [0.047, 0.05], [0.04, 0.1], [0.0, 0.1]], 12), M.wood, x, 0, z).scale.setScalar(s);
  for (const y of [0.02, 0.078]) cyl(g, 0.045 * s, 0.045 * s, 0.006, 12, M.iron, x, y * s, z);
}
// 梯子靠墙
function ladder(g, x, z, h, ry = 0) {
  const s = new THREE.Group();
  for (const e of [-0.03, 0.03]) box(s, 0.008, h, 0.008, M.wood, e, 0, 0);
  for (let k = 1; k < h / 0.05; k++) box(s, 0.06, 0.006, 0.006, M.wood, 0, k * 0.05, 0);
  s.rotation.x = -0.25; s.position.set(x, 0, z); const p = new THREE.Group(); p.add(s); p.rotation.y = ry; p.position.set(0, 0, 0); g.add(p);
}
// 簸箕、竹匾
function sieve(g, x, z, r = 0.06, y = 0) { add(g, latheGeo('sieve', [[0.0, 0], [r, 0.004], [r + 0.004, 0.018], [r - 0.004, 0.018], [0.0, 0.006]], 14), M.straw, x, y, z); }
// 木箱
function crate(g, x, y, z, s = 0.07, ry = 0) {
  const c = new THREE.Group();
  box(c, s, s * 0.8, s, M.wood, 0, 0, 0);
  for (const e of [-1, 1]) box(c, s + 0.004, 0.008, 0.008, DM.log, 0, s * 0.4, e * s / 2);
  c.position.set(x, y, z); c.rotation.y = ry; g.add(c); return c;
}

function makeLot() {
  const g = new THREE.Group();
  box(g, 0.8, 0.012, 0.8, M.dirt, 0, 0, 0);
  for (const [x, z] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) box(g, 0.03, 0.12, 0.03, M.wood, x, 0, z);
  box(g, 0.025, 0.26, 0.025, M.wood, 0.22, 0, 0.3);
  box(g, 0.15, 0.08, 0.015, M.clothRed, 0.22, 0.17, 0.315);
  return finish(g);
}

// 宅邸地：石板铺地、四角矮墙、朱漆门框，等富户来盖宅子
function makeManorLot() {
  const g = new THREE.Group();
  box(g, 0.86, 0.02, 0.86, M.paving, 0, 0, 0);
  for (const [x, z, w, d] of [[-0.3, -0.4, 0.26, 0.05], [0.3, -0.4, 0.26, 0.05], [-0.4, -0.3, 0.05, 0.26], [0.4, -0.3, 0.05, 0.26], [-0.4, 0.3, 0.05, 0.26], [0.4, 0.3, 0.05, 0.26]]) {
    box(g, w, 0.1, d, M.plaster, x, 0.02, z); box(g, w + 0.03, 0.025, d + 0.03, M.tile, x, 0.12, z);
  }
  for (const x of [-0.17, 0.17]) box(g, 0.04, 0.34, 0.04, M.timber, x, 0.02, 0.42);
  box(g, 0.42, 0.04, 0.05, M.timber, 0, 0.34, 0.42);
  box(g, 0.2, 0.06, 0.01, M.lacquerBlack, 0, 0.27, 0.446); box(g, 0.14, 0.03, 0.004, M.ridgeGold, 0, 0.285, 0.452);
  for (const x of [-0.25, 0.25]) stoneLion(g, x, 0.02, 0.36);
  for (const [x, z] of [[-0.2, -0.15], [0.2, 0.0], [-0.05, 0.15]]) box(g, 0.012, 0.14, 0.012, M.wood, x, 0.02, z);
  box(g, 0.08, 0.04, 0.004, M.clothRed, -0.16, 0.14, -0.15);
  return finish(g);
}

function makeHut() {
  const g = new THREE.Group();
  box(g, 0.54, 0.3, 0.42, M.earth, 0, 0, -0.04);
  box(g, 0.57, 0.045, 0.45, M.plinth, 0, 0, -0.04);   // 石砌墙基
  for (const [x, z] of [[-0.27, 0.17], [0.27, 0.17], [-0.27, -0.25], [0.27, -0.25]]) box(g, 0.03, 0.3, 0.03, M.wood, x, 0, z);
  box(g, 0.56, 0.025, 0.02, M.wood, 0, 0.27, 0.175);
  roof(g, 0.54, 0.42, 0.24, M.thatch, M.earth, 0, 0.3, -0.04, { over: 0.07, thick: 0.06, lift: 0, p: 1.05, ridge: false });
  box(g, 0.1, 0.18, 0.012, M.door, 0.06, 0, 0.17);
  doorway(g, 0.06, 0, 0.17, 0.1, 0.18, { couplet: false });
  box(g, 0.08, 0.07, 0.012, M.window, -0.15, 0.13, 0.172); windowFrame(g, -0.15, 0.13, 0.172, 0.08, 0.07);
  box(g, 0.14, 0.06, 0.09, M.wood, -0.3, 0, 0.25);
  cyl(g, 0.045, 0.04, 0.08, 8, M.wood, 0.3, 0, 0.27);
  woodpile(g, -0.36, -0.08, Math.PI / 2, 3, 4);
  hoe(g, 0.2, 0.19);
  add(g, latheGeo('jar', JAR), M.terracotta, 0.38, 0, 0.06);
  vegPatch(g, 0.36, -0.22, 0.16, 0.2);
  bambooFence(g, -0.46, -0.02, 0.45); bambooFence(g, 0.16, 0.46, 0.45);
  bambooFenceZ(g, 0.46, -0.05, 0.45); bambooFenceZ(g, -0.46, 0.05, 0.45);
  hangString(g, -0.05, 0.26, 0.2, DM.paper, 5);
  animal(g, 'hen', -0.15, 0.32, [-0.38, 0.22, 0.2, 0.44]);
  animal(g, 'chicken', 0.1, 0.36, [-0.3, 0.24, 0.25, 0.44], 'wander', 2);
  return finish(g);
}

function makeTileHouse() {
  const g = new THREE.Group();
  box(g, 0.68, 0.05, 0.54, M.plinth, 0, 0, -0.03);
  box(g, 0.6, 0.34, 0.44, M.plaster, 0, 0.05, -0.03);
  for (const [x, z] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.19], [0.3, 0.19]]) box(g, 0.04, 0.34, 0.04, M.timber, x, 0.05, z);
  box(g, 0.62, 0.035, 0.46, M.timber, 0, 0.36, -0.03);
  box(g, 0.6, 0.03, 0.012, M.painted, 0, 0.335, 0.198);
  roof(g, 0.6, 0.44, 0.22, M.tile, M.plaster, 0, 0.39, -0.03, { over: 0.1, lift: 0.03, corner: 0.05, flare: 0.03, sheng: 0.025, barge: true });
  box(g, 0.13, 0.22, 0.012, M.timber, 0, 0.05, 0.195);
  box(g, 0.1, 0.12, 0.014, M.window, 0, 0.12, 0.196);
  for (const x of [-0.18, 0.18]) { box(g, 0.13, 0.11, 0.012, M.window, x, 0.17, 0.195); box(g, 0.15, 0.015, 0.02, M.timber, x, 0.165, 0.2); }
  steps(g, 0, 0.25, 0.2, 2);
  box(g, 0.61, 0.08, 0.45, M.plinth, 0, 0.05, -0.03);   // 砖石裙墙
  doorway(g, 0, 0.05, 0.195, 0.13, 0.22);
  for (const x of [-0.18, 0.18]) windowFrame(g, x, 0.17, 0.195, 0.13, 0.11);
  waterVat(g, 0.33, 0.32, 0.9);
  cyl(g, 0.035, 0.028, 0.05, 8, M.earth, -0.3, 0, 0.3);
  woodpile(g, 0.4, -0.12, Math.PI / 2, 3, 4);
  laundry(g, -0.42, 0.05, 0.34, Math.PI / 2);
  for (const x of [-0.13, 0.13]) pottedPlant(g, x, 0.26, 0.9);
  hangString(g, 0.27, 0.34, 0.215, DM.paper, 6);
  hangString(g, -0.27, 0.34, 0.215, M.straw, 5);
  g.add(foliageSprite(0, 0.08, -0.3, 0.08, 0.3));
  animal(g, 'hen', -0.1, 0.36, [-0.25, 0.3, 0.22, 0.45]);
  animal(g, 'hen', 0.15, 0.4, [-0.2, 0.32, 0.22, 0.45], 'wander', 1.5);
  return finish(g);
}

function makeCourtyard() {
  const g = new THREE.Group();
  box(g, 0.94, 0.012, 0.94, M.paving, 0, 0, 0);
  const wallH = 0.2, t = 0.05, e = 0.445;
  const wall = (w, d, x, z) => { box(g, w, wallH, d, M.plaster, x, 0, z); box(g, w + 0.03, 0.03, d + 0.03, M.tile, x, wallH, z); box(g, w + 0.012, 0.05, d + 0.012, M.plinth, x, 0, z); };
  wall(0.94, t, 0, -e); wall(t, 0.94, -e, 0); wall(t, 0.94, e, 0);
  wall(0.36, t, -0.29, e); wall(0.36, t, 0.29, e);
  for (const x of [-0.11, 0.11]) box(g, 0.035, 0.26, 0.035, M.timber, x, 0, e);
  roof(g, 0.26, 0.1, 0.07, M.tile, null, 0, 0.26, e, { over: 0.05, thick: 0.022, lift: 0.015, corner: 0.035, flare: 0.02, ridgeW: 0.025, ridgeH: 0.03, ornScale: 0.5 });
  // 正房
  box(g, 0.72, 0.05, 0.36, M.plinth, 0, 0, -0.22);
  box(g, 0.64, 0.3, 0.28, M.plaster, 0, 0.05, -0.24);
  for (const x of [-0.32, -0.11, 0.11, 0.32]) box(g, 0.035, 0.3, 0.035, M.timber, x, 0.05, -0.09);
  brackets(g, 0.64, 0.305, -0.1, 6);
  roof(g, 0.66, 0.32, 0.2, M.tile, M.plaster, 0, 0.37, -0.22, { over: 0.1, lift: 0.03, corner: 0.07, flare: 0.04, sheng: 0.03, barge: true });
  for (const x of [-0.055, 0.055]) box(g, 0.1, 0.22, 0.012, M.window, x, 0.05, -0.095);
  for (const x of [-0.22, 0.22]) box(g, 0.14, 0.12, 0.012, M.window, x, 0.14, -0.095);
  lanternPair(g, -0.09, 0.09, 0.17, e + 0.04);
  gateDress(g, e);
  doorway(g, 0, 0.05, -0.09, 0.2, 0.22, { couplet: true });
  for (const x of [-0.22, 0.22]) { windowFrame(g, x, 0.14, -0.095, 0.14, 0.12); box(g, 0.16, 0.08, 0.02, M.plinth, x, 0.05, -0.09); }
  waterVat(g, 0.1, 0.06, 1.1);
  stoneTable(g, -0.06, 0.28);
  for (const x of [-0.3, 0.12]) pottedPlant(g, x, -0.04, 1);
  woodpile(g, 0.38, -0.33, 0, 2, 4);
  // 厢房
  box(g, 0.22, 0.24, 0.34, M.plaster, 0.28, 0.0, 0.15);
  roof(g, 0.34, 0.22, 0.13, M.tile, M.plaster, 0.28, 0.24, 0.15, { over: 0.06, lift: 0.02, corner: 0.04, flare: 0.02, sheng: 0.015, ry: Math.PI / 2, ornScale: 0.7 });
  box(g, 0.012, 0.08, 0.1, M.window, 0.165, 0.11, 0.15);
  // 院中树
  cyl(g, 0.016, 0.026, 0.24, 12, M.wood, -0.24, 0, 0.18);
  g.add(foliageSprite(0, 0.2, -0.25, 0.32, 0.18));
  g.add(foliageSprite(0, 0.15, -0.18, 0.27, 0.2));
  animal(g, 'dog', -0.05, 0.3, [-0.15, 0.05, 0.12, 0.36]);
  return finish(g);
}

// ---------- 公共建筑 ----------
function makeWell() {
  const g = new THREE.Group();
  box(g, 0.7, 0.02, 0.7, M.paving, 0, 0, 0);
  cyl(g, 0.15, 0.17, 0.16, 12, M.stone, 0, 0, 0);
  cyl(g, 0.115, 0.115, 0.005, 12, M.pond, 0, 0.158, 0);
  for (const x of [-0.21, 0.21]) box(g, 0.03, 0.42, 0.03, M.wood, x, 0, 0);
  box(g, 0.46, 0.025, 0.025, M.wood, 0, 0.36, 0);
  roof(g, 0.5, 0.24, 0.1, M.tile, null, 0, 0.42, 0, { over: 0.05, thick: 0.022, lift: 0.015, corner: 0.04, flare: 0.025, ridgeW: 0.025, ridgeH: 0.03, ornScale: 0.55 });
  cyl(g, 0.04, 0.035, 0.06, 8, M.wood, 0.28, 0, 0.22);
  return finish(g);
}

function makeFarm() {
  const g = new THREE.Group();
  const cropMat = M.crop.clone();
  cropMat.side = THREE.DoubleSide;
  const geo = cached('crop', () => {
    // 一株粟：5 片弯曲的叶子 + 一支下垂的谷穗
    const parts = [];
    for (let b = 0; b < 5; b++) {
      const th = (b / 5) * Math.PI * 2 + b * 0.7, cx = Math.cos(th), cz = Math.sin(th), pos = [], idx = [];
      const steps = 7;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, out = 0.02 * t + 0.07 * t * t, y = (0.2 + b * 0.012) * t - 0.06 * t * t, w = 0.012 * (1 - t * 0.9);
        pos.push(cx * out - cz * w, y, cz * out + cx * w, cx * out + cz * w, y, cz * out - cx * w);
        if (k) { const a = (k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx); g.computeVertexNormals();
      parts.push(g);
    }
    const stem = new THREE.CylinderGeometry(0.004, 0.006, 0.26, 8); stem.translate(0, 0.13, 0);
    const ear = new THREE.SphereGeometry(0.018, 14, 10); ear.scale(1, 2.6, 1); ear.rotateZ(1.1); ear.translate(0.03, 0.25, 0);
    parts.push(stem, ear);
    return mergeGeos(parts);
  });
  const pts = [];
  for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) {
    const x = -1.3 + (c + 0.5) * (2.6 / 12), z = -1.3 + (r + 0.5) * (2.6 / 12);
    if (x > 0.45 && z < -0.45) continue; // 角落留给草棚
    pts.push([x, z]);
  }
  const crops = new THREE.InstancedMesh(geo, cropMat, pts.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  pts.forEach(([x, z], i) => {
    const k = 0.8 + Math.random() * 0.45;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI);
    m4.compose(p.set(x + (Math.random() - 0.5) * 0.05, 0, z + (Math.random() - 0.5) * 0.05), q, s.set(k, k, k));
    crops.setMatrixAt(i, m4);
  });
  crops.castShadow = true;
  const cropGroup = new THREE.Group();
  cropGroup.add(crops);
  g.add(cropGroup);
  // 草棚
  box(g, 0.42, 0.22, 0.32, M.wood, 0.9, 0, -0.9);
  roof(g, 0.42, 0.32, 0.17, M.thatch, M.wood, 0.9, 0.22, -0.9, { over: 0.06, thick: 0.05, lift: 0, p: 1.1, ridge: false });
  box(g, 0.2, 0.08, 0.12, M.straw, 0.55, 0, -1.15);
  lay(g, 'harvest', 'sheaf', 6, 0.55, 0, -0.62, 3, 0.11, 0.12);
  spot(g, -0.8, -0.3, 0.3, 'hoe'); spot(g, 0.1, 0.6, -0.5, 'hoe'); spot(g, -0.4, 0.95, 2.6, 'hoe'); spot(g, 0.7, 0.1, 1.2, 'hoe'); spot(g, -0.9, 0.5, 0.0, 'hoe'); spot(g, 0.3, -0.3, 3.0, 'hoe');
  // 水牛拉犁：农夫扶犁跟在后面。耕种期来回犁地，其余时候在草棚边吃草
  const ox = animal(g, 'buffalo', 0.9, -0.3, [-1.25, -1.25, 1.25, 1.25], 'plough');
  const plough = new THREE.Group();
  const beam = box(plough, 0.012, 0.012, 0.22, M.wood, 0, 0.09, -0.2); beam.rotation.x = -0.25;
  box(plough, 0.12, 0.01, 0.012, M.wood, 0, 0.13, -0.1);
  const share = box(plough, 0.03, 0.04, 0.05, M.bronze, 0, 0.0, -0.3); share.rotation.x = 0.5;
  const farmer = makeWalker('hoe'); farmer.position.set(0, 0, -0.42); plough.add(farmer);
  ox.add(plough); ox.userData.plough = plough;
  animal(g, 'hen', 0.9, -0.55, [0.5, -0.6, 1.3, -0.45]);
  animal(g, 'chicken', 1.1, -0.5, [0.5, -0.6, 1.3, -0.45], 'wander', 3);
  finish(g);
  g.userData.crops = cropGroup;
  g.userData.cropMat = cropMat;
  return g;
}

function makeGranary() {
  const g = new THREE.Group();
  box(g, 1.8, 0.08, 1.8, M.plinth, 0, 0, 0);
  for (const x of [-0.45, 0, 0.45]) for (const z of [-0.6, -0.05]) box(g, 0.06, 0.18, 0.06, M.wood, x, 0.08, z);
  box(g, 1.12, 0.04, 0.72, M.wood, 0, 0.24, -0.32);
  box(g, 1.02, 0.44, 0.62, M.wood, 0, 0.28, -0.32);
  for (const x of [-0.5, 0.5]) box(g, 0.05, 0.44, 0.05, M.timber, x, 0.28, -0.02);
  roof(g, 1.04, 0.64, 0.3, M.tile, null, 0, 0.72, -0.32, { type: 'hip', over: 0.13, lift: 0.025, corner: 0.09, flare: 0.06 });
  box(g, 0.2, 0.3, 0.012, M.door, 0, 0.28, -0.005);
  for (const x of [-0.45, 0.45]) {
    cyl(g, 0.22, 0.24, 0.42, 14, M.earth, x, 0.08, 0.5);
    add(g, coneGeo(0.3, 0.24, 14), M.thatch, x, 0.5, 0.5);
  }
  lay(g, 'food', 'food', 8, -0.13, 0.08, 0.42, 3, 0.13, 0.15, 6, 0.07);
  lay(g, 'rice', 'rice', 3, -0.13, 0.08, 0.74, 3, 0.13, 0);
  lay(g, 'wheat', 'wheat', 3, -0.13, 0.08, 0.86, 3, 0.13, 0);
  // 副食：鱼干筐、腌肉架
  lay(g, 'fish', 'fish', 6, -0.8, 0.08, 0.3, 2, 0.1, 0.12, 4, 0.04);
  for (const x of [0.7, 0.86]) box(g, 0.02, 0.32, 0.02, M.wood, x, 0.08, 0.15);
  box(g, 0.2, 0.015, 0.015, M.wood, 0.78, 0.38, 0.15);
  lay(g, 'meat', 'meat', 4, 0.72, 0.28, 0.15, 4, 0.05, 0);
  lay(g, 'milk', 'milk', 4, 0.62, 0.08, 0.45, 2, 0.08, 0.08);
  lay(g, 'egg', 'egg', 3, -0.85, 0.08, 0.62, 3, 0.1, 0);
  spot(g, -0.15, 0.62, Math.PI, 'carry'); spot(g, 0.25, 0.05, 0.3, 'work');
  // 门前：麻袋垛、木桶、梯子、杆秤、竹匾
  for (const [x, y, z, r] of [[0.38, 0.08, 0.1, 0.2], [0.5, 0.08, 0.1, -0.1], [0.62, 0.08, 0.08, 0.3], [0.44, 0.14, 0.09, 0.1], [0.56, 0.14, 0.1, -0.2], [0.5, 0.2, 0.1, 0]]) sack(g, x, y, z, r);
  for (const [x, z] of [[-0.72, -0.3], [-0.78, -0.18], [-0.68, -0.44]]) { const s = new THREE.Group(); barrel(s, 0, 0); s.position.set(x, 0.08, z); g.add(s); }
  ladder(g, 0.6, -0.3, 0.42, Math.PI / 2);
  for (const x of [0.06, 0.12]) box(g, 0.012, 0.22, 0.012, M.wood, x, 0.08, 0.2);
  const beam = box(g, 0.2, 0.008, 0.008, M.wood, 0.09, 0.29, 0.2); beam.rotation.z = 0.08;
  sieve(g, -0.62, 0.84, 0.07, 0.08); sieve(g, -0.48, 0.86, 0.06, 0.08);
  crate(g, 0.8, 0.08, -0.6, 0.08, 0.3); crate(g, 0.78, 0.144, -0.6, 0.07, 0.1);
  animal(g, 'hen', 0.3, 0.7, [0.05, 0.6, 0.6, 0.85]);
  animal(g, 'dog', -0.45, 0.15, [-0.7, 0.05, -0.25, 0.3]);   // 看粮仓的狗
  animal(g, 'chicken', 0.45, 0.75, [0.05, 0.6, 0.6, 0.85], 'wander', 2.4);
  return finish(g);
}

function makeMarket() {
  const g = new THREE.Group();
  box(g, 1.86, 0.015, 1.86, M.paving, 0, 0, 0);
  const cloths = [M.clothRed, M.clothBlue, M.clothOchre, M.clothGreen];
  const goods = [M.clothOchre, M.leaf, M.straw, M.clothRed];
  [[-0.47, -0.47], [0.47, -0.47], [-0.47, 0.47], [0.47, 0.47]].forEach(([x, z], i) => {
    const s = new THREE.Group();
    // 篷子只遮后半边，从上面看得见摊上的货
    for (const [px, pz] of [[-0.2, -0.15], [0.2, -0.15]]) box(s, 0.025, 0.46, 0.025, M.wood, px, 0, pz);
    for (const [px, pz] of [[-0.2, 0.15], [0.2, 0.15]]) box(s, 0.022, 0.14, 0.022, M.wood, px, 0, pz);
    const aw = box(s, 0.52, 0.02, 0.24, cloths[i], 0, 0.44, -0.12);
    aw.rotation.x = -0.35;
    box(s, 0.38, 0.14, 0.18, M.wood, 0, 0, 0.05);
    // 每个摊子摆三样货，每样前后两件：粮鱼肉 / 奶蛋茶 / 陶酒铁 / 丝布漆
    // 每个摊子摆四样货，每样前后两件：粟稻麦鱼 / 肉奶蛋茶 / 陶酒铁 / 丝布漆
    const kinds = [['grain:food', 'rice', 'wheat', 'fish'], ['meat', 'milk', 'egg', 'tea'], ['pottery', 'wine', 'iron'], ['silk', 'cloth', 'lacquer']][i];
    const step = kinds.length > 3 ? 0.09 : 0.12;
    kinds.forEach((kd, c) => {
      const [item, key] = kd.includes(':') ? kd.split(':') : [kd, kd];
      const sc = item === 'pottery' || item === 'wine' ? 0.75 : 0.75;
      pile(g, key, [0, 1].map(k => { const o = ITEM[item](s, -step * (kinds.length - 1) / 2 + c * step, 0.14, 0.0 + k * 0.1, k); o.scale.multiplyScalar(sc); return o; }));
    });
    void goods;
    box(s, 0.012, 0.5, 0.012, M.wood, 0.24, 0, 0.17);
    box(s, 0.006, 0.2, 0.08, cloths[(i + 2) % 4], 0.24, 0.24, 0.215);
    s.position.set(x, 0.015, z);
    s.rotation.y = Math.atan2(-x, -z) + Math.PI;
    g.add(s);
    const r = s.rotation.y, lx = 0, lz = -0.12;
    spot(g, x + lx * Math.cos(r) + lz * Math.sin(r), z - lx * Math.sin(r) + lz * Math.cos(r), r, 'work');
  });
  // 摊位之间：货箱、竹筐、酒坛、手推车
  for (const [x, z, r] of [[0, 0.8, 0], [0, -0.8, 0.4], [0.8, 0, 0.2], [-0.8, 0, -0.3]]) {
    crate(g, x - 0.05, 0.015, z, 0.08, r); crate(g, x + 0.05, 0.015, z + 0.02, 0.07, r + 0.3); crate(g, x - 0.04, 0.079, z, 0.065, r + 0.1);
    sieve(g, x + 0.12, z - 0.06, 0.05, 0.015);
    add(g, latheGeo('jar', JAR), M.terracotta, x + 0.13, 0.015, z + 0.07).scale.setScalar(0.8);
  }
  for (const [x, z] of [[-0.82, 0.82], [0.82, -0.82]]) { barrel(g, x, z, 1.1); barrel(g, x + 0.09, z + 0.02, 1.0); }
  {
    const c = new THREE.Group();
    box(c, 0.16, 0.03, 0.24, M.wood, 0, 0.06, 0); box(c, 0.16, 0.05, 0.012, M.wood, 0, 0.08, 0.12); box(c, 0.012, 0.05, 0.24, M.wood, 0.08, 0.08, 0); box(c, 0.012, 0.05, 0.24, M.wood, -0.08, 0.08, 0);
    const wh = add(c, cylGeo(0.06, 0.06, 0.02, 12), M.wood, 0, 0.06, 0.04); wh.rotation.z = Math.PI / 2; wh.position.set(0, 0.06, 0.04);
    for (const e of [-0.06, 0.06]) box(c, 0.01, 0.01, 0.22, M.wood, e, 0.07, -0.2);
    for (let k = 0; k < 3; k++) sack(c, -0.04 + k * 0.04, 0.08, 0.0 + (k % 2) * 0.05, k);
    c.position.set(0.8, 0.015, 0.8); c.rotation.y = 0.6; g.add(c);
  }
  box(g, 0.035, 0.72, 0.035, M.timber, 0, 0, 0);
  box(g, 0.34, 0.025, 0.025, M.timber, 0, 0.64, 0);
  for (const x of [-0.14, 0.14]) {
    box(g, 0.006, 0.06, 0.006, M.wood, x, 0.58, 0);
    cyl(g, 0.045, 0.045, 0.085, 10, M.lantern, x, 0.5, 0);
  }
  return finish(g);
}

function makeTemple() {
  const g = new THREE.Group();
  box(g, 1.84, 0.08, 1.84, M.plinth, 0, 0, 0);
  box(g, 1.4, 0.1, 1.1, M.stone, 0, 0.08, -0.2);
  box(g, 0.4, 0.05, 0.2, M.stone, 0, 0.08, 0.42);
  box(g, 1.0, 0.42, 0.62, M.timber, 0, 0.18, -0.25);
  for (let k = 0; k < 6; k++) cyl(g, 0.028, 0.032, 0.42, 8, M.timber, -0.5 + k * 0.2, 0.18, 0.12);
  brackets(g, 1.04, 0.515, 0.14, 9);
  balustrade(g, 1.36, 1.06, 0.18, 0, -0.2, 0.4);
  stoneLion(g, -0.3, 0.08, 0.5); stoneLion(g, 0.3, 0.08, 0.5);
  for (const x of [-0.3, -0.1, 0.1, 0.3]) box(g, 0.17, 0.34, 0.012, M.window, x, 0.18, 0.066);
  roof(g, 1.18, 0.86, 0.4, M.glazeY, null, 0, 0.6, -0.2, { type: 'skirt', tMax: 0.58, over: 0.16, lift: 0.03, corner: 0.12, flare: 0.08, tipLen: 0.06, ridgeMat: M.ridgeGold, beasts: 2 });
  box(g, 0.78, 0.16, 0.5, M.timber, 0, 0.66, -0.22);
  brackets(g, 0.76, 0.775, 0.03, 7);
  roof(g, 0.82, 0.56, 0.3, M.glazeY, null, 0, 0.86, -0.22, { type: 'hip', over: 0.14, lift: 0.03, corner: 0.13, flare: 0.08, tipLen: 0.06, ridgeMat: M.ridgeGold, beasts: 3, ornScale: 1.3 });
  box(g, 0.24, 0.1, 0.012, M.glazeG, 0, 0.66, 0.035);
  cyl(g, 0.08, 0.06, 0.1, 10, M.bronze, 0, 0.08, 0.66);
  add(g, coneGeo(0.07, 0.07, 10), M.bronze, 0, 0.18, 0.66);
  for (const x of [-0.62, 0.62]) {
    box(g, 0.05, 0.3, 0.05, M.stone, x, 0.08, 0.62);
    box(g, 0.08, 0.08, 0.08, M.lantern, x, 0.38, 0.62);
    add(g, coneGeo(0.07, 0.05, 4), M.ridge, x, 0.46, 0.62);
  }
  spot(g, 0.18, 0.75, Math.PI, 'bow');
  for (const x of [-0.72, 0.72]) {
    cyl(g, 0.018, 0.028, 0.34, 12, M.wood, x, 0.08, -0.72);
    for (let k = 0; k < 4; k++) g.add(foliageSprite(1, 0.22 - k * 0.04, x + (k % 2 ? 0.02 : -0.02), 0.24 + k * 0.1, -0.72, true));
  }
  return finish(g);
}

function makeGarden() {
  const g = new THREE.Group();
  const pond = cyl(g, 0.2, 0.2, 0.02, 18, M.pond, -0.14, 0.0, 0.13);
  pond.scale.set(1.3, 1, 1);
  cyl(g, 0.16, 0.17, 0.04, 6, M.stone, 0.18, 0, -0.16);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    cyl(g, 0.012, 0.012, 0.2, 12, M.timber, 0.18 + Math.cos(a) * 0.12, 0.04, -0.16 + Math.sin(a) * 0.12);
  }
  pavilionRoof(g, 6, 0.2, 0.16, M.glazeG, 0.18, 0.24, -0.16);
  const rock = add(g, rockGeo(0.07, 3), M.lionStone, -0.3, 0.09, -0.27);
  rock.scale.set(0.9, 1.7, 0.75);
  add(g, rockGeo(0.04, 7), M.lionStone, -0.2, 0.03, -0.33);
  for (let k = 0; k < 7; k++) {
    const h = 0.3 + Math.random() * 0.22, bx = 0.24 + Math.random() * 0.14, bz = 0.18 + Math.random() * 0.16;
    cyl(g, 0.007, 0.009, h, 10, M.bamboo, bx, 0, bz);
    g.add(foliageSprite(3, 0.12 + Math.random() * 0.05, bx, h - 0.04, bz));
  }
  for (let k = 0; k < 4; k++) box(g, 0.08, 0.012, 0.06, M.paving, 0.06 - k * 0.05, 0, 0.42 - k * 0.12);
  animal(g, 'duck', -0.18, 0.12, [-0.32, 0.04, 0.0, 0.24], 'swim');
  return finish(g);
}

// ---------- 府邸 / 大宅 ----------
function courtyardShell(g, gateLanterns = true) {
  box(g, 0.94, 0.012, 0.94, M.paving, 0, 0, 0);
  const wallH = 0.22, t = 0.05, e = 0.445;
  const wall = (w, d, x, z) => { box(g, w, wallH, d, M.plaster, x, 0, z); box(g, w + 0.03, 0.03, d + 0.03, M.tile, x, wallH, z); };
  wall(0.94, t, 0, -e); wall(t, 0.94, -e, 0); wall(t, 0.94, e, 0);
  wall(0.36, t, -0.29, e); wall(0.36, t, 0.29, e);
  for (const x of [-0.11, 0.11]) box(g, 0.035, 0.28, 0.035, M.timber, x, 0, e);
  roof(g, 0.28, 0.1, 0.08, M.tile, null, 0, 0.28, e, { over: 0.05, thick: 0.022, lift: 0.015, corner: 0.04, flare: 0.025, ridgeW: 0.025, ridgeH: 0.03, ornScale: 0.5 });
  if (gateLanterns) lanternPair(g, -0.09, 0.09, 0.19, e + 0.04);
  box(g, 0.24, 0.02, 0.06, M.stone, 0, 0, e + 0.05);
}
// 院门的门墩石、台阶与门联
function gateDress(g, e) {
  for (const s of [-1, 1]) { box(g, 0.035, 0.05, 0.06, M.stone, s * 0.085, 0, e + 0.03); box(g, 0.02, 0.2, 0.003, DM.paper, s * 0.11, 0.05, e + 0.02); }
  box(g, 0.16, 0.02, 0.003, DM.paper, 0, 0.255, e + 0.02);
  steps(g, 0, e + 0.035, 0.26, 2);
}
function twoStoryHall(g, z, w, d, opts = {}) {
  box(g, w + 0.08, 0.05, d + 0.06, M.plinth, 0, 0, z);
  box(g, w, 0.24, d, M.plaster, 0, 0.05, z);
  for (let k = 0; k <= 4; k++) box(g, 0.032, 0.24, 0.032, M.timber, -w / 2 + k * (w / 4), 0.05, z + d / 2 + 0.01);
  for (const x of [-0.18, 0, 0.18]) box(g, 0.13, 0.16, 0.012, M.window, x, 0.08, z + d / 2 + 0.006);
  // 腰檐 + 平座栏杆
  roof(g, w + 0.02, d + 0.02, 0.26, M.tile, null, 0, 0.29, z, { type: 'skirt', tMax: 0.42, over: 0.07, lift: 0.02, corner: 0.05, flare: 0.03, tipLen: 0.03, ridgeW: 0.025, ridgeH: 0.03 });
  const uw = w * 0.84, ud = d * 0.78;
  box(g, uw, 0.2, ud, M.plaster, 0, 0.36, z);
  for (let k = 0; k <= 3; k++) box(g, 0.028, 0.2, 0.028, M.timber, -uw / 2 + k * (uw / 3), 0.36, z + ud / 2 + 0.01);
  for (const x of [-0.13, 0.13]) box(g, 0.14, 0.12, 0.012, M.window, x, 0.4, z + ud / 2 + 0.006);
  box(g, uw + 0.06, 0.012, 0.012, M.timber, 0, 0.44, z + ud / 2 + 0.04);
  for (let k = 0; k <= 6; k++) box(g, 0.01, 0.07, 0.01, M.timber, -(uw + 0.06) / 2 + k * ((uw + 0.06) / 6), 0.37, z + ud / 2 + 0.04);
  brackets(g, uw, 0.54, z + ud / 2 + 0.005, 5);
  roof(g, uw, ud, opts.rise || 0.2, M.tile, null, 0, 0.58, z, { type: 'hip', over: 0.09, lift: 0.02, corner: opts.corner || 0.08, flare: opts.flare || 0.05, tipLen: 0.04, ornScale: 0.8 });
}
function makeMansion() {
  const g = new THREE.Group();
  courtyardShell(g);
  twoStoryHall(g, -0.22, 0.66, 0.34);
  for (const sx of [-1, 1]) {
    box(g, 0.2, 0.22, 0.3, M.plaster, sx * 0.3, 0, 0.15);
    box(g, 0.012, 0.09, 0.12, M.window, sx * 0.195, 0.1, 0.15);
    roof(g, 0.3, 0.2, 0.12, M.tile, M.plaster, sx * 0.3, 0.22, 0.15, { over: 0.06, lift: 0.02, corner: 0.04, flare: 0.02, sheng: 0.015, ry: Math.PI / 2, ornScale: 0.6 });
  }
  cyl(g, 0.014, 0.022, 0.22, 12, M.wood, 0, 0, 0.2);
  g.add(foliageSprite(0, 0.15, 0, 0.3, 0.2));
  gateDress(g, 0.445);
  doorway(g, 0, 0.05, -0.22 + 0.17 + 0.012, 0.14, 0.2);
  for (const x of [-0.22, 0.22]) waterVat(g, x, 0.02, 0.95);
  stoneTable(g, -0.12, 0.3);
  for (const x of [-0.08, 0.1]) pottedPlant(g, x, 0.03, 1.1);
  for (const sx of [-1, 1]) { pottedPlant(g, sx * 0.39, 0.38, 0.9); hangString(g, sx * 0.19, 0.2, 0.31, DM.paper, 4); }
  animal(g, 'dog', 0.08, 0.32, [-0.12, 0.05, 0.15, 0.36]);
  return finish(g);
}
function makeGrandHouse() {
  const g = new THREE.Group();
  courtyardShell(g);
  twoStoryHall(g, -0.22, 0.7, 0.34, { rise: 0.24, corner: 0.11, flare: 0.07 });
  // 东厢 + 西侧小园：水池、湖石、竹
  box(g, 0.2, 0.22, 0.32, M.plaster, 0.3, 0, 0.15);
  box(g, 0.012, 0.09, 0.14, M.window, 0.195, 0.1, 0.15);
  roof(g, 0.32, 0.2, 0.12, M.tile, M.plaster, 0.3, 0.22, 0.15, { over: 0.06, lift: 0.02, corner: 0.05, flare: 0.03, sheng: 0.015, ry: Math.PI / 2, ornScale: 0.6 });
  const pond = cyl(g, 0.12, 0.12, 0.015, 32, M.pond, -0.22, 0.012, 0.16); pond.scale.set(1, 1, 1.4);
  const rk = add(g, rockGeo(0.05, 5), M.lionStone, -0.3, 0.07, 0.3); rk.scale.set(0.8, 1.6, 0.7);
  for (let k = 0; k < 4; k++) { const bx = -0.36 + k * 0.03, bz = -0.02 + (k % 2) * 0.04; cyl(g, 0.006, 0.008, 0.3, 8, M.bamboo, bx, 0, bz); g.add(foliageSprite(3, 0.09, bx, 0.28, bz)); }
  lanternPair(g, -0.2, 0.2, 0.31, 0.0);
  animal(g, 'dog', 0.1, 0.3, [-0.05, 0.05, 0.18, 0.36]);
  return finish(g);
}

// ---------- 桑园 ----------
function makeMulberry() {
  const g = new THREE.Group();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    if (r === 0 && c === 2) continue;
    const x = -0.6 + c * 0.55 + (r % 2) * 0.08, z = -0.6 + r * 0.55;
    cyl(g, 0.016, 0.026, 0.16, 12, M.wood, x, 0, z);
    for (let k = 0; k < 3; k++) g.add(foliageSprite(0, 0.11 + k * 0.015, x + (k - 1) * 0.06, 0.2 + (k % 2) * 0.05, z + (k === 1 ? 0.04 : -0.02)));
  }
  // 蚕房：草棚 + 蚕匾架
  box(g, 0.42, 0.22, 0.3, M.wood, 0.55, 0, -0.62);
  roof(g, 0.42, 0.3, 0.16, M.thatch, M.wood, 0.55, 0.22, -0.62, { over: 0.06, thick: 0.05, lift: 0, p: 1.1, ridge: false });
  for (const x of [0.36, 0.74]) box(g, 0.02, 0.2, 0.02, M.wood, x, 0, -0.38);
  for (let k = 0; k < 3; k++) cyl(g, 0.09, 0.09, 0.012, 24, M.straw, 0.55, 0.05 + k * 0.06, -0.38);
  lay(g, 'harvest', 'cocoon', 4, 0.3, 0, -0.15, 4, 0.1, 0);
  spot(g, -0.33, -0.33, 0.5, 'pick'); spot(g, 0.2, 0.25, -0.8, 'pick'); spot(g, -0.33, 0.5, 2.0, 'pick'); spot(g, 0.5, -0.1, 3.0, 'work');
  return finish(g);
}

// ---------- 丝坊 ----------
function loom(g, x, z) {
  for (const [dx, dz] of [[-0.08, -0.06], [0.08, -0.06], [-0.08, 0.06], [0.08, 0.06]]) box(g, 0.015, dz < 0 ? 0.2 : 0.12, 0.015, M.wood, x + dx, 0, z + dz);
  box(g, 0.18, 0.015, 0.015, M.wood, x, 0.2, z - 0.06);
  box(g, 0.16, 0.01, 0.12, M.clothBlue, x, 0.11, z);
  box(g, 0.05, 0.08, 0.04, M.wood, x, 0, z + 0.1);
}
function makeSilk() {
  const g = new THREE.Group();
  box(g, 1.8, 0.04, 1.8, M.paving, 0, 0, 0);
  box(g, 1.0, 0.05, 0.6, M.plinth, 0, 0.04, -0.4);
  box(g, 0.94, 0.32, 0.5, M.plaster, 0, 0.09, -0.45);
  for (let k = 0; k <= 5; k++) box(g, 0.035, 0.32, 0.035, M.timber, -0.47 + k * 0.188, 0.09, -0.19);
  for (const x of [-0.28, 0, 0.28]) box(g, 0.16, 0.22, 0.012, M.window, x, 0.12, -0.195);
  brackets(g, 0.94, 0.4, -0.2, 7);
  roof(g, 0.94, 0.5, 0.24, M.tile, M.plaster, 0, 0.43, -0.45, { over: 0.12, lift: 0.02, corner: 0.07, flare: 0.04, sheng: 0.03, barge: true });
  loom(g, -0.45, 0.05); loom(g, -0.15, 0.05);
  // 晾丝架：彩色丝绸
  const cols = [M.clothRed, M.clothOchre, M.clothBlue, M.clothGreen, M.clothRed];
  for (const x of [0.15, 0.75]) box(g, 0.025, 0.42, 0.025, M.wood, x, 0, 0.45);
  box(g, 0.64, 0.02, 0.02, M.wood, 0.45, 0.42, 0.45);
  cols.forEach((m, k) => box(g, 0.09, 0.28, 0.006, m, 0.21 + k * 0.12, 0.13, 0.45));
  lay(g, 'cocoon', 'cocoon', 4, 0.22, 0.04, -0.02, 4, 0.11, 0);
  box(g, 0.34, 0.04, 0.2, M.wood, -0.45, 0.04, 0.6);
  lay(g, 'silk', 'silk', 6, -0.52, 0.08, 0.56, 2, 0.14, 0.09, 4, 0.032);
  spot(g, -0.45, 0.2, Math.PI, 'weave'); spot(g, -0.15, 0.2, Math.PI, 'weave'); spot(g, 0.3, 0.1, 0, 'work'); spot(g, 0.6, 0.6, 0.3, 'work'); spot(g, -0.7, 0.4, 1.4, 'carry'); spot(g, 0.0, 0.62, 0.0, 'work');
  return finish(g);
}

// ---------- 陶窑 ----------
const VASE = [[0.0, 0], [0.028, 0], [0.042, 0.025], [0.048, 0.055], [0.036, 0.09], [0.02, 0.105], [0.026, 0.122], [0.0, 0.122]];
const JAR = [[0.0, 0], [0.03, 0], [0.045, 0.03], [0.048, 0.07], [0.04, 0.1], [0.026, 0.11], [0.03, 0.122], [0.0, 0.122]];
const BOWL = [[0.0, 0], [0.02, 0], [0.04, 0.02], [0.05, 0.035], [0.046, 0.036], [0.0, 0.012]];
function makeKiln() {
  const g = new THREE.Group();
  box(g, 1.8, 0.03, 1.8, M.dirt, 0, 0, 0);
  // 馒头窑：半球窑身 + 窑门 + 烟囱
  const dome = add(g, cached('kilnDome', () => new THREE.SphereGeometry(0.36, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2)), M.terracotta, -0.3, 0.03, -0.25);
  dome.scale.set(1, 0.95, 1);
  box(g, 0.16, 0.15, 0.06, M.soot, -0.3, 0.03, 0.09);
  box(g, 0.24, 0.03, 0.08, M.stone, -0.3, 0.18, 0.1);
  cyl(g, 0.06, 0.08, 0.62, 24, M.terracotta, -0.3, 0.03, -0.55);
  cyl(g, 0.065, 0.065, 0.03, 24, M.soot, -0.3, 0.64, -0.55);
  const smoke = [0, 1, 2].map(k => g.add(foliageSprite(5, 0.12, -0.3, 0.7, -0.55, false, k / 3)) && g.children[g.children.length - 1]);
  g.userData.activeOnly = smoke;
  // 陶坯棚
  for (const [x, z] of [[0.2, -0.1], [0.75, -0.1], [0.2, 0.55], [0.75, 0.55]]) box(g, 0.03, 0.3, 0.03, M.wood, x, 0, z);
  roof(g, 0.6, 0.7, 0.14, M.thatch, null, 0.475, 0.3, 0.22, { over: 0.06, thick: 0.04, lift: 0, p: 1.1, ridge: false, ry: Math.PI / 2 });
  box(g, 0.5, 0.03, 0.18, M.wood, 0.475, 0.12, 0.05);
  for (let k = 0; k < 2; k++) add(g, latheGeo('vase', VASE), M.stone, 0.35 + k * 0.2, 0.15, 0.05);
  for (let k = 0; k < 3; k++) add(g, latheGeo('bowl', BOWL), M.stone, 0.62 + k * 0.03, 0.15 + k * 0.035, 0.08);
  lay(g, 'pottery', 'pottery', 6, 0.22, 0.03, 0.34, 3, 0.12, 0.14);
  spot(g, -0.3, 0.28, Math.PI, 'stoke'); spot(g, 0.45, -0.12, 0, 'work'); spot(g, 0.75, 0.3, -1.2, 'carry'); spot(g, -0.65, 0.35, 0.8, 'dig'); spot(g, 0.1, 0.12, 1.0, 'work');
  const clay = add(g, rockGeo(0.14, 9), M.terracotta, -0.55, 0.03, 0.5); clay.scale.set(1.3, 0.5, 1);
  return finish(g);
}

// ---------- 货栈 ----------
function makeWarehouse() {
  const g = new THREE.Group();
  box(g, 1.8, 0.06, 1.8, M.paving, 0, 0, 0);
  box(g, 1.2, 0.06, 0.82, M.plinth, 0, 0.06, -0.35);
  box(g, 1.1, 0.4, 0.72, M.wood, 0, 0.12, -0.35);
  for (let k = 0; k <= 4; k++) box(g, 0.045, 0.4, 0.045, M.timber, -0.55 + k * 0.275, 0.12, 0.02);
  box(g, 0.3, 0.32, 0.015, M.door, 0, 0.12, 0.012);
  brackets(g, 1.1, 0.5, 0.02, 8);
  roof(g, 1.1, 0.72, 0.32, M.tile, null, 0, 0.54, -0.35, { type: 'hip', over: 0.14, lift: 0.025, corner: 0.09, flare: 0.06 });
  for (let k = 0; k < 2; k++) { const c = box(g, 0.12, 0.1, 0.12, M.wood, -0.7 + k * 0.14, 0.06, 0.62); c.rotation.y = k * 0.3; }
  lay(g, 'pottery', 'pottery', 8, -0.55, 0.06, 0.25, 4, 0.11, 0.12);
  box(g, 0.36, 0.05, 0.22, M.wood, 0.45, 0.06, 0.3);
  lay(g, 'silk', 'silk', 8, 0.38, 0.11, 0.26, 2, 0.14, 0.09, 4, 0.032);
  lay(g, 'tea', 'tea', 6, -0.75, 0.06, -0.05, 1, 0, 0.1);
  box(g, 0.3, 0.04, 0.2, M.wood, 0.5, 0.06, 0.66);
  lay(g, 'lacquer', 'lacquer', 6, 0.42, 0.1, 0.61, 2, 0.12, 0.09, 4, 0.046);
  lay(g, 'wood', 'wood', 6, 0.72, 0.06, -0.15, 1, 0, 0.12, 3, 0.1);
  lay(g, 'cloth', 'cloth', 6, -0.35, 0.06, 0.66, 3, 0.16, 0, 3, 0.052);
  lay(g, 'wine', 'wine', 6, -0.72, 0.06, 0.82, 6, 0.1, 0);
  lay(g, 'stone', 'stone', 6, 0.8, 0.06, 0.6, 1, 0, 0.13, 2, 0.075);
  lay(g, 'tools', 'tools', 4, -0.35, 0.06, -0.85, 4, 0.15, 0);
  animal(g, 'dog', 0.15, 0.42, [-0.1, 0.25, 0.35, 0.5]);   // 看货栈的狗
  lay(g, 'iron', 'iron', 6, -0.8, 0.06, -0.62, 2, 0.11, 0.12);
  spot(g, -0.15, 0.45, 0.4, 'carry'); spot(g, 0.2, 0.55, -0.6, 'carry'); spot(g, 0.0, 0.15, Math.PI, 'work'); spot(g, -0.7, 0.42, 1.2, 'work');
  return finish(g);
}

// ---------- 茶楼 ----------
function makeTeahouse() {
  const g = new THREE.Group();
  box(g, 1.8, 0.03, 1.8, M.paving, 0, 0, 0);
  const z = -0.3, w = 1.0, d = 0.66;
  box(g, w + 0.1, 0.06, d + 0.08, M.plinth, 0, 0.03, z);
  box(g, w, 0.3, d - 0.12, M.plaster, 0, 0.09, z - 0.06);
  for (let k = 0; k <= 5; k++) cyl(g, 0.022, 0.026, 0.3, 16, M.timber, -w / 2 + k * (w / 5), 0.09, z + d / 2);
  for (const x of [-0.3, -0.1, 0.1, 0.3]) box(g, 0.16, 0.22, 0.012, M.window, x, 0.11, z + d / 2 - 0.12);
  roof(g, w + 0.04, d + 0.04, 0.34, M.tile, null, 0, 0.39, z, { type: 'skirt', tMax: 0.42, over: 0.1, lift: 0.02, corner: 0.08, flare: 0.05, tipLen: 0.04, ridgeW: 0.028, ridgeH: 0.03 });
  const uw = 0.84, ud = 0.5;
  box(g, uw, 0.26, ud, M.timber, 0, 0.47, z);
  for (let k = 0; k < 5; k++) box(g, 0.14, 0.16, 0.012, M.window, -0.32 + k * 0.16, 0.52, z + ud / 2 + 0.006);
  box(g, uw + 0.1, 0.014, 0.014, M.timber, 0, 0.6, z + ud / 2 + 0.05);
  for (let k = 0; k <= 8; k++) box(g, 0.012, 0.09, 0.012, M.timber, -(uw + 0.1) / 2 + k * ((uw + 0.1) / 8), 0.51, z + ud / 2 + 0.05);
  brackets(g, uw, 0.77, z + ud / 2 + 0.005, 7);
  roof(g, uw, ud, 0.26, M.tile, null, 0, 0.81, z, { type: 'hip', over: 0.13, lift: 0.025, corner: 0.13, flare: 0.08, tipLen: 0.05, ornScale: 1 });
  lanternPair(g, -0.35, 0.35, 0.3, z + d / 2 + 0.1);
  // 茶幌与茶座
  box(g, 0.025, 0.9, 0.025, M.wood, 0.72, 0, 0.35);
  box(g, 0.14, 0.012, 0.012, M.wood, 0.65, 0.86, 0.35);
  box(g, 0.1, 0.3, 0.006, M.clothBlue, 0.63, 0.55, 0.35);
  box(g, 0.06, 0.06, 0.008, M.plaster, 0.63, 0.7, 0.354);
  for (const [x, zz] of [[-0.45, 0.45], [-0.05, 0.5], [0.35, 0.6]]) {
    cyl(g, 0.11, 0.11, 0.015, 28, M.wood, x, 0.12, zz);
    cyl(g, 0.012, 0.02, 0.12, 12, M.wood, x, 0, zz);
    for (const a of [0, 2.1, 4.2]) cyl(g, 0.035, 0.035, 0.07, 16, M.wood, x + Math.cos(a) * 0.16, 0, zz + Math.sin(a) * 0.16);
    add(g, latheGeo('bowl', BOWL), M.celadon, x + 0.03, 0.135, zz);
  }
  spot(g, -0.25, 0.55, 0.6, 'serve'); spot(g, 0.15, 0.62, -0.4, 'serve'); spot(g, 0.3, 0.1, 0, 'serve'); spot(g, -0.6, 0.15, 0.5, 'work');
  return finish(g);
}

// ---------- 水龙局 / 营缮所 / 河堤 / 商栈 / 废墟 ----------
function makeFirehouse() {
  const g = new THREE.Group();
  box(g, 0.9, 0.02, 0.9, M.paving, 0, 0, 0);
  box(g, 0.62, 0.3, 0.42, M.plaster, 0, 0.02, -0.16);
  for (const x of [-0.31, 0.31]) box(g, 0.04, 0.3, 0.04, M.timber, x, 0.02, 0.05);
  box(g, 0.22, 0.22, 0.012, M.door, 0, 0.02, 0.055);
  roof(g, 0.62, 0.42, 0.18, M.tile, M.plaster, 0, 0.32, -0.16, { over: 0.08, lift: 0.025, corner: 0.05, flare: 0.03, sheng: 0.02, ornScale: 0.7 });
  // 望火楼
  for (const [x, z] of [[0.24, 0.2], [0.38, 0.2], [0.24, 0.34], [0.38, 0.34]]) box(g, 0.025, 0.62, 0.025, M.wood, x, 0, z);
  box(g, 0.2, 0.025, 0.2, M.wood, 0.31, 0.6, 0.27);
  pavilionRoof(g, 4, 0.16, 0.1, M.tile, 0.31, 0.7, 0.27, { corner: 0.03, flare: 0.02 });
  cyl(g, 0.035, 0.035, 0.05, 16, M.bronze, 0.31, 0.63, 0.27);
  // 水缸、水龙车
  for (const x of [-0.36, -0.22]) cyl(g, 0.055, 0.045, 0.1, 20, M.terracotta, x, 0.02, 0.3);
  box(g, 0.2, 0.08, 0.1, M.timber, -0.05, 0.05, 0.3);
  const tank = cyl(g, 0.04, 0.04, 0.16, 16, M.bronze, -0.05, 0.13, 0.3); tank.rotation.z = Math.PI / 2;
  spot(g, -0.1, 0.18, 0.3, 'work'); spot(g, 0.1, 0.38, -0.4, 'work'); spot(g, -0.3, 0.12, 0.8, 'carry');
  return finish(g);
}
function makeRepair() {
  const g = new THREE.Group();
  box(g, 0.9, 0.02, 0.9, M.dirt, 0, 0, 0);
  box(g, 0.56, 0.28, 0.36, M.wood, 0, 0.02, -0.2);
  roof(g, 0.56, 0.36, 0.16, M.tile, M.wood, 0, 0.3, -0.2, { over: 0.08, lift: 0.02, corner: 0.04, flare: 0.02, sheng: 0.015, ornScale: 0.6 });
  box(g, 0.16, 0.2, 0.012, M.door, -0.12, 0.02, -0.015);
  // 木料堆、砖瓦、梯子
  for (let k = 0; k < 4; k++) { const t = cyl(g, 0.02, 0.02, 0.36, 12, M.wood, 0.12, 0.04 + k * 0.035, 0.2 + (k % 2) * 0.03); t.rotation.z = Math.PI / 2; }
  for (let k = 0; k < 3; k++) box(g, 0.16, 0.035, 0.1, M.tile, -0.25, 0.02 + k * 0.035, 0.25);
  const lad = box(g, 0.08, 0.36, 0.012, M.wood, 0.3, 0.02, -0.01); lad.rotation.x = -0.35;
  spot(g, 0.0, 0.32, 0.5, 'work'); spot(g, -0.3, 0.05, -0.6, 'carry'); spot(g, 0.32, 0.25, 2.6, 'dig');
  return finish(g);
}
function makeLevee() {
  const g = new THREE.Group();
  // 夯土堤身（四面坡）+ 堤顶石板路 + 迎水面木桩
  add(g, cached('levee', () => { const c = new THREE.CylinderGeometry(0.42, 0.7, 0.2, 4, 1); c.rotateY(Math.PI / 4); c.translate(0, 0.1, 0); return c; }), M.earth, 0, 0, 0);
  box(g, 0.56, 0.02, 0.56, M.paving, 0, 0.2, 0);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; const st = cyl(g, 0.014, 0.018, 0.16, 8, M.wood, Math.cos(a) * 0.5, 0.0, Math.sin(a) * 0.5); st.rotation.z = Math.cos(a) * 0.3; st.rotation.x = -Math.sin(a) * 0.3; }
  g.add(foliageSprite(0, 0.07, 0.3, 0.24, 0.3)); g.add(foliageSprite(0, 0.06, -0.32, 0.24, -0.28));
  return finish(g);
}
function makeTradepost() {
  const g = new THREE.Group();
  box(g, 1.84, 0.03, 1.84, M.paving, 0, 0, 0);
  // 回字形院落：正厅 + 两厢 + 大门
  box(g, 1.0, 0.34, 0.42, M.plaster, 0, 0.03, -0.55);
  for (let k = 0; k <= 4; k++) box(g, 0.035, 0.34, 0.035, M.timber, -0.5 + k * 0.25, 0.03, -0.33);
  brackets(g, 1.0, 0.4, -0.33, 7);
  roof(g, 1.0, 0.42, 0.24, M.tile, null, 0, 0.44, -0.55, { type: 'hip', over: 0.12, lift: 0.025, corner: 0.09, flare: 0.06 });
  for (const sx of [-1, 1]) {
    box(g, 0.3, 0.26, 0.6, M.plaster, sx * 0.7, 0.03, 0.05);
    roof(g, 0.6, 0.3, 0.14, M.tile, M.plaster, sx * 0.7, 0.29, 0.05, { over: 0.06, lift: 0.02, corner: 0.04, flare: 0.02, sheng: 0.015, ry: Math.PI / 2, ornScale: 0.6 });
  }
  for (const x of [-0.18, 0.18]) box(g, 0.04, 0.4, 0.04, M.timber, x, 0, 0.82);
  roof(g, 0.44, 0.14, 0.1, M.tile, null, 0, 0.4, 0.82, { over: 0.05, thick: 0.022, lift: 0.02, corner: 0.05, flare: 0.03, ornScale: 0.5 });
  box(g, 0.3, 0.07, 0.012, M.glazeG, 0, 0.32, 0.84);
  lanternPair(g, -0.14, 0.14, 0.27, 0.86);
  // 院中拴马桩、货包
  for (const x of [-0.3, 0.3]) cyl(g, 0.02, 0.025, 0.2, 12, M.stone, x, 0.03, 0.45);
  for (let k = 0; k < 4; k++) { const b = add(g, sphGeo(0.06), [M.clothOchre, M.straw, M.clothBlue, M.straw][k], -0.15 + k * 0.1, 0.07, 0.05); b.scale.set(1.2, 0.7, 0.9); }
  spot(g, -0.1, 0.25, 0, 'carry'); spot(g, 0.2, 0.15, -0.6, 'work'); spot(g, 0.0, 0.6, Math.PI, 'serve');
  return finish(g);
}
function makeRuin(size = 1) {
  const g = new THREE.Group();
  const s = size * 0.9;
  box(g, s, 0.015, s, M.soot, 0, 0, 0);
  const rnd = (k) => { const x = Math.sin(k * 12.9898 + size * 7.1) * 43758.5453; return x - Math.floor(x); };
  for (let k = 0; k < 6 * size * size; k++) {
    const b = box(g, 0.04 + rnd(k) * 0.05, 0.03, 0.3 * (0.5 + rnd(k + 1)), rnd(k + 2) > 0.5 ? M.soot : M.wood, (rnd(k + 3) - 0.5) * s * 0.8, 0.015 + rnd(k + 4) * 0.04, (rnd(k + 5) - 0.5) * s * 0.8);
    b.rotation.set((rnd(k + 6) - 0.5) * 0.6, rnd(k + 7) * 3, (rnd(k + 8) - 0.5) * 0.5);
  }
  for (let k = 0; k < 3 * size; k++) { const r = add(g, rockGeo(0.06 + rnd(k + 20) * 0.05, k), M.stone, (rnd(k + 9) - 0.5) * s * 0.7, 0.02, (rnd(k + 10) - 0.5) * s * 0.7); r.scale.y = 0.5; }
  const post = box(g, 0.04, 0.22, 0.04, M.soot, s * 0.3, 0, -s * 0.25); post.rotation.z = 0.25;
  return finish(g);
}

// ---------- 渔坊：河边草棚、晒鱼架、渔网、小船 ----------
function makeFishery() {
  const g = new THREE.Group();
  box(g, 1.8, 0.02, 1.8, M.dirt, 0, 0, 0);
  // 木栈台（伸向河的一侧，四角支在水里）
  box(g, 0.7, 0.04, 1.4, M.wood, 0.55, 0.08, 0);
  for (let k = 0; k < 8; k++) box(g, 0.08, 0.006, 1.4, M.wood, 0.25 + k * 0.085, 0.122, 0);
  for (const [x, z] of [[0.25, -0.65], [0.85, -0.65], [0.25, 0.65], [0.85, 0.65], [0.55, 0]]) cyl(g, 0.025, 0.025, 0.12, 8, M.wood, x, -0.04, z);
  // 渔家草棚
  box(g, 0.56, 0.28, 0.4, M.earth, -0.45, 0.02, -0.5);
  roof(g, 0.56, 0.4, 0.2, M.thatch, M.earth, -0.45, 0.3, -0.5, { over: 0.07, thick: 0.05, lift: 0, p: 1.1, ridge: false });
  box(g, 0.1, 0.18, 0.012, M.door, -0.45, 0.02, -0.295);
  // 晒鱼架：两排竹竿挂鱼
  for (const z of [0.0, 0.35]) {
    for (const x of [-0.8, -0.1]) box(g, 0.02, 0.36, 0.02, M.bamboo, x, 0, z);
    box(g, 0.72, 0.014, 0.014, M.bamboo, -0.45, 0.35, z);
    for (let k = 0; k < 7; k++) { const f = add(g, sphGeo(0.04), M.fish, -0.75 + k * 0.1, 0.26, z); f.scale.set(0.5, 1.9, 0.4); }
  }
  // 渔网晾在竿上
  for (const x of [-0.85, -0.25]) box(g, 0.018, 0.4, 0.018, M.wood, x, 0, 0.72);
  const net = box(g, 0.6, 0.3, 0.006, M.net, -0.55, 0.08, 0.72); net.rotation.x = 0.06;
  // 小船：船身 + 篷
  const boat = new THREE.Group();
  const hull = add(boat, cached('hull', () => new THREE.SphereGeometry(0.2, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), M.wood, 0, 0.09, 0);
  hull.scale.set(0.55, 0.5, 2.0);
  const awn = add(boat, cached('awning', () => new THREE.CylinderGeometry(0.1, 0.1, 0.24, 14, 1, true, 0, Math.PI)), M.thatch, 0, 0.1, -0.02);
  awn.rotation.x = Math.PI / 2; awn.rotation.y = Math.PI / 2;
  boat.position.set(0.55, 0.14, 0.2);
  g.add(boat);
  lay(g, 'fish', 'fish', 6, -0.3, 0.02, -0.15, 3, 0.11, 0.1);
  spot(g, -0.45, 0.18, 0.3, 'carry'); spot(g, 0.55, -0.4, 1.6, 'work'); spot(g, 0.6, 0.45, 1.4, 'work'); spot(g, -0.6, 0.55, 0, 'work');
  return finish(g);
}

// ---------- 牧场：栅栏、猪舍、猪、草料 ----------
// ---------- 畜牧：牧场、猪圈、禽舍、草场 ----------
// 圈里摆好一批动物位，渲染时按存栏头数显示前 N 只
function fence(g, w, d, h = 0.18, gap = 0.3, mat = M.wood) {
  const posts = (x0, z0, x1, z1) => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.14));
    for (let k = 0; k <= n; k++) { const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (Math.abs(x) < gap / 2 && z > 0) continue; box(g, 0.022, h, 0.022, mat, x, 0, z); }
  };
  posts(-w / 2, -d / 2, w / 2, -d / 2); posts(-w / 2, -d / 2, -w / 2, d / 2); posts(w / 2, -d / 2, w / 2, d / 2); posts(-w / 2, d / 2, w / 2, d / 2);
  for (const y of [h * 0.4, h * 0.82]) {
    box(g, w, 0.014, 0.014, mat, 0, y, -d / 2); box(g, 0.014, 0.014, d, mat, -w / 2, y, 0); box(g, 0.014, 0.014, d, mat, w / 2, y, 0);
    const side = (w - gap) / 2;
    box(g, side, 0.014, 0.014, mat, -w / 2 + side / 2, y, d / 2); box(g, side, 0.014, 0.014, mat, w / 2 - side / 2, y, d / 2);
  }
}
function makePasture() {
  const g = new THREE.Group();
  box(g, 1.8, 0.012, 1.8, M.crop, 0, 0, 0);
  fence(g, 1.72, 1.72, 0.2, 0.34);
  // 牛棚：草顶、木柱、食槽
  for (const [x, z] of [[-0.82, -0.82], [-0.1, -0.82], [-0.82, -0.42], [-0.1, -0.42]]) box(g, 0.03, 0.3, 0.03, M.wood, x, 0, z);
  roof(g, 0.8, 0.52, 0.18, M.thatch, null, -0.46, 0.3, -0.62, { over: 0.07, thick: 0.05, lift: 0, p: 1.1, ridge: false });
  box(g, 0.66, 0.06, 0.1, M.wood, -0.46, 0.02, -0.4);
  // 草垛（草料多少）、奶桶、腌肉架
  lay(g, 'hay', 'hay', 4, 0.25, 0.012, -0.62, 4, 0.17, 0);
  lay(g, 'milk', 'milk', 6, -0.7, 0.012, 0.55, 3, 0.08, 0.09);
  lay(g, 'wool', 'wool', 4, -0.25, 0.012, 0.72, 4, 0.11, 0);
  for (const x of [0.5, 0.78]) box(g, 0.02, 0.32, 0.02, M.wood, x, 0, 0.72);
  box(g, 0.32, 0.014, 0.014, M.wood, 0.64, 0.32, 0.72);
  lay(g, 'meat', 'meat', 4, 0.54, 0.2, 0.72, 4, 0.07, 0);
  // 水牛与羊（按存栏显示）
  const pen = [-0.78, -0.3, 0.75, 0.6];
  for (let k = 0; k < 12; k++) animal(g, k % 2 ? 'sheep' : 'buffalo', -0.6 + (k % 4) * 0.4, -0.15 + Math.floor(k / 4) * 0.25, pen, 'wander', k * 1.3);
  spot(g, -0.5, -0.25, Math.PI, 'carry'); spot(g, -0.55, 0.4, 0.4, 'work'); spot(g, 0.3, -0.4, 0.2, 'carry');
  return finish(g);
}
const MUD = std(0x5a4430, 0.35);
function makePigsty() {
  const g = new THREE.Group();
  box(g, 1.8, 0.012, 1.8, M.dirt, 0, 0, 0);
  // 泥塘
  const mud = cyl(g, 0.2, 0.2, 0.006, 20, MUD, 0.35, 0.012, 0.4); mud.scale.set(1.3, 1, 0.8);
  // 砖砌猪舍：瓦顶，一排栏口
  box(g, 1.5, 0.22, 0.42, M.plaster, 0, 0.012, -0.62);
  roof(g, 1.5, 0.42, 0.16, M.tile, M.plaster, 0, 0.23, -0.62, { over: 0.07, lift: 0.015, corner: 0.03, flare: 0.02, ornScale: 0.5 });
  for (let k = 0; k < 5; k++) box(g, 0.16, 0.12, 0.012, M.soot, -0.6 + k * 0.3, 0.012, -0.405);
  // 矮墙围出猪场
  const wall = (w, d, x, z) => { box(g, w, 0.12, d, M.plinth, x, 0, z); };
  wall(1.7, 0.05, 0, 0.84); wall(0.05, 1.3, -0.84, 0.17); wall(0.05, 1.3, 0.84, 0.17);
  // 食槽、饲料袋、腌肉
  box(g, 0.7, 0.05, 0.09, M.stone, -0.3, 0.012, -0.28);
  box(g, 0.64, 0.02, 0.05, M.straw, -0.3, 0.05, -0.28);
  lay(g, 'feed', 'feed', 4, 0.5, 0.012, -0.3, 2, 0.12, 0.1);
  for (const x of [-0.75, -0.5]) box(g, 0.02, 0.3, 0.02, M.wood, x, 0, 0.6);
  box(g, 0.28, 0.014, 0.014, M.wood, -0.62, 0.3, 0.6);
  lay(g, 'meat', 'meat', 4, -0.72, 0.18, 0.6, 4, 0.07, 0);
  const pen = [-0.7, -0.2, 0.72, 0.7];
  for (let k = 0; k < 12; k++) animal(g, 'pig', -0.55 + (k % 4) * 0.35, -0.1 + Math.floor(k / 4) * 0.25, pen, 'wander', k * 1.7);
  spot(g, -0.3, -0.15, Math.PI, 'carry'); spot(g, 0.4, -0.15, 2.5, 'work');
  return finish(g);
}
function makeCoop() {
  const g = new THREE.Group();
  box(g, 0.94, 0.01, 0.94, M.dirt, 0, 0, 0);
  // 高脚鸡舍 + 斜梯
  for (const [x, z] of [[-0.38, -0.38], [-0.08, -0.38], [-0.38, -0.18], [-0.08, -0.18]]) box(g, 0.02, 0.12, 0.02, M.wood, x, 0, z);
  box(g, 0.34, 0.16, 0.26, M.wood, -0.23, 0.12, -0.28);
  roof(g, 0.34, 0.26, 0.1, M.thatch, M.wood, -0.23, 0.28, -0.28, { over: 0.04, thick: 0.03, lift: 0, p: 1.1, ridge: false });
  box(g, 0.06, 0.06, 0.012, M.soot, -0.23, 0.16, -0.145);
  const ramp = box(g, 0.07, 0.008, 0.22, M.wood, -0.23, 0.06, -0.04); ramp.rotation.x = 0.55;
  // 竹篱笆小院、小水塘
  fence(g, 0.88, 0.88, 0.1, 0.18, M.bamboo);
  const pond = cyl(g, 0.15, 0.15, 0.008, 18, M.pond, 0.22, 0.01, 0.2); pond.scale.set(1.2, 1, 0.9);
  // 蛋篮、饲料
  lay(g, 'egg', 'egg', 3, 0.15, 0.01, -0.3, 3, 0.1, 0);
  lay(g, 'feed', 'feed', 2, -0.35, 0.01, 0.3, 2, 0.11, 0);
  const kinds = ['hen', 'chicken', 'duck', 'hen', 'goose', 'chicken', 'hen', 'duck', 'chicken', 'hen', 'goose', 'hen'];
  kinds.forEach((k, i) => {
    const swim = k === 'duck' || k === 'goose';
    animal(g, k, swim ? 0.15 + (i % 3) * 0.06 : -0.3 + (i % 4) * 0.12, swim ? 0.15 + (i % 2) * 0.08 : 0.05 + Math.floor(i / 4) * 0.1,
      swim ? [0.08, 0.1, 0.36, 0.3] : [-0.4, -0.05, 0.38, 0.4], swim && i % 2 ? 'swim' : 'wander', i);
  });
  spot(g, 0.05, -0.2, 0.5, 'work');
  return finish(g);
}
function makeMeadow() {
  const g = new THREE.Group();
  box(g, 1.8, 0.012, 1.8, M.dirt, 0, 0, 0);
  const grassMat = std(0x7f9a48, 0.95); grassMat.side = THREE.DoubleSide;
  const geo = cached('grassTuft', () => {
    const parts = [];
    for (let k = 0; k < 6; k++) {
      const p = new THREE.ConeGeometry(0.03, 0.22, 3, 1, true); p.translate(0, 0.11, 0);
      p.rotateZ((Math.sin(k * 3.1) * 0.35)); p.rotateY(k * 1.05); p.translate(Math.cos(k * 2.3) * 0.03, 0, Math.sin(k * 2.3) * 0.03);
      parts.push(p);
    }
    return mergeGeos(parts);
  });
  const pts = [];
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) { const x = -0.82 + c * 0.18 + (r % 2) * 0.06, z = -0.82 + r * 0.18; if (x > 0.3 && z > 0.3) continue; pts.push([x, z]); }
  const grass = new THREE.InstancedMesh(geo, grassMat, pts.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  pts.forEach(([x, z], i) => { const k = 0.8 + Math.random() * 0.5; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6); m4.compose(p.set(x, 0, z), q, sc.set(k, k, k)); grass.setMatrixAt(i, m4); });
  grass.castShadow = true;
  const crops = new THREE.Group(); crops.add(grass); g.add(crops);
  // 晒草架 + 草垛
  for (const x of [0.4, 0.8]) box(g, 0.02, 0.26, 0.02, M.wood, x, 0, 0.45);
  box(g, 0.44, 0.012, 0.012, M.wood, 0.6, 0.24, 0.45);
  box(g, 0.4, 0.1, 0.02, M.hay, 0.6, 0.12, 0.46);
  lay(g, 'hay', 'hay', 3, 0.45, 0.012, 0.72, 3, 0.16, 0);
  spot(g, -0.5, -0.4, 0.4, 'hoe'); spot(g, 0.0, 0.1, -0.8, 'hoe'); spot(g, 0.6, 0.6, 2.8, 'carry');
  finish(g);
  g.userData.crops = crops;
  g.userData.cropMat = grassMat;
  return g;
}

// ---------- 茶园：梯田上一行行茶丛、焙茶亭 ----------
function makeTeagarden() {
  const g = new THREE.Group();
  for (let r = 0; r < 4; r++) {
    const z = -0.7 + r * 0.38, y = (3 - r) * 0.05;
    box(g, 1.8, 0.05 + y, 0.38, M.earth, 0, 0, z);
    box(g, 1.8, 0.02, 0.02, M.stone, 0, y + 0.03, z + 0.18);
    const n = r === 3 ? 5 : 7;
    for (let k = 0; k < n; k++) {
      const x = -0.75 + k * 0.24 + (r % 2) * 0.1;
      if (r === 3 && x > 0.2) continue;
      const b = add(g, sphGeo(0.11), k % 3 ? M.teaLeaf : M.leafDark, x, y + 0.08, z - 0.02); b.scale.set(1.15, 0.6, 0.75);
    }
  }
  // 焙茶亭 + 炒锅
  for (const [x, z] of [[0.45, 0.45], [0.85, 0.45], [0.45, 0.85], [0.85, 0.85]]) box(g, 0.025, 0.28, 0.025, M.timber, x, 0.05, z);
  roof(g, 0.46, 0.46, 0.14, M.tile, null, 0.65, 0.33, 0.65, { type: 'hip', over: 0.06, lift: 0.02, corner: 0.05, flare: 0.03, ornScale: 0.5 });
  box(g, 0.18, 0.1, 0.18, M.stone, 0.65, 0.05, 0.65);
  add(g, latheGeo('bowl', BOWL), M.soot, 0.65, 0.15, 0.65).scale.setScalar(1.6);
  lay(g, 'tea', 'tea', 4, -0.4, 0.05, 0.75, 4, 0.11, 0);
  spot(g, -0.5, -0.5, 0.2, 'pick'); spot(g, 0.2, -0.15, -0.6, 'pick'); spot(g, -0.3, 0.2, 2.6, 'pick'); spot(g, 0.65, 0.42, 0, 'work');
  return finish(g);
}

// ---------- 漆林：漆树、割口挂桶、小棚 ----------
function makeGrove() {
  const g = new THREE.Group();
  box(g, 1.8, 0.015, 1.8, M.dirt, 0, 0, 0);
  const trees = [[-0.6, -0.6], [0.0, -0.65], [0.6, -0.55], [-0.65, 0.0], [0.05, -0.05], [-0.55, 0.6], [0.0, 0.55]];
  trees.forEach(([x, z], k) => {
    cyl(g, 0.025, 0.038, 0.34, 12, M.wood, x, 0, z);
    g.add(foliageSprite(0, 0.2, x, 0.42, z, false, (k % 7) / 7));
    g.add(foliageSprite(0, 0.15, x + 0.08, 0.36, z + 0.05, false, ((k + 3) % 7) / 7));
    // 割口与挂桶
    box(g, 0.004, 0.06, 0.03, M.lacquerBlack, x + 0.036, 0.12, z);
    cyl(g, 0.022, 0.018, 0.035, 10, M.wood, x + 0.05, 0.08, z);
  });
  box(g, 0.42, 0.22, 0.3, M.wood, 0.6, 0, 0.55);
  roof(g, 0.42, 0.3, 0.14, M.thatch, M.wood, 0.6, 0.22, 0.55, { over: 0.06, thick: 0.05, lift: 0, p: 1.1, ridge: false });
  lay(g, 'sap', 'sap', 4, 0.35, 0.015, 0.25, 4, 0.08, 0);
  spot(g, -0.5, -0.5, 0.5, 'work'); spot(g, 0.1, 0.05, -1.2, 'work'); spot(g, 0.5, 0.3, 3.0, 'carry');
  return finish(g);
}

// ---------- 漆坊：作坊、荫房、晾漆器的木架 ----------
function makeLacquer() {
  const g = new THREE.Group();
  box(g, 1.8, 0.03, 1.8, M.paving, 0, 0, 0);
  box(g, 1.0, 0.05, 0.6, M.plinth, -0.2, 0.03, -0.45);
  box(g, 0.94, 0.3, 0.5, M.plaster, -0.2, 0.08, -0.5);
  for (let k = 0; k <= 4; k++) box(g, 0.035, 0.3, 0.035, M.timber, -0.67 + k * 0.235, 0.08, -0.24);
  for (const x of [-0.5, -0.2, 0.1]) box(g, 0.15, 0.2, 0.012, M.window, x, 0.11, -0.245);
  brackets(g, 0.94, 0.39, -0.25, 6);
  roof(g, 0.94, 0.5, 0.24, M.tile, M.plaster, -0.2, 0.42, -0.5, { over: 0.12, lift: 0.025, corner: 0.07, flare: 0.04, sheng: 0.03, barge: true });
  // 荫房（阴干漆器的小屋，门窗紧闭）
  box(g, 0.36, 0.3, 0.36, M.wood, 0.62, 0.03, -0.5);
  roof(g, 0.36, 0.36, 0.14, M.tile, M.wood, 0.62, 0.33, -0.5, { over: 0.06, lift: 0.02, corner: 0.04, flare: 0.02, ornScale: 0.5 });
  // 晾架：红黑漆盘漆盒
  for (const x of [-0.7, -0.1]) box(g, 0.025, 0.32, 0.025, M.wood, x, 0.03, 0.25);
  for (const y of [0.13, 0.25]) {
    box(g, 0.62, 0.012, 0.16, M.wood, -0.4, y, 0.25);
    for (let k = 0; k < 4; k++) {
      const m = cyl(g, 0.05, 0.05, 0.012, 18, k % 2 ? M.lacquerBlack : M.lacquerRed, -0.62 + k * 0.15, y + 0.012, 0.25);
      m.scale.set(1, 1, 0.9);
    }
  }
  box(g, 0.36, 0.05, 0.2, M.wood, 0.45, 0.03, 0.4);
  lay(g, 'lacquer', 'lacquer', 6, 0.33, 0.08, 0.36, 3, 0.12, 0.09, 3, 0.046);
  lay(g, 'sap', 'sap', 4, 0.3, 0.03, 0.7, 4, 0.09, 0);
  lay(g, 'wood', 'wood', 4, -0.75, 0.03, 0.62, 2, 0.2, 0, 2, 0.1);
  spot(g, -0.5, 0.0, Math.PI, 'work'); spot(g, -0.2, 0.05, Math.PI, 'work'); spot(g, 0.2, 0.15, 0.4, 'work'); spot(g, 0.55, 0.65, -0.6, 'carry'); spot(g, -0.75, 0.55, 1.0, 'work');
  return finish(g);
}

// ---------- 书院：院墙、讲堂、碑亭、松柏 ----------
function makeAcademy() {
  const g = new THREE.Group();
  box(g, 1.86, 0.02, 1.86, M.paving, 0, 0, 0);
  const e = 0.88, wallH = 0.22;
  const wall = (w, d, x, z) => { box(g, w, wallH, d, M.plaster, x, 0, z); box(g, w + 0.03, 0.03, d + 0.03, M.tile, x, wallH, z); };
  wall(1.8, 0.05, 0, -e); wall(0.05, 1.8, -e, 0); wall(0.05, 1.8, e, 0);
  wall(0.7, 0.05, -0.55, e); wall(0.7, 0.05, 0.55, e);
  // 门楼
  for (const x of [-0.15, 0.15]) box(g, 0.04, 0.3, 0.04, M.timber, x, 0, e);
  roof(g, 0.4, 0.14, 0.1, M.tile, null, 0, 0.3, e, { over: 0.06, thick: 0.025, lift: 0.02, corner: 0.05, flare: 0.03, ornScale: 0.6 });
  box(g, 0.18, 0.06, 0.01, M.lacquerBlack, 0, 0.22, e + 0.03);
  // 讲堂
  box(g, 1.1, 0.06, 0.6, M.plinth, 0, 0, -0.42);
  box(g, 1.0, 0.34, 0.46, M.plaster, 0, 0.06, -0.45);
  for (let k = 0; k <= 5; k++) cyl(g, 0.022, 0.026, 0.34, 14, M.timber, -0.5 + k * 0.2, 0.06, -0.18);
  for (let k = 0; k < 5; k++) box(g, 0.16, 0.24, 0.012, M.window, -0.4 + k * 0.2, 0.08, -0.225);
  brackets(g, 1.0, 0.44, -0.19, 8);
  roof(g, 1.0, 0.5, 0.3, M.tile, null, 0, 0.47, -0.45, { type: 'hip', over: 0.13, lift: 0.025, corner: 0.1, flare: 0.06, tipLen: 0.04 });
  box(g, 0.24, 0.07, 0.012, M.lacquerBlack, 0, 0.38, -0.175);
  // 碑亭 + 石碑
  for (const [x, z] of [[-0.68, 0.28], [-0.42, 0.28], [-0.68, 0.54], [-0.42, 0.54]]) box(g, 0.025, 0.26, 0.025, M.timber, x, 0, z);
  pavilionRoof(g, 4, 0.22, 0.12, M.tile, -0.55, 0.26, 0.41, { rot: Math.PI / 4 });
  box(g, 0.1, 0.03, 0.06, M.stone, -0.55, 0, 0.41);
  box(g, 0.08, 0.18, 0.025, M.stone, -0.55, 0.03, 0.41);
  // 松柏、石灯
  for (const [x, z] of [[0.5, 0.25], [0.6, 0.55]]) { cyl(g, 0.018, 0.028, 0.3, 12, M.wood, x, 0, z); g.add(foliageSprite(1, 0.2, x, 0.32, z, true)); g.add(foliageSprite(1, 0.16, x, 0.46, z, true)); }
  box(g, 0.05, 0.12, 0.05, M.stone, 0.2, 0, 0.05); box(g, 0.08, 0.05, 0.08, M.stone, 0.2, 0.12, 0.05);
  for (let k = 0; k < 4; k++) box(g, 0.12, 0.012, 0.09, M.stone, 0, 0.02, 0.75 - k * 0.2);
  spot(g, -0.2, 0.0, Math.PI, 'bow'); spot(g, 0.15, 0.1, Math.PI, 'bow'); spot(g, 0.0, -0.1, 0, 'serve');
  return finish(g);
}

// ---------- 戏楼：高台戏台、重檐、观众条凳 ----------
function makeOpera() {
  const g = new THREE.Group();
  box(g, 1.86, 0.02, 1.86, M.paving, 0, 0, 0);
  const z = -0.35;
  box(g, 1.2, 0.24, 0.8, M.plinth, 0, 0, z);
  box(g, 1.12, 0.02, 0.72, M.wood, 0, 0.24, z);
  // 后台墙与出将入相门
  box(g, 1.12, 0.5, 0.06, M.plaster, 0, 0.26, z - 0.33);
  box(g, 0.9, 0.3, 0.012, M.painted, 0, 0.32, z - 0.295);
  for (const x of [-0.3, 0.3]) box(g, 0.14, 0.22, 0.014, M.clothRed, x, 0.26, z - 0.292);
  // 台柱（红漆）、栏杆
  for (const x of [-0.52, -0.17, 0.17, 0.52]) cyl(g, 0.026, 0.03, 0.52, 16, M.timber, x, 0.26, z + 0.33);
  for (const x of [-0.52, 0.52]) cyl(g, 0.026, 0.03, 0.52, 16, M.timber, x, 0.26, z - 0.02);
  box(g, 1.1, 0.06, 0.012, M.painted, 0, 0.7, z + 0.34);
  brackets(g, 1.1, 0.78, z + 0.34, 8);
  // 重檐歇山
  roof(g, 1.16, 0.8, 0.22, M.tile, null, 0, 0.82, z, { type: 'skirt', tMax: 0.42, over: 0.12, lift: 0.025, corner: 0.1, flare: 0.07, tipLen: 0.05, ridgeW: 0.028, ridgeH: 0.03 });
  box(g, 0.9, 0.18, 0.56, M.timber, 0, 0.9, z);
  roof(g, 0.9, 0.56, 0.26, M.glazeG, null, 0, 1.08, z, { type: 'hip', over: 0.12, lift: 0.025, corner: 0.14, flare: 0.09, tipLen: 0.06, ridgeMat: M.ridgeGold, ornScale: 1.1 });
  lanternPair(g, -0.45, 0.45, 0.6, z + 0.42);
  // 旗幡
  for (const x of [-0.8, 0.8]) { box(g, 0.02, 0.9, 0.02, M.wood, x, 0, 0.2); box(g, 0.006, 0.36, 0.09, M.clothOchre, x, 0.48, 0.25); }
  // 条凳
  for (let r = 0; r < 3; r++) for (const x of [-0.42, 0.42]) {
    box(g, 0.5, 0.012, 0.07, M.wood, x, 0.1, 0.35 + r * 0.18);
    for (const dx of [-0.2, 0.2]) box(g, 0.02, 0.1, 0.05, M.wood, x + dx, 0, 0.35 + r * 0.18);
  }
  spot(g, -0.15, -0.3, 0, 'serve'); spot(g, 0.2, -0.25, 0.3, 'bow'); spot(g, -0.4, 0.5, Math.PI, 'work'); spot(g, 0.4, 0.68, Math.PI, 'work');
  return finish(g);
}

// ---------- 纺织坊：作坊、纺车、织机、晾布架 ----------
function spinningWheel(g, x, z, ry) {
  const w = new THREE.Group();
  box(w, 0.2, 0.025, 0.06, M.wood, 0, 0.06, 0);
  for (const dx of [-0.08, 0.08]) box(w, 0.02, 0.06, 0.02, M.wood, dx, 0, 0);
  for (const dz of [-0.02, 0.02]) box(w, 0.012, 0.12, 0.012, M.wood, -0.05, 0.085, dz);
  const wheel = add(w, cached('spinWheel', () => new THREE.TorusGeometry(0.07, 0.006, 6, 24)), M.wood, -0.05, 0.19, 0);
  for (let k = 0; k < 4; k++) add(w, cached('spoke', () => new THREE.BoxGeometry(0.004, 0.14, 0.004)), M.wood, -0.05, 0.19, 0).rotation.z = k * Math.PI / 4;
  void wheel;
  add(w, sphGeo(0.02), AM.wool, 0.07, 0.1, 0);
  w.position.set(x, 0, z); w.rotation.y = ry; g.add(w);
}
function makeTextile() {
  const g = new THREE.Group();
  box(g, 1.8, 0.03, 1.8, M.paving, 0, 0, 0);
  box(g, 1.0, 0.05, 0.6, M.plinth, -0.2, 0.03, -0.45);
  box(g, 0.94, 0.3, 0.5, M.plaster, -0.2, 0.08, -0.5);
  for (let k = 0; k <= 4; k++) box(g, 0.035, 0.3, 0.035, M.timber, -0.67 + k * 0.235, 0.08, -0.24);
  for (const x of [-0.5, -0.2, 0.1]) box(g, 0.16, 0.2, 0.012, M.window, x, 0.11, -0.245);
  brackets(g, 0.94, 0.39, -0.25, 6);
  roof(g, 0.94, 0.5, 0.24, M.tile, M.plaster, -0.2, 0.42, -0.5, { over: 0.12, lift: 0.025, corner: 0.07, flare: 0.04, sheng: 0.03, barge: true });
  // 廊下两架纺车、一架织机
  spinningWheel(g, -0.55, 0.0, 0.3); spinningWheel(g, -0.2, 0.05, -0.2);
  loom(g, 0.25, 0.02);
  // 晾布架：几匹染好的毛布
  for (const x of [0.45, 0.85]) box(g, 0.025, 0.42, 0.025, M.wood, x, 0.03, 0.55);
  box(g, 0.44, 0.02, 0.02, M.wood, 0.65, 0.44, 0.55);
  CLOTHS().forEach((m, k) => box(g, 0.08, 0.3, 0.006, m, 0.5 + k * 0.1, 0.13, 0.55));
  // 羊毛包、毛布卷
  lay(g, 'wool', 'wool', 4, -0.7, 0.03, 0.5, 2, 0.12, 0.12);
  box(g, 0.34, 0.04, 0.2, M.wood, -0.25, 0.03, 0.62);
  lay(g, 'cloth', 'cloth', 6, -0.38, 0.07, 0.62, 3, 0.15, 0, 3, 0.05);
  spot(g, -0.55, 0.15, Math.PI, 'weave'); spot(g, -0.2, 0.2, Math.PI, 'weave'); spot(g, 0.25, 0.2, Math.PI, 'weave'); spot(g, 0.6, 0.35, 0.3, 'work');
  return finish(g);
}

// ---------- 伐木场：锯木架、原木堆、工棚、树桩 ----------
function makeLumber() {
  const g = new THREE.Group();
  box(g, 1.8, 0.015, 1.8, M.dirt, 0, 0, 0);
  // 工棚
  for (const [x, z] of [[-0.8, -0.8], [-0.2, -0.8], [-0.8, -0.35], [-0.2, -0.35]]) box(g, 0.03, 0.3, 0.03, M.wood, x, 0, z);
  roof(g, 0.66, 0.5, 0.16, M.thatch, null, -0.5, 0.3, -0.575, { over: 0.07, thick: 0.05, lift: 0, p: 1.1, ridge: false });
  box(g, 0.5, 0.04, 0.2, M.wood, -0.5, 0.12, -0.6);
  // 锯木架 + 横放的原木 + 大锯
  for (const x of [0.05, 0.45]) { const a1 = box(g, 0.03, 0.28, 0.03, M.wood, x, 0, -0.45); a1.rotation.z = 0.35; const a2 = box(g, 0.03, 0.28, 0.03, M.wood, x, 0, -0.45); a2.rotation.z = -0.35; }
  const log = add(g, cylGeo(0.06, 0.06, 0.7, 14), M.wood, 0.25, 0.24, -0.45); log.rotation.z = Math.PI / 2; log.position.x = 0.25 + 0.35 - 0.35;
  box(g, 0.012, 0.22, 0.004, M.bronze, 0.25, 0.14, -0.39);
  // 原木堆（金字塔形）
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) {
    const l = add(g, cylGeo(0.055, 0.055, 0.7, 12), M.wood, 0, 0.055 + r * 0.095, 0); l.rotation.x = Math.PI / 2;
    l.position.set(-0.55 + k * 0.115 + r * 0.057, 0.055 + r * 0.095, 0.3);
  }
  // 树桩、斧头
  for (const [x, z] of [[0.6, 0.5], [0.3, 0.75], [0.75, 0.15]]) { cyl(g, 0.06, 0.07, 0.07, 12, M.wood, x, 0, z); cyl(g, 0.055, 0.055, 0.004, 12, M.straw, x, 0.07, z); }
  const ax = box(g, 0.01, 0.12, 0.01, M.wood, 0.6, 0.1, 0.5); ax.rotation.z = 0.5;
  lay(g, 'wood', 'wood', 6, 0.15, 0.015, 0.1, 3, 0.2, 0.18);
  spot(g, 0.25, -0.25, Math.PI, 'work'); spot(g, 0.55, 0.35, 0.8, 'hoe'); spot(g, -0.3, 0.55, 0.2, 'carry'); spot(g, 0.0, 0.7, -0.5, 'carry');
  return finish(g);
}


// ---------- 稻田、麦田：同样是 3×3 的田，作物几何不同 ----------
function plantGeo(key, leaves, stemH, ear) {
  return cached(key, () => {
    const parts = [];
    leaves.forEach(([th, len, lean, w0]) => {
      const cx = Math.cos(th), cz = Math.sin(th), pos = [], idx = [], steps = 6;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, out = lean * t * t, y = len * t - 0.03 * t * t, w = w0 * (1 - t * 0.85);
        pos.push(cx * out - cz * w, y, cz * out + cx * w, cx * out + cz * w, y, cz * out - cx * w);
        if (k) { const a = (k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      parts.push(g);
    });
    const stem = new THREE.CylinderGeometry(0.003, 0.005, stemH, 6); stem.translate(0, stemH / 2, 0);
    parts.push(stem, ear());
    return mergeGeos(parts);
  });
}
function cropField(g, geo, color, skip) {
  const cropMat = std(color, 0.9); cropMat.side = THREE.DoubleSide;
  const pts = [];
  for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) {
    const x = -1.3 + (c + 0.5) * (2.6 / 12), z = -1.3 + (r + 0.5) * (2.6 / 12);
    if (skip(x, z)) continue;
    pts.push([x, z]);
  }
  const crops = new THREE.InstancedMesh(geo, cropMat, pts.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  pts.forEach(([x, z], i) => {
    const k = 0.85 + Math.random() * 0.35;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI);
    m4.compose(p.set(x + (Math.random() - 0.5) * 0.04, 0, z + (Math.random() - 0.5) * 0.04), q, sc.set(k, k, k));
    crops.setMatrixAt(i, m4);
  });
  crops.castShadow = true;
  const cropGroup = new THREE.Group(); cropGroup.add(crops); g.add(cropGroup);
  return { cropGroup, cropMat };
}
// 稻田：一畦畦水田，田埂隔开，稻株细长、稻穗低垂
function makePaddy() {
  const g = new THREE.Group();
  box(g, 2.7, 0.012, 2.7, M.dirt, 0, 0, 0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    if (r === 0 && c === 2) continue;
    box(g, 0.82, 0.008, 0.82, M.pond, -0.9 + c * 0.9, 0.012, -0.9 + r * 0.9);
  }
  for (let k = 0; k <= 3; k++) { box(g, 2.7, 0.04, 0.06, M.earth, 0, 0.0, -1.35 + k * 0.9); box(g, 0.06, 0.04, 2.7, M.earth, -1.35 + k * 0.9, 0.0, 0); }
  const geo = plantGeo('rice', [0, 1.2, 2.4, 3.6, 4.8, 5.7].map((th, b) => [th, 0.22 + (b % 3) * 0.02, 0.035, 0.006]), 0.24,
    () => { const e = new THREE.SphereGeometry(0.012, 10, 8); e.scale(1, 3.2, 1); e.rotateZ(1.3); e.translate(0.035, 0.23, 0); return e; });
  const { cropGroup, cropMat } = cropField(g, geo, 0x5f9a3a, (x, z) => x > 0.45 && z < -0.45);
  // 田边：水车、草棚、稻草垛
  box(g, 0.4, 0.22, 0.3, M.wood, 0.9, 0.012, -0.95);
  roof(g, 0.4, 0.3, 0.16, M.thatch, M.wood, 0.9, 0.23, -0.95, { over: 0.06, thick: 0.05, lift: 0, p: 1.1, ridge: false });
  const wheel = add(g, cached('waterwheel', () => { const t = new THREE.TorusGeometry(0.14, 0.012, 6, 20); t.rotateY(Math.PI / 2); return t; }), M.wood, 0.55, 0.15, -0.62);
  void wheel;
  const axle = cyl(g, 0.012, 0.012, 0.18, 8, M.wood, 0.46, 0.15, -0.62); axle.rotation.z = Math.PI / 2;
  for (const z of [-0.69, -0.55]) box(g, 0.02, 0.17, 0.02, M.wood, 0.55, 0, z);
  lay(g, 'harvest', 'sheaf', 6, 0.75, 0.012, -0.6, 3, 0.11, 0.12);
  spot(g, -0.85, -0.85, 0.3, 'hoe'); spot(g, 0.05, 0.05, -0.5, 'hoe'); spot(g, -0.85, 0.9, 2.6, 'hoe'); spot(g, 0.9, 0.85, 1.2, 'hoe'); spot(g, 0.0, 0.9, 0, 'hoe'); spot(g, -0.9, 0.0, 3.0, 'hoe');
  animal(g, 'duck', -0.9, -0.9, [-1.25, -1.25, -0.5, -0.5], 'swim');
  animal(g, 'duck', -0.8, -0.75, [-1.25, -1.25, -0.5, -0.5], 'swim', 2);
  animal(g, 'buffalo', 0.95, 0.2, [0.5, -0.3, 1.25, 1.25]);
  finish(g);
  g.userData.crops = cropGroup; g.userData.cropMat = cropMat;
  return g;
}
// 麦田：麦秆笔直、麦穗朝上，田边有打麦场和石碾
function makeWheatfield() {
  const g = new THREE.Group();
  const geo = plantGeo('wheat', [[0, 0.12, 0.05, 0.007], [2.1, 0.11, 0.05, 0.007], [4.2, 0.1, 0.045, 0.007]], 0.3,
    () => { const e = new THREE.SphereGeometry(0.012, 10, 8); e.scale(1, 3.4, 1); e.translate(0, 0.33, 0); return e; });
  const { cropGroup, cropMat } = cropField(g, geo, 0x6f9a3a, (x, z) => x > 0.45 && z < -0.45);
  box(g, 0.8, 0.012, 0.8, M.paving, 0.88, 0, -0.88);
  const roller = cyl(g, 0.06, 0.06, 0.2, 14, M.stone, 0.75, 0.06, -0.75); roller.rotation.z = Math.PI / 2;
  box(g, 0.012, 0.012, 0.3, M.wood, 0.75, 0.06, -0.6);
  for (let k = 0; k < 3; k++) add(g, coneGeo(0.12, 0.22, 12), M.straw, 1.05, 0.012, -1.05 + k * 0.18);
  lay(g, 'harvest', 'sheaf', 6, 0.65, 0.012, -1.1, 3, 0.11, 0.12);
  spot(g, -0.8, -0.3, 0.3, 'hoe'); spot(g, 0.1, 0.6, -0.5, 'hoe'); spot(g, -0.4, 0.95, 2.6, 'hoe'); spot(g, 0.9, -0.6, 1.2, 'work'); spot(g, -0.9, 0.5, 0.0, 'hoe'); spot(g, 0.3, -0.3, 3.0, 'hoe');
  const ox = animal(g, 'buffalo', 0.9, -0.3, [-1.25, -1.25, 1.25, 1.25], 'plough');
  const plough = new THREE.Group();
  const beam = box(plough, 0.012, 0.012, 0.22, M.wood, 0, 0.09, -0.2); beam.rotation.x = -0.25;
  box(plough, 0.12, 0.01, 0.012, M.wood, 0, 0.13, -0.1);
  const share = box(plough, 0.03, 0.04, 0.05, M.bronze, 0, 0.0, -0.3); share.rotation.x = 0.5;
  const farmer = makeWalker('hoe'); farmer.position.set(0, 0, -0.42); plough.add(farmer);
  ox.add(plough); ox.userData.plough = plough;
  finish(g);
  g.userData.crops = cropGroup; g.userData.cropMat = cropMat;
  return g;
}

// ---------- 税课司：小衙门，红门、匾额，门口账桌 ----------
function makeTaxoffice() {
  const g = new THREE.Group();
  box(g, 0.9, 0.03, 0.9, M.paving, 0, 0, 0);
  box(g, 0.64, 0.05, 0.42, M.plinth, 0, 0.03, -0.16);
  box(g, 0.6, 0.3, 0.38, M.plaster, 0, 0.08, -0.17);
  for (const x of [-0.3, 0.3]) box(g, 0.04, 0.3, 0.04, M.timber, x, 0.08, 0.03);
  box(g, 0.2, 0.24, 0.012, M.timber, 0, 0.08, 0.025);
  for (const x of [-0.05, 0.05]) cyl(g, 0.008, 0.008, 0.004, 8, M.ridgeGold, x, 0.2, 0.032).rotation.x = Math.PI / 2;
  box(g, 0.22, 0.07, 0.012, M.lacquerBlack, 0, 0.32, 0.035); box(g, 0.16, 0.04, 0.004, M.ridgeGold, 0, 0.335, 0.042);
  brackets(g, 0.6, 0.38, 0.03, 4);
  roof(g, 0.6, 0.38, 0.2, M.tile, M.plaster, 0, 0.4, -0.17, { over: 0.09, lift: 0.025, corner: 0.06, flare: 0.04, sheng: 0.02, ornScale: 0.6 });
  // 门口账桌、算盘、钱箱
  box(g, 0.3, 0.1, 0.12, M.wood, 0.18, 0.03, 0.28);
  box(g, 0.1, 0.012, 0.05, M.wood, 0.12, 0.13, 0.28);
  for (let k = 0; k < 4; k++) box(g, 0.004, 0.004, 0.05, M.lacquerBlack, 0.09 + k * 0.02, 0.145, 0.28);
  box(g, 0.08, 0.02, 0.06, M.plaster, 0.26, 0.13, 0.28);
  box(g, 0.12, 0.08, 0.08, M.lacquerRed, -0.25, 0.03, 0.3);
  lanternPair(g, -0.22, 0.22, 0.3, 0.06);
  spot(g, 0.18, 0.4, Math.PI, 'serve'); spot(g, -0.15, 0.2, 0.3, 'work');
  return finish(g);
}
// ---------- 巡检司：小衙署，兵器架、望杆、灯笼 ----------
function makePolice() {
  const g = new THREE.Group();
  box(g, 0.9, 0.03, 0.9, M.dirt, 0, 0, 0);
  box(g, 0.6, 0.28, 0.36, M.stone, 0, 0.03, -0.18);
  for (const x of [-0.3, 0.3]) box(g, 0.04, 0.28, 0.04, M.timber, x, 0.03, 0.0);
  box(g, 0.2, 0.22, 0.012, M.door, 0, 0.03, 0.0);
  box(g, 0.2, 0.06, 0.012, M.clothRed, 0, 0.27, 0.006);
  roof(g, 0.6, 0.36, 0.18, M.tile, M.stone, 0, 0.31, -0.18, { over: 0.08, lift: 0.02, corner: 0.05, flare: 0.03, sheng: 0.02, ornScale: 0.5 });
  // 兵器架：几根长棍、长枪
  for (const x of [0.22, 0.38]) box(g, 0.02, 0.26, 0.02, M.wood, x, 0.03, 0.22);
  box(g, 0.2, 0.015, 0.015, M.wood, 0.3, 0.24, 0.22);
  for (let k = 0; k < 4; k++) { const sp = box(g, 0.008, 0.36, 0.008, M.wood, 0.23 + k * 0.045, 0.03, 0.24); sp.rotation.x = -0.12; if (k % 2) add(g, coneGeo(0.012, 0.04, 4), M.iron, 0.23 + k * 0.045, 0.38, 0.2); }
  // 望杆与旗
  box(g, 0.02, 0.8, 0.02, M.wood, -0.35, 0.03, 0.3);
  box(g, 0.14, 0.1, 0.005, M.clothRed, -0.28, 0.7, 0.3);
  lanternPair(g, -0.2, 0.2, 0.26, 0.04);
  spot(g, 0.0, 0.25, Math.PI, 'work'); spot(g, -0.2, 0.35, 0.3, 'work');
  return finish(g);
}

// ---------- 铁匠铺：炉子、风箱、铁砧、磨石、挂着的工具 ----------
function makeToolsmith() {
  const g = new THREE.Group();
  box(g, 0.9, 0.02, 0.9, M.dirt, 0, 0, 0);
  box(g, 0.6, 0.28, 0.34, M.stone, 0, 0.02, -0.2);
  for (const x of [-0.3, 0.3]) box(g, 0.035, 0.28, 0.035, M.timber, x, 0.02, -0.02);
  roof(g, 0.6, 0.4, 0.16, M.tile, M.stone, 0, 0.3, -0.2, { over: 0.07, lift: 0.02, corner: 0.04, flare: 0.02, sheng: 0.015, ornScale: 0.5 });
  // 炉子 + 火光 + 烟
  box(g, 0.18, 0.14, 0.16, M.terracotta, -0.18, 0.02, 0.05);
  box(g, 0.08, 0.05, 0.01, M.lantern, -0.18, 0.05, 0.135);
  cyl(g, 0.03, 0.035, 0.3, 10, M.terracotta, -0.18, 0.16, 0.02);
  const smoke = [0, 1].map(k => g.add(foliageSprite(5, 0.07, -0.18, 0.48, 0.02, false, k / 2)) && g.children[g.children.length - 1]);
  g.userData.activeOnly = smoke;
  box(g, 0.1, 0.06, 0.07, M.wood, -0.36, 0.02, 0.05);
  // 铁砧、磨石
  cyl(g, 0.04, 0.05, 0.08, 10, M.wood, 0.08, 0.02, 0.12); box(g, 0.08, 0.035, 0.04, M.iron, 0.08, 0.1, 0.12);
  const gs = cyl(g, 0.05, 0.05, 0.025, 14, M.stone, 0.28, 0.08, 0.15); gs.rotation.z = Math.PI / 2;
  for (const x of [0.25, 0.31]) box(g, 0.015, 0.09, 0.015, M.wood, x, 0.02, 0.15);
  // 墙上挂的工具
  for (let k = 0; k < 4; k++) { box(g, 0.008, 0.14, 0.008, M.wood, 0.05 + k * 0.06, 0.08, -0.028); box(g, 0.03, 0.012, 0.006, M.iron, 0.05 + k * 0.06, 0.08, -0.026); }
  lay(g, 'tools', 'tools', 3, -0.28, 0.02, 0.34, 3, 0.15, 0);
  lay(g, 'iron', 'iron', 2, 0.22, 0.02, 0.36, 2, 0.12, 0);
  lay(g, 'wood', 'wood', 2, 0.32, 0.02, -0.3, 1, 0, 0.1, 1, 0.08);
  spot(g, 0.08, 0.26, Math.PI, 'work'); spot(g, -0.18, 0.25, Math.PI, 'stoke'); spot(g, 0.28, 0.3, -0.5, 'work');
  return finish(g);
}

// ---------- 马场：围栏、马厩、草料、饮水槽，按存栏显示马 ----------
function makeStable() {
  const g = new THREE.Group();
  box(g, 1.8, 0.012, 1.8, M.dirt, 0, 0, 0);
  fence(g, 1.72, 1.72, 0.22, 0.3);
  for (const [x, z] of [[-0.85, -0.85], [0.1, -0.85], [-0.85, -0.38], [0.1, -0.38]]) box(g, 0.035, 0.34, 0.035, M.wood, x, 0, z);
  box(g, 0.96, 0.3, 0.06, M.wood, -0.375, 0.01, -0.85);
  roof(g, 1.0, 0.56, 0.2, M.tile, null, -0.375, 0.34, -0.615, { over: 0.07, lift: 0.02, corner: 0.05, flare: 0.03, sheng: 0.015, ornScale: 0.5 });
  for (let k = 0; k < 4; k++) box(g, 0.02, 0.18, 0.4, M.wood, -0.8 + k * 0.28, 0.01, -0.62);
  box(g, 0.5, 0.06, 0.1, M.wood, 0.5, 0.01, 0.2);
  box(g, 0.46, 0.01, 0.08, M.pond, 0.5, 0.072, 0.2);
  lay(g, 'hay', 'hay', 4, 0.35, 0.012, -0.65, 4, 0.15, 0);
  const pen = [-0.78, -0.25, 0.78, 0.78];
  for (let k = 0; k < 16; k++) animal(g, 'horse', -0.6 + (k % 4) * 0.4, -0.1 + Math.floor(k / 4) * 0.22, pen, 'wander', k * 1.1);
  spot(g, 0.3, -0.3, 0.2, 'carry'); spot(g, -0.5, -0.25, Math.PI, 'work'); spot(g, 0.6, 0.45, -1.5, 'work');
  return finish(g);
}

// ---------- 采石场：凿成台阶的石崖、吊石木架、石料堆、工棚 ----------
function makeQuarry() {
  const g = new THREE.Group();
  box(g, 1.8, 0.02, 1.8, M.dirt, 0, 0, 0);
  // 后面的石崖：一级级凿下去的台阶
  for (const [w, h, d, z] of [[1.7, 0.5, 0.3, -0.72], [1.4, 0.34, 0.26, -0.45], [1.0, 0.18, 0.22, -0.22]]) box(g, w, h, d, M.stone, -0.05, 0.02, z);
  for (const [x, z, r, sd] of [[-0.7, -0.72, 0.2, 51], [0.65, -0.7, 0.22, 53], [0.0, -0.8, 0.18, 57]]) { const rk = add(g, rockGeo(r, sd), M.plinth, x, 0.45, z); rk.scale.set(1.2, 0.7, 0.8); }
  // 凿痕：几道深色缝
  for (const x of [-0.5, -0.1, 0.3]) box(g, 0.012, 0.3, 0.01, M.soot, x, 0.06, -0.57);
  // 吊石木架：两根斜柱 + 横梁 + 吊着的石块
  for (const sx of [-1, 1]) { const p = box(g, 0.03, 0.6, 0.03, M.wood, 0.45 + sx * 0.18, 0.02, -0.05); p.rotation.z = -sx * 0.22; }
  box(g, 0.44, 0.03, 0.03, M.wood, 0.45, 0.6, -0.05);
  box(g, 0.006, 0.24, 0.006, M.straw, 0.45, 0.36, -0.05);
  box(g, 0.16, 0.1, 0.12, M.stone, 0.45, 0.26, -0.05);
  // 拖石头的木橇
  box(g, 0.32, 0.03, 0.16, M.wood, -0.35, 0.02, 0.15);
  box(g, 0.2, 0.1, 0.12, M.stone, -0.35, 0.05, 0.15);
  // 工棚
  for (const [x, z] of [[0.35, 0.45], [0.82, 0.45], [0.35, 0.82], [0.82, 0.82]]) box(g, 0.025, 0.26, 0.025, M.wood, x, 0, z);
  roof(g, 0.52, 0.42, 0.12, M.thatch, null, 0.585, 0.26, 0.635, { over: 0.06, thick: 0.04, lift: 0, p: 1.1, ridge: false });
  for (let k = 0; k < 3; k++) { const t = box(g, 0.01, 0.2, 0.01, M.wood, 0.45 + k * 0.09, 0.02, 0.78); t.rotation.z = 0.2; }
  // 碎石
  for (let k = 0; k < 7; k++) add(g, rockGeo(0.03 + (k % 3) * 0.01, 60 + k), M.stone, -0.75 + k * 0.17, 0.02, -0.05 + (k % 2) * 0.1);
  lay(g, 'stone', 'stone', 6, -0.7, 0.02, 0.5, 2, 0.16, 0.13, 4, 0.075);
  spot(g, -0.4, -0.12, Math.PI, 'dig'); spot(g, 0.1, -0.1, Math.PI, 'dig'); spot(g, 0.45, 0.2, Math.PI, 'work'); spot(g, -0.3, 0.35, 0.6, 'carry');
  return finish(g);
}

// ---------- 路障：两个木架子撑一根横杠，挂面小旗 ----------
export function makeRoadblock() {
  const g = new THREE.Group();
  for (const x of [-0.28, 0.28]) for (const s2 of [-1, 1]) { const l = box(g, 0.025, 0.24, 0.025, M.wood, x, 0, 0); l.rotation.x = s2 * 0.35; }
  box(g, 0.7, 0.04, 0.04, M.clothRed, 0, 0.2, 0);
  for (const x of [-0.18, 0.02, 0.22]) box(g, 0.09, 0.041, 0.042, M.plaster, x, 0.2, 0);
  box(g, 0.012, 0.3, 0.012, M.wood, 0.3, 0.2, 0);
  box(g, 0.12, 0.08, 0.004, M.clothOchre, 0.36, 0.42, 0);
  return finish(g);
}

// ---------- 石桥（一格，沿东西向；南北向的转 90°） ----------
export function makeBridge() {
  const g = new THREE.Group();
  box(g, 0.24, 0.98, 0.5, M.plinth, 0, -0.92, 0);
  box(g, 1.02, 0.06, 0.62, M.stone, 0, 0.04, 0);
  for (let k = 0; k < 5; k++) box(g, 0.004, 0.003, 0.6, M.plinth, -0.4 + k * 0.2, 0.1, 0);
  for (const z of [-0.29, 0.29]) {
    box(g, 1.02, 0.05, 0.04, M.stone, 0, 0.1, z);
    for (const x of [-0.45, 0, 0.45]) box(g, 0.06, 0.1, 0.06, M.stone, x, 0.1, z);
  }
  return finish(g);
}

// ---------- 铁矿脉：散在地上的红褐色矿石（两种摆法） ----------
export function makeOreRocks(v) {
  const g = new THREE.Group();
  const pts = v ? [[-0.2, 0.15, 0.09], [0.18, -0.1, 0.07], [0.05, 0.25, 0.05], [-0.15, -0.22, 0.06]] : [[0.1, 0.1, 0.1], [-0.22, -0.05, 0.06], [0.2, -0.22, 0.05], [-0.05, 0.28, 0.045], [0.3, 0.2, 0.04]];
  pts.forEach(([x, z, r], k) => { const m = add(g, rockGeo(r, 80 + k * 7 + v * 31, 9, 6), k % 2 ? M.ore : M.terracotta, x, -0.01, z); m.scale.set(1.2, 0.6, 1); });
  return finish(g);
}

// ---------- 铁矿：山脚矿洞、木支架、矿车轨道、辘轳井架、矿石堆 ----------
function makeMine() {
  const g = new THREE.Group();
  box(g, 1.8, 0.02, 1.8, M.dirt, 0, 0, 0);
  // 背后的石坡，坡脚开矿洞
  for (const [x, z, r, s] of [[-0.35, -0.6, 0.42, 3], [0.25, -0.65, 0.36, 5], [-0.75, -0.25, 0.26, 7], [0.65, -0.35, 0.24, 11]]) {
    const rk = add(g, rockGeo(r, s), M.plinth, x, 0.0, z); rk.scale.set(1.2, 0.75, 0.9);
  }
  box(g, 0.24, 0.24, 0.1, M.soot, -0.3, 0.02, -0.22);
  for (const x of [-0.43, -0.17]) box(g, 0.035, 0.28, 0.035, M.wood, x, 0.02, -0.17);
  box(g, 0.34, 0.04, 0.05, M.wood, -0.3, 0.29, -0.17);
  // 轨道 + 矿车
  for (const x of [-0.35, -0.25]) box(g, 0.012, 0.012, 0.85, M.bronze, x, 0.02, 0.25);
  for (let k = 0; k < 7; k++) box(g, 0.16, 0.012, 0.025, M.wood, -0.3, 0.015, -0.12 + k * 0.12);
  box(g, 0.14, 0.08, 0.18, M.wood, -0.3, 0.05, 0.2);
  for (const [dx, dz] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) add(g, rockGeo(0.035, 13 + dx * 50 + dz * 70), M.ore, -0.3 + dx, 0.12, 0.2 + dz);
  // 竖井 + 辘轳架
  box(g, 0.26, 0.04, 0.26, M.wood, 0.45, 0.02, 0.05);
  box(g, 0.18, 0.005, 0.18, M.soot, 0.45, 0.061, 0.05);
  for (const sx of [-1, 1]) { const p = box(g, 0.03, 0.42, 0.03, M.wood, 0.45 + sx * 0.14, 0.02, 0.05); p.rotation.z = -sx * 0.18; }
  const ax = cyl(g, 0.03, 0.03, 0.26, 12, M.wood, 0.32, 0.36, 0.05); ax.rotation.z = Math.PI / 2; ax.position.x = 0.45 + 0.13;
  box(g, 0.012, 0.25, 0.012, M.straw, 0.45, 0.1, 0.05);
  // 工棚：工具与灯
  for (const [x, z] of [[0.3, 0.45], [0.8, 0.45], [0.3, 0.8], [0.8, 0.8]]) box(g, 0.025, 0.26, 0.025, M.wood, x, 0, z);
  roof(g, 0.56, 0.42, 0.12, M.thatch, null, 0.55, 0.26, 0.625, { over: 0.06, thick: 0.04, lift: 0, p: 1.1, ridge: false });
  for (let k = 0; k < 3; k++) { const t = box(g, 0.01, 0.22, 0.01, M.wood, 0.4 + k * 0.08, 0.02, 0.78); t.rotation.z = 0.25; box(g, 0.05, 0.012, 0.012, M.soot, 0.43 + k * 0.08, 0.22, 0.78); }
  cyl(g, 0.025, 0.025, 0.04, 12, M.lantern, 0.32, 0.18, 0.47);
  lay(g, 'ore', 'ore', 6, -0.75, 0.02, 0.35, 3, 0.13, 0.14);
  spot(g, -0.3, -0.05, Math.PI, 'dig'); spot(g, 0.45, 0.28, Math.PI, 'work'); spot(g, -0.55, 0.62, 0.5, 'carry'); spot(g, 0.05, 0.45, -0.8, 'dig'); spot(g, 0.6, 0.65, 2.8, 'work');
  return finish(g);
}

// ---------- 冶铁坊：竖炉、风箱、铁砧、淬火槽、炭堆 ----------
function makeSmithy() {
  const g = new THREE.Group();
  box(g, 1.8, 0.03, 1.8, M.dirt, 0, 0, 0);
  // 作坊（砖墙瓦顶，前廊敞开）
  box(g, 0.9, 0.05, 0.56, M.plinth, -0.35, 0.03, -0.5);
  box(g, 0.84, 0.3, 0.46, M.stone, -0.35, 0.08, -0.53);
  for (let k = 0; k <= 3; k++) box(g, 0.035, 0.3, 0.035, M.timber, -0.77 + k * 0.28, 0.08, -0.28);
  box(g, 0.2, 0.22, 0.012, M.door, -0.35, 0.08, -0.297);
  brackets(g, 0.84, 0.39, -0.28, 5);
  roof(g, 0.84, 0.46, 0.22, M.tile, M.stone, -0.35, 0.42, -0.53, { over: 0.1, lift: 0.02, corner: 0.05, flare: 0.03, sheng: 0.02, barge: true, ornScale: 0.6 });
  // 竖炉：夯土炉身 + 炉口火光 + 烟
  cyl(g, 0.17, 0.22, 0.5, 20, M.terracotta, 0.45, 0.03, -0.45);
  cyl(g, 0.15, 0.17, 0.06, 20, M.soot, 0.45, 0.53, -0.45);
  box(g, 0.12, 0.1, 0.03, M.lantern, 0.45, 0.06, -0.24);
  const smoke = [0, 1, 2].map(k => g.add(foliageSprite(5, 0.13, 0.45, 0.62, -0.45, false, k / 3)) && g.children[g.children.length - 1]);
  g.userData.activeOnly = smoke;
  // 风箱（木箱 + 拉杆）
  box(g, 0.2, 0.12, 0.12, M.wood, 0.75, 0.03, -0.25);
  box(g, 0.012, 0.012, 0.16, M.wood, 0.75, 0.1, -0.14);
  // 铁砧、淬火槽
  cyl(g, 0.06, 0.07, 0.12, 12, M.wood, 0.2, 0.03, 0.1);
  box(g, 0.12, 0.05, 0.06, M.iron, 0.2, 0.15, 0.1);
  box(g, 0.26, 0.08, 0.12, M.wood, 0.55, 0.03, 0.12);
  box(g, 0.22, 0.005, 0.08, M.pond, 0.55, 0.112, 0.12);
  // 木炭堆
  const coal = add(g, rockGeo(0.16, 21), M.soot, -0.7, 0.03, 0.15); coal.scale.set(1.2, 0.55, 1);
  lay(g, 'ore', 'ore', 4, -0.75, 0.03, 0.5, 2, 0.13, 0.14);
  lay(g, 'wood', 'wood', 4, -0.35, 0.03, 0.62, 2, 0.2, 0, 2, 0.1);
  box(g, 0.4, 0.04, 0.22, M.wood, 0.5, 0.03, 0.6);
  lay(g, 'iron', 'iron', 6, 0.38, 0.07, 0.55, 3, 0.12, 0.1);
  spot(g, 0.45, -0.12, Math.PI, 'stoke'); spot(g, 0.2, 0.25, Math.PI, 'work'); spot(g, 0.75, -0.05, Math.PI, 'work'); spot(g, -0.5, 0.35, 0.6, 'carry'); spot(g, -0.35, -0.15, 0.2, 'work');
  return finish(g);
}

// ---------- 酒坊：蒸粮灶、大酒缸、酒旗、晾糟台 ----------
function makeBrewery() {
  const g = new THREE.Group();
  box(g, 1.8, 0.03, 1.8, M.paving, 0, 0, 0);
  box(g, 1.0, 0.05, 0.6, M.plinth, -0.2, 0.03, -0.45);
  box(g, 0.94, 0.3, 0.5, M.plaster, -0.2, 0.08, -0.5);
  for (let k = 0; k <= 4; k++) box(g, 0.035, 0.3, 0.035, M.timber, -0.67 + k * 0.235, 0.08, -0.24);
  for (const x of [-0.5, 0.1]) box(g, 0.16, 0.2, 0.012, M.window, x, 0.11, -0.245);
  box(g, 0.18, 0.24, 0.012, M.door, -0.2, 0.08, -0.245);
  brackets(g, 0.94, 0.39, -0.25, 6);
  roof(g, 0.94, 0.5, 0.24, M.tile, M.plaster, -0.2, 0.42, -0.5, { over: 0.12, lift: 0.025, corner: 0.07, flare: 0.04, sheng: 0.03, barge: true });
  // 蒸粮灶 + 木甑 + 烟
  box(g, 0.34, 0.16, 0.3, M.stone, 0.62, 0.03, -0.45);
  cyl(g, 0.12, 0.13, 0.18, 18, M.wood, 0.62, 0.19, -0.45);
  cyl(g, 0.125, 0.125, 0.02, 18, M.straw, 0.62, 0.37, -0.45);
  box(g, 0.1, 0.07, 0.02, M.lantern, 0.62, 0.05, -0.3);
  const smoke = [0, 1].map(k => g.add(foliageSprite(5, 0.1, 0.62, 0.45, -0.45, false, k / 2)) && g.children[g.children.length - 1]);
  g.userData.activeOnly = smoke;
  // 大酒缸：红布封口
  for (const [x, z] of [[-0.72, 0.05], [-0.5, 0.05], [-0.28, 0.05], [-0.72, 0.3], [-0.5, 0.3]]) {
    add(g, latheGeo('jar', JAR), M.terracotta, x, 0.03, z).scale.setScalar(2.2);
    cyl(g, 0.045, 0.045, 0.01, 12, M.clothRed, x, 0.03 + 0.122 * 2.2, z);
  }
  // 晾糟台：竹匾里摊着酒糟
  box(g, 0.5, 0.025, 0.3, M.bamboo, 0.45, 0.12, 0.1);
  for (const [x, z] of [[0.24, -0.02], [0.66, -0.02], [0.24, 0.22], [0.66, 0.22]]) box(g, 0.02, 0.12, 0.02, M.wood, x, 0, z);
  for (const x of [0.33, 0.57]) { const t = cyl(g, 0.1, 0.1, 0.012, 16, M.straw, x, 0.145, 0.1); t.scale.set(1, 1, 1.2); cyl(g, 0.08, 0.08, 0.01, 16, M.clothOchre, x, 0.156, 0.1); }
  // 酒旗
  box(g, 0.025, 0.95, 0.025, M.wood, 0.8, 0, 0.75);
  box(g, 0.16, 0.012, 0.012, M.wood, 0.72, 0.92, 0.75);
  box(g, 0.13, 0.36, 0.006, M.clothBlue, 0.7, 0.55, 0.75);
  box(g, 0.08, 0.08, 0.008, M.plaster, 0.7, 0.75, 0.754);
  lay(g, 'grain', 'grain', 4, -0.7, 0.03, 0.62, 4, 0.11, 0);
  box(g, 0.36, 0.04, 0.2, M.wood, 0.2, 0.03, 0.62);
  lay(g, 'wine', 'wine', 6, 0.08, 0.07, 0.58, 3, 0.12, 0.09);
  spot(g, 0.62, -0.2, Math.PI, 'stoke'); spot(g, 0.45, 0.32, Math.PI, 'work'); spot(g, -0.5, 0.48, 0.3, 'work'); spot(g, -0.1, 0.7, -0.6, 'carry');
  return finish(g);
}

// ---------- 药圃：一畦畦草药、晒药架、药农小屋 ----------
function makeHerbs() {
  const g = new THREE.Group();
  box(g, 1.8, 0.015, 1.8, M.dirt, 0, 0, 0);
  const HERB_MATS = [M.leaf, M.herb, M.leafDark, M.herb];
  for (let r = 0; r < 4; r++) {
    const z = -0.7 + r * 0.3;
    box(g, 1.1, 0.04, 0.2, M.earth, -0.3, 0.0, z);
    for (let k = 0; k < 8; k++) {
      const x = -0.78 + k * 0.137;
      const b = add(g, sphGeo(0.055), HERB_MATS[r], x, 0.07, z); b.scale.set(1, 0.7 + (k % 3) * 0.15, 0.9);
      if (r === 1 && k % 2 === 0) add(g, sphGeo(0.018), M.herbFlower, x + 0.02, 0.12, z);
      if (r === 3 && k % 3 === 1) add(g, sphGeo(0.016), M.clothOchre, x - 0.02, 0.11, z + 0.02);
    }
  }
  // 药农小屋
  box(g, 0.44, 0.26, 0.36, M.earth, 0.6, 0.015, -0.55);
  roof(g, 0.44, 0.36, 0.16, M.thatch, M.earth, 0.6, 0.28, -0.55, { over: 0.06, thick: 0.05, lift: 0, p: 1.1, ridge: false });
  box(g, 0.1, 0.18, 0.012, M.door, 0.6, 0.015, -0.365);
  // 晒药架：三层竹匾
  for (const [x, z] of [[0.35, -0.05], [0.85, -0.05], [0.35, 0.25], [0.85, 0.25]]) box(g, 0.02, 0.36, 0.02, M.bamboo, x, 0, z);
  for (const y of [0.12, 0.22, 0.32]) for (const x of [0.48, 0.72]) {
    const t = cyl(g, 0.1, 0.1, 0.012, 16, M.straw, x, y, 0.1); t.scale.set(1, 1, 1.1);
    cyl(g, 0.08, 0.08, 0.01, 16, y > 0.2 ? M.herb : M.clothOchre, x, y + 0.012, 0.1);
  }
  // 石磨碾药
  cyl(g, 0.08, 0.08, 0.05, 16, M.stone, -0.55, 0.015, 0.6);
  cyl(g, 0.07, 0.07, 0.04, 16, M.stone, -0.55, 0.065, 0.6);
  lay(g, 'herb', 'herb', 4, 0.3, 0.015, 0.65, 4, 0.12, 0);
  spot(g, -0.5, -0.55, 0.3, 'hoe'); spot(g, 0.0, -0.25, -0.5, 'pick'); spot(g, -0.3, 0.2, 2.5, 'pick'); spot(g, 0.6, 0.4, Math.PI, 'work');
  return finish(g);
}

// ---------- 药铺：临街铺面、悬壶招牌、药柜、柜台 ----------
function makeApothecary() {
  const g = new THREE.Group();
  box(g, 0.9, 0.02, 0.9, M.paving, 0, 0, 0);
  box(g, 0.68, 0.04, 0.48, M.plinth, 0, 0.02, -0.14);
  box(g, 0.64, 0.32, 0.4, M.plaster, 0, 0.06, -0.17);
  for (const x of [-0.32, 0.32]) box(g, 0.04, 0.32, 0.04, M.timber, x, 0.06, 0.04);
  // 敞开的铺面：药柜（一格格小抽屉）+ 柜台
  box(g, 0.44, 0.24, 0.012, M.door, 0, 0.08, 0.025);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) box(g, 0.055, 0.05, 0.004, M.wood, -0.17 + c * 0.068, 0.11 + r * 0.065, 0.032);
  box(g, 0.48, 0.1, 0.08, M.timber, 0, 0.06, 0.1);
  for (let k = 0; k < 3; k++) add(g, latheGeo('jar', JAR), k === 1 ? M.celadon : M.terracotta, -0.14 + k * 0.14, 0.16, 0.1).scale.setScalar(0.7);
  brackets(g, 0.64, 0.38, 0.03, 4);
  roof(g, 0.64, 0.4, 0.2, M.tile, M.plaster, 0, 0.38, -0.17, { over: 0.09, lift: 0.025, corner: 0.06, flare: 0.04, sheng: 0.02, ornScale: 0.6 });
  // 悬壶：挑出的木杆上挂葫芦
  const arm = box(g, 0.012, 0.012, 0.2, M.wood, -0.3, 0.42, 0.14);
  void arm;
  box(g, 0.004, 0.06, 0.004, M.straw, -0.3, 0.36, 0.22);
  const gourdA = add(g, sphGeo(0.035), M.straw, -0.3, 0.32, 0.22); gourdA.scale.set(1, 1.1, 1);
  add(g, sphGeo(0.024), M.straw, -0.3, 0.37, 0.22);
  // 竖招牌
  box(g, 0.08, 0.3, 0.012, M.lacquerBlack, 0.36, 0.06, 0.08);
  box(g, 0.05, 0.22, 0.004, M.ridgeGold, 0.36, 0.1, 0.087);
  lanternPair(g, -0.2, 0.2, 0.34, 0.09);
  lay(g, 'herb', 'herb', 3, -0.3, 0.02, 0.33, 3, 0.12, 0);
  spot(g, 0.0, 0.0, Math.PI, 'serve'); spot(g, 0.25, 0.3, -0.6, 'work');
  return finish(g);
}

// ---------- 大工程：脚手架、鼓楼、文庙（三期：0 地基 1 起架 2 落成） ----------
function scaffold(g, w, d, h, x, z) {
  const nx = Math.max(2, Math.round(w / 0.3)), nz = Math.max(2, Math.round(d / 0.3));
  const pts = [];
  for (let k = 0; k <= nx; k++) pts.push([x - w / 2 + k * w / nx, z - d / 2], [x - w / 2 + k * w / nx, z + d / 2]);
  for (let k = 1; k < nz; k++) pts.push([x - w / 2, z - d / 2 + k * d / nz], [x + w / 2, z - d / 2 + k * d / nz]);
  for (const [px, pz] of pts) box(g, 0.016, h, 0.016, M.bamboo, px, 0, pz);
  for (let y = 0.2; y < h; y += 0.22) {
    for (const zz of [z - d / 2, z + d / 2]) box(g, w, 0.012, 0.012, M.bamboo, x, y, zz);
    for (const xx of [x - w / 2, x + w / 2]) box(g, 0.012, 0.012, d, M.bamboo, xx, y, z);
    box(g, w, 0.008, 0.08, M.wood, x, y + 0.012, z + d / 2 + 0.04);
  }
}
function siteMaterials(g, x, z) {
  for (let k = 0; k < 6; k++) box(g, 0.13, 0.07, 0.09, k % 2 ? M.stone : M.plinth, x + (k % 3) * 0.14, 0.02 + Math.floor(k / 3) * 0.07, z);
  for (let k = 0; k < 4; k++) { const l = cyl(g, 0.025, 0.025, 0.5, 10, M.wood, x + 0.55, 0.045 + (k % 2) * 0.045, z - 0.05 + Math.floor(k / 2) * 0.06); l.rotation.z = Math.PI / 2; }
  const tr = box(g, 0.012, 0.6, 0.012, M.wood, x - 0.3, 0.02, z); tr.rotation.z = 0.3;
}

// 鼓楼：砖砌高台（中开券洞）+ 重檐楼阁，楼上一面大鼓
function makeDrumTower(stage) {
  const g = new THREE.Group();
  box(g, 2.7, 0.03, 2.7, stage < 2 ? M.dirt : M.paving, 0, 0, 0);
  const W = 1.8, D = 1.6, H = 0.55;
  if (stage === 0) {
    box(g, W, 0.16, D, M.plinth, 0, 0.03, -0.1);
    box(g, W * 0.8, 0.08, D * 0.7, M.stone, -0.1, 0.19, -0.15);
    siteMaterials(g, -1.1, 1.0);
    scaffold(g, W + 0.1, D + 0.1, 0.5, 0, -0.1);
    spot(g, -0.6, 0.85, Math.PI, 'carry'); spot(g, 0.4, 0.85, Math.PI, 'dig'); spot(g, 1.05, 0.0, -Math.PI / 2, 'work'); spot(g, -1.05, -0.3, Math.PI / 2, 'work');
    return finish(g);
  }
  // 高台：砖墙 + 券洞 + 垛口
  box(g, W, H, D, M.stone, 0, 0.03, -0.1);
  box(g, W + 0.06, 0.05, D + 0.06, M.plinth, 0, 0.03, -0.1);
  box(g, 0.34, 0.34, 0.02, M.soot, 0, 0.03, -0.1 + D / 2 + 0.002);
  const arch = add(g, cached('archTop', () => { const c = new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20, 1, false, 0, Math.PI); c.rotateX(Math.PI / 2); c.rotateZ(Math.PI / 2); return c; }), M.soot, 0, 0.37, -0.1 + D / 2 + 0.003);
  void arch;
  for (let k = 0; k < 9; k++) for (const zz of [-0.1 - D / 2, -0.1 + D / 2]) box(g, 0.1, 0.06, 0.04, M.stone, -W / 2 + 0.1 + k * (W - 0.2) / 8, H + 0.03, zz);
  for (let k = 0; k < 8; k++) for (const xx of [-W / 2, W / 2]) box(g, 0.04, 0.06, 0.1, M.stone, xx, H + 0.03, -0.1 - D / 2 + 0.1 + k * (D - 0.2) / 7);
  // 登台的坡道
  const ramp = box(g, 0.32, 0.04, 0.9, M.paving, W / 2 + 0.2, 0.25, 0.25); ramp.rotation.x = -0.55;
  const top = H + 0.03, z = -0.15;
  if (stage === 1) {
    for (let k = 0; k <= 4; k++) for (const zz of [z - 0.4, z + 0.4]) cyl(g, 0.03, 0.035, 0.45, 10, M.wood, -0.6 + k * 0.3, top, zz);
    box(g, 1.3, 0.04, 0.04, M.wood, 0, top + 0.45, z - 0.4); box(g, 1.3, 0.04, 0.04, M.wood, 0, top + 0.45, z + 0.4);
    scaffold(g, 1.5, 1.1, 0.75, 0, z);
    siteMaterials(g, -1.15, 1.05);
    spot(g, -0.5, 0.9, Math.PI, 'carry'); spot(g, 0.5, 0.95, Math.PI, 'work'); spot(g, 1.15, -0.5, -Math.PI / 2, 'dig');
    return finish(g);
  }
  // 楼阁：下层回廊 + 腰檐，上层楼 + 歇山顶
  box(g, 1.24, 0.04, 0.94, M.plinth, 0, top, z);
  box(g, 1.0, 0.36, 0.7, M.timber, 0, top + 0.04, z);
  for (let k = 0; k <= 5; k++) for (const zz of [z - 0.45, z + 0.45]) cyl(g, 0.026, 0.03, 0.36, 10, M.timber, -0.58 + k * 0.232, top + 0.04, zz);
  for (const x of [-0.3, -0.1, 0.1, 0.3]) box(g, 0.16, 0.26, 0.012, M.window, x, top + 0.08, z + 0.356);
  brackets(g, 1.16, top + 0.42, z + 0.45, 9);
  roof(g, 1.26, 0.98, 0.32, M.tile, null, 0, top + 0.46, z, { type: 'skirt', tMax: 0.5, over: 0.14, lift: 0.03, corner: 0.1, flare: 0.07, tipLen: 0.04 });
  box(g, 0.86, 0.3, 0.56, M.timber, 0, top + 0.56, z);
  for (const x of [-0.2, 0, 0.2]) box(g, 0.14, 0.2, 0.012, M.window, x, top + 0.6, z + 0.286);
  brackets(g, 0.84, top + 0.86, z + 0.28, 7);
  roof(g, 0.9, 0.62, 0.3, M.tile, null, 0, top + 0.9, z, { type: 'hip', over: 0.14, lift: 0.03, corner: 0.12, flare: 0.08, tipLen: 0.05, beasts: 2 });
  // 大鼓（廊下架着）
  const drum = cyl(g, 0.15, 0.15, 0.16, 24, M.clothRed, 0.48, top + 0.2, z + 0.52); drum.rotation.x = Math.PI / 2; drum.position.z = z + 0.52 - 0.08;
  for (const s of [-1, 1]) cyl(g, 0.152, 0.152, 0.006, 24, M.plaster, 0.48, top + 0.2, z + 0.52 + s * 0.08 - 0.003).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) box(g, 0.02, 0.22, 0.02, M.wood, 0.48 + s * 0.15, top + 0.04, z + 0.44);
  lanternPair(g, -0.5, 0.5, top + 0.3, z + 0.48);
  // 四角古树
  for (const [x, zz] of [[-1.15, 1.05], [1.15, 1.05]]) {
    cyl(g, 0.025, 0.035, 0.36, 12, M.wood, x, 0.03, zz);
    for (let k = 0; k < 4; k++) g.add(foliageSprite(1, 0.24 - k * 0.04, x + (k % 2 ? 0.03 : -0.03), 0.26 + k * 0.1, zz, true));
  }
  spot(g, 0.48, 0.55, Math.PI, 'work'); spot(g, -0.6, 0.95, 0.3, 'serve');
  return finish(g);
}

// 文庙：红墙围合，棂星门、泮池石桥、两庑、琉璃瓦的大成殿
function makeWenmiao(stage) {
  const g = new THREE.Group();
  const S = 3.6, hw = 1.7;
  box(g, S, 0.03, S, stage < 2 ? M.dirt : M.paving, 0, 0, 0);
  // 院墙：前期只有墙基
  const wallH = stage === 0 ? 0.08 : stage === 1 ? 0.2 : 0.32;
  for (const [w, d, x, z] of [[S - 0.1, 0.08, 0, -hw], [0.08, S - 0.1, -hw, 0], [0.08, S - 0.1, hw, 0], [1.2, 0.08, -1.05, hw], [1.2, 0.08, 1.05, hw]]) {
    box(g, w, wallH, d, stage === 0 ? M.plinth : M.timber, x, 0.03, z);
    if (stage === 2) box(g, w + 0.06, 0.04, d + 0.06, M.tile, x, 0.03 + wallH, z);
  }
  // 大成殿台基
  const tz = -0.75;
  box(g, 1.9, stage === 0 ? 0.08 : 0.18, 1.2, M.stone, 0, 0.03, tz);
  if (stage === 0) {
    siteMaterials(g, -1.2, 0.9); siteMaterials(g, 0.4, 0.95);
    scaffold(g, 2.0, 1.3, 0.45, 0, tz);
    spot(g, -0.8, 0.5, Math.PI, 'carry'); spot(g, 0.3, 0.4, Math.PI, 'dig'); spot(g, 1.1, -0.2, -Math.PI / 2, 'work'); spot(g, -1.2, -0.3, Math.PI / 2, 'dig');
    return finish(g);
  }
  const top = 0.21;
  balustrade(g, 1.84, 1.14, top, 0, tz, 0.5);
  box(g, 0.5, 0.06, 0.4, M.stone, 0, 0.03, tz + 0.75);
  if (stage === 1) {
    for (let k = 0; k <= 6; k++) for (const zz of [tz - 0.4, tz + 0.4]) cyl(g, 0.03, 0.036, 0.5, 10, M.wood, -0.75 + k * 0.25, top, zz);
    box(g, 1.6, 0.045, 0.045, M.wood, 0, top + 0.5, tz - 0.4); box(g, 1.6, 0.045, 0.045, M.wood, 0, top + 0.5, tz + 0.4);
    scaffold(g, 1.8, 1.0, 0.8, 0, tz);
    for (const sx of [-1, 1]) { box(g, 0.4, 0.06, 1.0, M.stone, sx * 1.25, 0.03, 0.2); scaffold(g, 0.4, 1.0, 0.35, sx * 1.25, 0.2); }
    siteMaterials(g, -0.6, 1.2);
    spot(g, -0.5, 0.25, Math.PI, 'carry'); spot(g, 0.5, 0.3, Math.PI, 'work'); spot(g, 1.0, 1.1, Math.PI, 'dig');
    return finish(g);
  }
  // 大成殿：重檐歇山、黄琉璃
  box(g, 1.5, 0.46, 0.8, M.timber, 0, top, tz - 0.02);
  for (let k = 0; k <= 7; k++) cyl(g, 0.03, 0.035, 0.46, 10, M.timber, -0.7 + k * 0.2, top, tz + 0.44);
  for (let k = 0; k < 5; k++) box(g, 0.2, 0.34, 0.012, M.window, -0.5 + k * 0.25, top + 0.04, tz + 0.385);
  brackets(g, 1.48, top + 0.52, tz + 0.44, 11);
  roof(g, 1.66, 1.02, 0.42, M.glazeY, null, 0, top + 0.56, tz, { type: 'skirt', tMax: 0.55, over: 0.18, lift: 0.03, corner: 0.14, flare: 0.09, tipLen: 0.06, ridgeMat: M.ridgeGold, beasts: 2 });
  box(g, 1.1, 0.2, 0.6, M.timber, 0, top + 0.64, tz - 0.02);
  brackets(g, 1.08, top + 0.84, tz + 0.28, 9);
  roof(g, 1.16, 0.7, 0.38, M.glazeY, null, 0, top + 0.88, tz - 0.02, { type: 'hip', over: 0.17, lift: 0.03, corner: 0.15, flare: 0.09, tipLen: 0.07, ridgeMat: M.ridgeGold, beasts: 3, ornScale: 1.4 });
  box(g, 0.3, 0.12, 0.012, M.glazeG, 0, top + 0.66, tz + 0.29);
  // 两庑
  for (const sx of [-1, 1]) {
    box(g, 0.42, 0.06, 1.0, M.plinth, sx * 1.25, 0.03, 0.2);
    box(g, 0.32, 0.26, 0.9, M.plaster, sx * 1.27, 0.09, 0.2);
    for (let k = 0; k <= 4; k++) cyl(g, 0.02, 0.024, 0.26, 8, M.timber, sx * 1.07, 0.09, -0.24 + k * 0.22);
    roof(g, 0.9, 0.44, 0.18, M.tile, null, sx * 1.25, 0.35, 0.2, { over: 0.08, lift: 0.02, corner: 0.06, flare: 0.04, sheng: 0.02, ry: Math.PI / 2, ornScale: 0.7 });
  }
  // 泮池 + 石拱桥
  const pond = add(g, cached('panchi', () => { const c = new THREE.CylinderGeometry(0.5, 0.5, 0.012, 32, 1, false, 0, Math.PI); c.translate(0, 0.006, 0); return c; }), M.pond, 0, 0.03, 0.75);
  pond.rotation.y = Math.PI / 2;
  const br = box(g, 0.24, 0.05, 0.6, M.stone, 0, 0.06, 0.95); br.scale.y = 1;
  // 棂星门：六根石柱 + 横枋
  for (const x of [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5]) box(g, 0.06, 0.55, 0.06, M.stone, x, 0.03, hw);
  for (const x of [-0.4, 0, 0.4]) { box(g, 0.24, 0.05, 0.05, M.stone, x, 0.45, hw); box(g, 0.18, 0.08, 0.02, M.clothRed, x, 0.35, hw + 0.03); }
  // 古柏
  for (const [x, zz] of [[-0.95, 0.9], [0.95, 0.9], [-1.3, -1.25], [1.3, -1.25]]) {
    cyl(g, 0.025, 0.035, 0.4, 12, M.wood, x, 0.03, zz);
    for (let k = 0; k < 4; k++) g.add(foliageSprite(1, 0.24 - k * 0.04, x + (k % 2 ? 0.03 : -0.03), 0.28 + k * 0.1, zz, true));
  }
  lanternPair(g, -0.35, 0.35, top + 0.35, tz + 0.5);
  spot(g, 0.0, 0.25, Math.PI, 'bow'); spot(g, -0.4, 0.3, Math.PI, 'bow'); spot(g, 0.6, 1.3, Math.PI, 'serve');
  return finish(g);
}

// ---------- 码头：石砌驳岸、伸向河面的栈桥、吊杆、货棚 ----------
function makeDock() {
  const g = new THREE.Group();
  box(g, 1.8, 0.03, 1.8, M.paving, 0, 0, 0);
  // 驳岸与栈桥（朝 +x 伸向河面，渲染时转向有水的一侧）
  box(g, 0.2, 0.18, 1.8, M.stone, 0.8, -0.12, 0);
  box(g, 0.8, 0.05, 0.5, M.wood, 1.2, 0.05, -0.3);
  for (let k = 0; k < 8; k++) box(g, 0.09, 0.006, 0.5, M.wood, 0.85 + k * 0.1, 0.1, -0.3);
  for (const [x, z] of [[0.9, -0.52], [1.55, -0.52], [0.9, -0.08], [1.55, -0.08]]) cyl(g, 0.025, 0.025, 0.4, 8, M.wood, x, -0.3, z);
  for (const z of [-0.6, 0.3, 0.7]) cyl(g, 0.03, 0.035, 0.1, 10, M.stone, 0.75, 0.03, z);
  // 吊杆
  box(g, 0.04, 0.7, 0.04, M.wood, 0.55, 0.03, 0.35);
  const arm = box(g, 0.6, 0.03, 0.03, M.wood, 0.75, 0.68, 0.35); arm.rotation.z = 0.25;
  box(g, 0.006, 0.3, 0.006, M.straw, 1.02, 0.4, 0.35);
  box(g, 0.12, 0.1, 0.1, M.wood, 1.02, 0.3, 0.35);
  // 货棚
  for (const [x, z] of [[-0.75, -0.75], [-0.05, -0.75], [-0.75, -0.1], [-0.05, -0.1]]) box(g, 0.03, 0.3, 0.03, M.wood, x, 0.03, z);
  roof(g, 0.8, 0.75, 0.16, M.tile, null, -0.4, 0.33, -0.425, { over: 0.07, lift: 0.02, corner: 0.05, flare: 0.03, sheng: 0.015, ornScale: 0.5 });
  for (let k = 0; k < 4; k++) { const c = box(g, 0.14, 0.12, 0.14, M.wood, -0.6 + (k % 2) * 0.2, 0.03 + Math.floor(k / 2) * 0.12, -0.5); c.rotation.y = k * 0.2; }
  for (let k = 0; k < 3; k++) cyl(g, 0.06, 0.05, 0.14, 12, M.terracotta, -0.2 + k * 0.13, 0.03, -0.3);
  // 码头上的货
  lay(g, 'pottery', 'pottery', 4, -0.6, 0.03, 0.45, 4, 0.13, 0);
  lay(g, 'silk', 'silk', 4, 0.0, 0.03, 0.5, 2, 0.15, 0.1, 2, 0.032);
  spot(g, 0.95, 0.3, -Math.PI / 2, 'carry'); spot(g, 0.3, -0.3, -0.5, 'carry'); spot(g, -0.4, 0.2, 0.5, 'work');
  return finish(g);
}

// ---------- 漕船：平底船身、船篷、桅杆与篾帆、船尾舵 ----------
export function makeBoat() {
  const g = new THREE.Group();
  const hull = add(g, cached('boatHull', () => { const c = new THREE.SphereGeometry(0.3, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); return c; }), M.wood, 0, 0.12, 0);
  hull.scale.set(0.6, 0.42, 2.4);
  box(g, 0.32, 0.02, 1.2, M.wood, 0, 0.11, 0);
  const awn = add(g, cached('boatAwn', () => new THREE.CylinderGeometry(0.15, 0.15, 0.46, 16, 1, true, 0, Math.PI)), M.thatch, 0, 0.12, -0.25);
  awn.rotation.x = Math.PI / 2; awn.rotation.y = Math.PI / 2; awn.rotation.z = 0;
  for (let k = 0; k < 3; k++) box(g, 0.12, 0.08, 0.1, M.wood, 0, 0.13, 0.15 + k * 0.12);
  cyl(g, 0.012, 0.016, 0.9, 8, M.wood, 0, 0.11, 0.05);
  const sail = box(g, 0.012, 0.5, 0.34, M.straw, 0.0, 0.42, 0.05);
  for (let k = 0; k < 5; k++) box(g, 0.016, 0.008, 0.36, M.wood, 0, 0.45 + k * 0.1, 0.05);
  void sail;
  const rud = box(g, 0.02, 0.16, 0.12, M.wood, 0, 0.04, -0.72); rud.rotation.x = 0.3;
  return finish(g);
}

// ---------- 装饰 ----------
function makePond() {
  const g = new THREE.Group();
  box(g, 0.94, 0.01, 0.94, M.dirt, 0, 0, 0);
  const a = cyl(g, 0.3, 0.3, 0.015, 28, M.pond, -0.05, 0.004, 0.02); a.scale.set(1.15, 1, 0.9);
  const b = cyl(g, 0.2, 0.2, 0.015, 24, M.pond, 0.2, 0.004, -0.2); b.scale.set(1, 1, 0.8);
  for (let k = 0; k < 14; k++) {
    const t = k / 14 * Math.PI * 2, r = 0.36 + Math.sin(k * 2.3) * 0.04;
    add(g, rockGeo(0.035 + (k % 3) * 0.008, k + 2), M.lionStone, -0.05 + Math.cos(t) * r * 1.1, 0.015, 0.02 + Math.sin(t) * r * 0.85);
  }
  for (let k = 0; k < 7; k++) {
    const x = -0.2 + (k % 4) * 0.12, z = -0.05 + Math.floor(k / 4) * 0.15 + (k % 2) * 0.04;
    cyl(g, 0.045, 0.045, 0.004, 14, M.leaf, x, 0.02, z);
    if (k % 3 === 0) { const f = add(g, sphGeo(0.025), M.lotus, x + 0.01, 0.045, z); f.scale.set(1, 1.2, 1); }
  }
  add(g, rockGeo(0.07, 11), M.lionStone, 0.3, 0.05, 0.28).scale.set(0.9, 1.5, 0.8);
  animal(g, 'duck', -0.2, 0.1, [-0.32, -0.12, 0.12, 0.2], 'swim');
  animal(g, 'duck', 0.0, -0.02, [-0.32, -0.12, 0.12, 0.2], 'swim', 2);
  return finish(g);
}
function makeBamboo() {
  const g = new THREE.Group();
  box(g, 0.8, 0.02, 0.8, M.dirt, 0, 0, 0);
  for (let k = 0; k < 14; k++) {
    const t = k * 2.4, r = 0.08 + (k % 5) * 0.06, x = Math.cos(t) * r, z = Math.sin(t) * r;
    const h = 0.55 + ((k * 37) % 10) * 0.04;
    cyl(g, 0.009, 0.011, h, 8, M.bamboo, x, 0, z);
    g.add(foliageSprite(3, 0.14 + (k % 3) * 0.03, x, h - 0.06, z));
    if (k % 2) g.add(foliageSprite(3, 0.1, x + 0.04, h * 0.7, z));
  }
  add(g, rockGeo(0.06, 4), M.lionStone, 0.28, 0.03, 0.26).scale.set(1.2, 0.8, 1);
  return finish(g);
}
function makeRockery() {
  const g = new THREE.Group();
  box(g, 0.86, 0.02, 0.86, M.paving, 0, 0, 0);
  const rocks = [[0, 0.14, 0, 0.13, 2.6], [-0.15, 0.08, 0.1, 0.09, 1.8], [0.16, 0.07, -0.08, 0.08, 2.1], [0.05, 0.36, 0.02, 0.07, 1.6], [-0.2, 0.04, -0.2, 0.06, 1.2]];
  rocks.forEach(([x, y, z, r, sy], k) => { const m = add(g, rockGeo(r, 20 + k), M.lionStone, x, y, z); m.scale.set(0.8, sy, 0.75); m.rotation.y = k; });
  cyl(g, 0.008, 0.012, 0.12, 8, M.wood, 0.06, 0.48, 0.03);
  g.add(foliageSprite(1, 0.1, 0.07, 0.6, 0.03));
  const pond = cyl(g, 0.12, 0.12, 0.01, 18, M.pond, 0.24, 0.02, 0.24); pond.scale.set(1.2, 1, 0.8);
  return finish(g);
}
function makeLions() {
  const g = new THREE.Group();
  box(g, 0.86, 0.02, 0.86, M.paving, 0, 0, 0);
  for (let k = 0; k < 4; k++) box(g, 0.2, 0.014, 0.12, M.stone, 0, 0.02, -0.35 + k * 0.22);
  for (const x of [-0.24, 0.24]) {
    box(g, 0.16, 0.08, 0.2, M.stone, x, 0.02, 0.05);
    stoneLion(g, x, 0.1, 0.05);
  }
  return finish(g);
}
function makeArchway() {
  const g = new THREE.Group();
  box(g, 0.94, 0.02, 0.6, M.paving, 0, 0, 0);
  const X = [-0.4, -0.14, 0.14, 0.4];
  for (const x of X) {
    box(g, 0.08, 0.06, 0.16, M.stone, x, 0.02, 0);
    box(g, 0.05, x === -0.14 || x === 0.14 ? 0.62 : 0.48, 0.05, M.stone, x, 0.08, 0);
  }
  box(g, 0.32, 0.04, 0.06, M.stone, 0, 0.6, 0);
  box(g, 0.24, 0.1, 0.02, M.painted, 0, 0.62, 0.03);
  box(g, 0.14, 0.05, 0.022, M.lacquerRed, 0, 0.645, 0.034);
  for (const sx of [-1, 1]) {
    box(g, 0.28, 0.035, 0.05, M.stone, sx * 0.27, 0.48, 0);
    roof(g, 0.3, 0.12, 0.07, M.tile, null, sx * 0.27, 0.53, 0, { over: 0.05, thick: 0.02, lift: 0.015, corner: 0.035, flare: 0.025, ornScale: 0.45 });
  }
  roof(g, 0.36, 0.14, 0.09, M.tile, null, 0, 0.7, 0, { over: 0.06, thick: 0.022, lift: 0.02, corner: 0.05, flare: 0.035, ornScale: 0.55 });
  return finish(g);
}
function makePagoda() {
  const g = new THREE.Group();
  box(g, 1.86, 0.02, 1.86, M.paving, 0, 0, 0);
  // 须弥座
  cyl(g, 0.6, 0.64, 0.1, 8, M.stone, 0, 0.02, 0);
  cyl(g, 0.52, 0.56, 0.08, 8, M.plinth, 0, 0.12, 0);
  let y = 0.2, R = 0.42;
  for (let k = 0; k < 7; k++) {
    const h = k === 0 ? 0.34 : 0.22 - k * 0.008;
    cyl(g, R * 0.95, R, h, 8, M.plaster, 0, y, 0);
    // 每层的门洞与栏额
    for (let s = 0; s < 4; s++) {
      const a = s * Math.PI / 2 + Math.PI / 8;
      const d = box(g, 0.08, h * 0.55, 0.012, M.door, Math.sin(a) * R * 0.93, y + h * 0.15, Math.cos(a) * R * 0.93);
      d.rotation.y = a;
    }
    cyl(g, R * 1.0, R * 1.0, 0.03, 8, M.timber, 0, y + h - 0.03, 0);
    pavilionRoof(g, 8, R + 0.14, 0.09, M.tile, 0, y + h, 0, { flare: 0.04, corner: 0.06, tipLen: 0.04, rot: 0 });
    y += h + 0.05; R *= 0.88;
  }
  // 塔刹
  cyl(g, 0.02, 0.03, 0.3, 12, M.bronze, 0, y + 0.02, 0);
  for (let k = 0; k < 5; k++) cyl(g, 0.05 - k * 0.006, 0.05 - k * 0.006, 0.012, 12, M.bronze, 0, y + 0.08 + k * 0.045, 0);
  add(g, sphGeo(0.035), M.glazeY, 0, y + 0.36, 0);
  for (const [x, z] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) { cyl(g, 0.02, 0.03, 0.3, 12, M.wood, x, 0, z); g.add(foliageSprite(1, 0.2, x, 0.32, z, true)); }
  return finish(g);
}

// ---------- 园第、世家 ----------
function makeGardenEstate() {
  const g = new THREE.Group();
  courtyardShell(g);
  twoStoryHall(g, -0.22, 0.7, 0.34, { rise: 0.24, corner: 0.12, flare: 0.08 });
  // 东厢
  box(g, 0.18, 0.22, 0.3, M.plaster, 0.32, 0, 0.15);
  roof(g, 0.3, 0.18, 0.12, M.tile, M.plaster, 0.32, 0.22, 0.15, { over: 0.06, lift: 0.02, corner: 0.05, flare: 0.03, sheng: 0.015, ry: Math.PI / 2, ornScale: 0.6 });
  // 西园：水池、六角亭、湖石、竹
  const pond = cyl(g, 0.13, 0.13, 0.012, 24, M.pond, -0.2, 0.012, 0.2); pond.scale.set(1.1, 1, 1.3);
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; cyl(g, 0.008, 0.008, 0.16, 8, M.timber, 0.02 + Math.cos(a) * 0.07, 0.012, 0.3 + Math.sin(a) * 0.07); }
  pavilionRoof(g, 6, 0.12, 0.1, M.glazeG, 0.02, 0.17, 0.3);
  add(g, rockGeo(0.045, 13), M.lionStone, -0.34, 0.07, 0.34).scale.set(0.8, 1.7, 0.7);
  for (let k = 0; k < 5; k++) { const bx = -0.38 + (k % 3) * 0.035, bz = 0.0 + k * 0.03; cyl(g, 0.006, 0.008, 0.32, 8, M.bamboo, bx, 0, bz); g.add(foliageSprite(3, 0.09, bx, 0.3, bz)); }
  lanternPair(g, -0.2, 0.2, 0.32, 0.0);
  return finish(g);
}
function makeClanHouse() {
  const g = new THREE.Group();
  courtyardShell(g);
  // 门前石狮
  for (const x of [-0.2, 0.2]) stoneLion(g, x, 0.012, 0.5);
  // 正厅：两层，重檐，金脊
  const z = -0.2, w = 0.76, d = 0.4;
  box(g, w + 0.08, 0.06, d + 0.06, M.plinth, 0, 0, z);
  box(g, w, 0.26, d, M.plaster, 0, 0.06, z);
  for (let k = 0; k <= 5; k++) cyl(g, 0.018, 0.022, 0.26, 12, M.timber, -w / 2 + k * (w / 5), 0.06, z + d / 2 + 0.01);
  for (const x of [-0.24, 0, 0.24]) box(g, 0.14, 0.18, 0.012, M.window, x, 0.08, z + d / 2 + 0.006);
  roof(g, w + 0.02, d + 0.02, 0.26, M.tile, null, 0, 0.32, z, { type: 'skirt', tMax: 0.42, over: 0.08, lift: 0.025, corner: 0.06, flare: 0.04, tipLen: 0.035, ridgeW: 0.025, ridgeH: 0.03 });
  const uw = w * 0.82, ud = d * 0.76;
  box(g, uw, 0.22, ud, M.plaster, 0, 0.39, z);
  for (let k = 0; k <= 4; k++) box(g, 0.026, 0.22, 0.026, M.timber, -uw / 2 + k * (uw / 4), 0.39, z + ud / 2 + 0.008);
  for (let k = 0; k < 4; k++) box(g, 0.1, 0.13, 0.012, M.window, -uw / 2 + (k + 0.5) * (uw / 4), 0.43, z + ud / 2 + 0.006);
  box(g, uw + 0.06, 0.012, 0.012, M.timber, 0, 0.47, z + ud / 2 + 0.04);
  for (let k = 0; k <= 6; k++) box(g, 0.01, 0.07, 0.01, M.timber, -(uw + 0.06) / 2 + k * ((uw + 0.06) / 6), 0.4, z + ud / 2 + 0.04);
  brackets(g, uw, 0.6, z + ud / 2 + 0.005, 6);
  roof(g, uw, ud, 0.24, M.tile, null, 0, 0.64, z, { type: 'hip', over: 0.1, lift: 0.025, corner: 0.13, flare: 0.08, tipLen: 0.05, ridgeMat: M.ridgeGold, ornScale: 0.6 });
  box(g, 0.16, 0.05, 0.01, M.lacquerBlack, 0, 0.27, z + d / 2 + 0.03);
  box(g, 0.1, 0.025, 0.012, M.ridgeGold, 0, 0.28, z + d / 2 + 0.035);
  // 两厢
  for (const sx of [-1, 1]) {
    box(g, 0.18, 0.22, 0.28, M.plaster, sx * 0.32, 0, 0.17);
    box(g, 0.012, 0.09, 0.12, M.window, sx * 0.225, 0.1, 0.17);
    roof(g, 0.28, 0.18, 0.12, M.tile, M.plaster, sx * 0.32, 0.22, 0.17, { over: 0.06, lift: 0.02, corner: 0.05, flare: 0.03, sheng: 0.015, ry: Math.PI / 2, ornScale: 0.6 });
  }
  // 院中桂树
  cyl(g, 0.014, 0.022, 0.2, 12, M.wood, 0, 0, 0.22);
  g.add(foliageSprite(0, 0.14, 0, 0.27, 0.22));
  lanternPair(g, -0.3, 0.3, 0.3, 0.02);
  return finish(g);
}

export function makeBuilding(type, level = 0, size = 1) {
  switch (type) {
    case 'house': {
      const g = [makeLot, makeHut, makeTileHouse, makeCourtyard, makeMansion, makeGrandHouse, makeGardenEstate, makeClanHouse][level]();
      return g;
    }
    case 'fishery': return makeFishery();
    case 'meadow': return makeMeadow();
    case 'pigsty': return makePigsty();
    case 'coop': return makeCoop();
    case 'lumber': return makeLumber();
    case 'textile': return makeTextile();
    case 'mine': return makeMine();
    case 'quarry': return makeQuarry();
    case 'toolsmith': return makeToolsmith();
    case 'manor': return makeManorLot();
    case 'paddy': return makePaddy();
    case 'wheatfield': return makeWheatfield();
    case 'taxoffice': return makeTaxoffice();
    case 'police': return makePolice();
    case 'stable': return makeStable();
    case 'drumtower': return makeDrumTower(level);
    case 'wenmiao': return makeWenmiao(level);
    case 'dock': return makeDock();
    case 'smithy': return makeSmithy();
    case 'brewery': return makeBrewery();
    case 'herbs': return makeHerbs();
    case 'apothecary': return makeApothecary();
    case 'pasture': return makePasture();
    case 'teagarden': return makeTeagarden();
    case 'grove': return makeGrove();
    case 'lacquer': return makeLacquer();
    case 'academy': return makeAcademy();
    case 'opera': return makeOpera();
    case 'pond': return makePond();
    case 'bamboo': return makeBamboo();
    case 'rockery': return makeRockery();
    case 'lions': return makeLions();
    case 'archway': return makeArchway();
    case 'pagoda': return makePagoda();
    case 'mulberry': return makeMulberry();
    case 'silk': return makeSilk();
    case 'kiln': return makeKiln();
    case 'warehouse': return makeWarehouse();
    case 'teahouse': return makeTeahouse();
    case 'firehouse': return makeFirehouse();
    case 'repair': return makeRepair();
    case 'levee': return makeLevee();
    case 'tradepost': return makeTradepost();
    case 'ruin': return makeRuin(size);
    case 'well': return makeWell();
    case 'farm': return makeFarm();
    case 'granary': return makeGranary();
    case 'market': return makeMarket();
    case 'temple': return makeTemple();
    case 'garden': return makeGarden();
  }
  return new THREE.Group();
}

// ---------- 步行者 ----------
const WALKER_COLORS = { hauler: 0x6a5838, scholar: 0x2f4a6a, actor: 0xb8402e, immigrant: 0x7d6b52, cart: 0x58687a, porter: 0x8d7a55, peddler: 0x3e5f8a, priest: 0xb8652a, teller: 0x5a3f6e, hoe: 0x5f6444, pick: 0x6b7448, weave: 0x5a6a80, stoke: 0x4a4038, dig: 0x6a5a44, carry: 0x7a6a4e, work: 0x55606e, serve: 0x8a5038, bow: 0x9a5a2a, fireman: 0x8a2e22, watchman: 0x3a3a4a, mason: 0x6a5a40, caravan: 0x6a4a6a, doctor: 0x4a5e52, cartHorse: 0x58687a, haulerHorse: 0x6a5838, taxman: 0x2a3a5a, constable: 0x5a1e1a };
const walkerMats = {};
function latheGeo(key, pts, seg = 12) {
  return cached(key, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
}
const ROBE = [[0.0, 0], [0.056, 0.0], [0.054, 0.012], [0.046, 0.06], [0.038, 0.11], [0.04, 0.135], [0.03, 0.152], [0.012, 0.16], [0.0, 0.16]];
const HAT = [[0.0, 0.045], [0.02, 0.036], [0.05, 0.014], [0.078, 0.0], [0.079, -0.004], [0.0, -0.002]];
export function makeWalker(kind) {
  const g = new THREE.Group();
  const body = (walkerMats[kind] ||= D(std(WALKER_COLORS[kind] || 0x777777, 0.9), 'plaster'));
  const inner = new THREE.Group();
  add(inner, latheGeo('robe', ROBE), body, 0, 0, 0);
  add(inner, latheGeo('sash', [[0.0405, 0.0], [0.0415, 0.012], [0.0, 0.012]]), M.clothRed, 0, 0.1, 0);
  for (const sx of [-1, 1]) { const arm = add(inner, cylGeo(0.012, 0.016, 0.085, 12), body, sx * 0.042, 0.065, 0.005); arm.rotation.z = sx * 0.18; }
  add(inner, sphGeo(0.032), M.skin, 0, 0.188, 0);
  if (kind !== 'priest') add(inner, latheGeo('hat', HAT), M.straw, 0, 0.205, 0);
  else add(inner, sphGeo(0.012), M.skin, 0, 0.222, -0.005);
  if (kind === 'immigrant') { const b = add(inner, sphGeo(0.042), M.clothOchre, 0, 0.11, -0.06); b.scale.set(1, 0.85, 0.75); }
  if (kind === 'porter' || kind === 'peddler') {
    const pole = add(inner, cylGeo(0.005, 0.005, 0.3, 10), M.wood, -0.15, 0.17, 0); pole.rotation.z = -Math.PI / 2;
    const fill = { rice: [], wheat: [], food: [], pottery: [], silk: [], fish: [], meat: [], tea: [], lacquer: [], milk: [], egg: [], cloth: [], iron: [], wine: [] };
    for (const x of [-0.13, 0.13]) {
      add(inner, cylGeo(0.0015, 0.0015, 0.08, 6), M.wood, x, 0.09, 0);
      add(inner, latheGeo('basket', [[0.0, 0], [0.03, 0.0], [0.042, 0.02], [0.045, 0.045], [0.04, 0.047], [0.036, 0.022], [0.0, 0.01]]), M.straw, x, 0.045, 0);
      const f = add(inner, sphGeo(0.04), M.clothOchre, x, 0.09, 0); f.scale.set(1, 0.5, 1); fill.food.push(f);
      const p = add(inner, latheGeo('vase', VASE), M.terracotta, x, 0.06, 0); p.scale.setScalar(0.6); fill.pottery.push(p);
      const sk = box(inner, 0.07, 0.03, 0.05, M.clothRed, x, 0.08, 0); fill.silk.push(sk);
      const fi = add(inner, sphGeo(0.04), M.fish, x, 0.085, 0); fi.scale.set(1, 0.4, 1); fill.fish.push(fi);
      const me = add(inner, sphGeo(0.04), M.meat, x, 0.09, 0); me.scale.set(1, 0.5, 1); fill.meat.push(me);
      const te = add(inner, sphGeo(0.04), M.teaLeaf, x, 0.09, 0); te.scale.set(1, 0.5, 1); fill.tea.push(te);
      const lq = box(inner, 0.07, 0.035, 0.05, M.lacquerRed, x, 0.08, 0); fill.lacquer.push(lq);
      const mk = add(inner, cylGeo(0.03, 0.03, 0.004, 10), AM.white, x, 0.09, 0); fill.milk.push(mk);
      const eg = add(inner, sphGeo(0.03), AM.white, x, 0.085, 0); eg.scale.set(1, 0.5, 1); fill.egg.push(eg);
      const cl = add(inner, cylGeo(0.022, 0.022, 0.07, 8), CLOTHS()[1], x, 0.085, 0); cl.rotation.z = Math.PI / 2; fill.cloth.push(cl);
      const rc = add(inner, sphGeo(0.04), M.cocoon, x, 0.09, 0); rc.scale.set(1, 0.5, 1); fill.rice.push(rc);
      const wh = add(inner, sphGeo(0.04), M.hay, x, 0.09, 0); wh.scale.set(1, 0.55, 1); fill.wheat.push(wh);
      const ir = add(inner, latheGeo('wok', [[0.0, 0], [0.02, 0], [0.045, 0.012], [0.058, 0.03], [0.055, 0.032], [0.0, 0.01]]), M.iron, x, 0.07, 0); ir.scale.setScalar(0.75); fill.iron.push(ir);
      const wn = add(inner, latheGeo('jar', JAR), M.terracotta, x, 0.05, 0); wn.scale.setScalar(0.6); fill.wine.push(wn);
    }
    for (const k in fill) fill[k].forEach(m => { m.visible = false; });
    g.userData.fill = fill;
  }
  if (kind === 'caravan') {
    const donkey = makeAnimal('donkeyPacked');
    donkey.position.set(0.14, 0, 0.12);
    g.add(donkey);
    (g.userData.animals ||= []).push(donkey);
  }
  if (kind === 'cart' || kind === 'hauler' || kind === 'cartHorse' || kind === 'haulerHorse') {
    // 水牛拉车（马够了换马车）：牲口在前，车居中，人跟在后面
    const horse = kind.endsWith('Horse');
    const ox = makeAnimal(horse ? 'horse' : 'buffalo'); ox.position.set(0, 0, horse ? 0.55 : 0.5); ox.scale.setScalar(0.85); g.add(ox);
    (g.userData.animals ||= []).push(ox);
    for (const x of [-0.06, 0.06]) box(inner, 0.008, 0.008, 0.26, M.wood, x, 0.08, 0.33);
    box(inner, 0.16, 0.05, 0.13, M.wood, 0, 0.05, 0.15);
    const cargo = {};
    const grp = k => { const c = new THREE.Group(); c.visible = false; inner.add(c); cargo[k] = c; return c; };
    let c = grp('food'); for (const x of [-0.035, 0.035]) { const m = add(c, sphGeo(0.045), M.straw, x, 0.13, 0.15); m.scale.set(0.9, 0.7, 1.2); }
    c = grp('cocoon'); { const m = add(c, sphGeo(0.065), M.cocoon, 0, 0.11, 0.15); m.scale.set(1.1, 0.55, 0.9); }
    c = grp('pottery'); for (const x of [-0.045, 0, 0.045]) { const m = add(c, latheGeo('vase', VASE), x ? M.terracotta : M.celadon, x, 0.1, 0.15); m.scale.setScalar(0.65); }
    c = grp('silk'); [M.clothRed, M.clothBlue, M.clothOchre].forEach((m, k) => box(c, 0.13, 0.025, 0.08, m, 0, 0.1 + k * 0.026, 0.15));
    c = grp('fish'); for (const x of [-0.04, 0, 0.04]) { const m = add(c, sphGeo(0.03), M.fish, x, 0.1, 0.15); m.scale.set(0.6, 0.45, 1.8); }
    c = grp('meat'); for (const x of [-0.035, 0.035]) { const m = add(c, sphGeo(0.04), M.meat, x, 0.11, 0.15); m.scale.set(0.9, 0.7, 1.2); }
    c = grp('tea'); for (const x of [-0.04, 0.04]) { const m = add(c, sphGeo(0.04), M.teaLeaf, x, 0.11, 0.15); m.scale.set(0.9, 0.6, 1.1); }
    c = grp('sap'); for (const x of [-0.04, 0.04]) { cyl(c, 0.03, 0.026, 0.06, 12, M.wood, x, 0.075, 0.15); cyl(c, 0.026, 0.026, 0.004, 12, M.lacquerBlack, x, 0.133, 0.15); }
    c = grp('lacquer'); [M.lacquerRed, M.lacquerBlack, M.lacquerRed].forEach((m, k) => box(c, 0.11, 0.035, 0.08, m, 0, 0.1 + k * 0.036, 0.15));
    c = grp('milk'); for (const x of [-0.04, 0.04]) { cyl(c, 0.026, 0.022, 0.055, 12, M.wood, x, 0.075, 0.15); cyl(c, 0.023, 0.023, 0.004, 12, AM.white, x, 0.13, 0.15); }
    c = grp('egg'); { const m = add(c, sphGeo(0.05), M.straw, 0, 0.1, 0.15); m.scale.set(1.2, 0.5, 0.9); for (const x of [-0.02, 0.02]) add(c, sphGeo(0.012), AM.white, x, 0.125, 0.15); }
    c = grp('hay'); { const m = box(c, 0.13, 0.07, 0.11, M.hay, 0, 0.075, 0.15); m.rotation.y = 0.1; }
    c = grp('wool'); for (const [x, y] of [[-0.035, 0.1], [0.035, 0.1], [0, 0.14]]) add(c, sphGeo(0.04), AM.wool, x, y, 0.15);
    c = grp('cloth'); [0, 1, 2].forEach(k => { const m = add(c, cylGeo(0.024, 0.024, 0.13, 10), CLOTHS()[k], 0, 0.1 + k * 0.045, 0.15); m.rotation.z = Math.PI / 2; });
    c = grp('wood'); for (const [x, y] of [[-0.03, 0.1], [0.03, 0.1], [0, 0.145]]) { const l = add(c, cylGeo(0.022, 0.022, 0.2, 10), M.wood, x, y, 0.15); l.rotation.x = Math.PI / 2; }
    c = grp('rice'); for (const x of [-0.035, 0.035]) { const m = add(c, sphGeo(0.045), M.cocoon, x, 0.13, 0.15); m.scale.set(0.9, 0.7, 1.2); }
    c = grp('wheat'); for (const x of [-0.04, 0, 0.04]) { const m = add(c, cylGeo(0.02, 0.028, 0.12, 8), M.hay, x, 0.08, 0.15); m.rotation.x = 0.2; }
    c = grp('tools'); for (const x of [-0.04, 0.04]) ITEM.tools(c, x, 0.08, 0.15);
    c = grp('stone'); for (const [x, y] of [[-0.035, 0.1], [0.035, 0.1], [0, 0.15]]) box(c, 0.06, 0.045, 0.1, M.stone, x, y - 0.02, 0.15);
    c = grp('ore'); for (const [x, y, z] of [[-0.035, 0.1, 0.12], [0.035, 0.1, 0.18], [0, 0.135, 0.15]]) add(c, rockGeo(0.035, 41 + x * 100), M.ore, x, y, z);
    c = grp('iron'); for (const x of [-0.04, 0.04]) add(c, latheGeo('wok', [[0.0, 0], [0.02, 0], [0.045, 0.012], [0.058, 0.03], [0.055, 0.032], [0.0, 0.01]]), M.iron, x, 0.08, 0.15).scale.setScalar(0.8);
    c = grp('wine'); for (const x of [-0.04, 0.04]) { add(c, latheGeo('jar', JAR), M.terracotta, x, 0.075, 0.15).scale.setScalar(0.6); cyl(c, 0.018, 0.018, 0.008, 10, M.clothRed, x, 0.148, 0.15); }
    c = grp('herb'); for (const x of [-0.04, 0.04]) { const m = add(c, sphGeo(0.04), M.herb, x, 0.11, 0.15); m.scale.set(0.9, 0.55, 1.1); }
    g.userData.cargo = cargo;
    const wg = cached('wheel', () => { const c = new THREE.TorusGeometry(0.04, 0.008, 10, 28); c.rotateY(Math.PI / 2); return c; });
    for (const x of [-0.09, 0.09]) add(inner, wg, M.wood, x, 0.045, 0.15);
    const ax = add(inner, cylGeo(0.006, 0.006, 0.18, 8), M.wood, -0.09, 0.045, 0.15); ax.rotation.z = -Math.PI / 2;
  }
  if (kind === 'priest') add(inner, sphGeo(0.02), M.clothRed, 0, 0.12, 0.05);
  if (kind === 'hoe' || kind === 'dig') {
    const h = add(inner, cylGeo(0.004, 0.004, 0.22, 8), M.wood, 0.03, 0.04, 0.05); h.rotation.x = 0.9;
    box(inner, 0.04, 0.008, 0.03, M.bronze, 0.03, 0.04, 0.17);
  }
  if (kind === 'carry') { const sk = add(inner, sphGeo(0.045), M.straw, 0, 0.15, -0.05); sk.scale.set(1, 0.8, 0.8); }
  if (kind === 'fireman') {
    for (const x of [-0.06, 0.06]) { cyl(inner, 0.025, 0.02, 0.045, 14, M.wood, x, 0.05, 0.04); }
    const pole = add(inner, cylGeo(0.005, 0.005, 0.26, 8), M.wood, 0.05, 0.08, 0.08); pole.rotation.x = 1.1;
  }
  if (kind === 'watchman') {
    const dog = makeAnimal('dog'); dog.position.set(0.12, 0, 0.1); g.add(dog);
    (g.userData.animals ||= []).push(dog); box(inner, 0.006, 0.1, 0.006, M.wood, 0.06, 0.1, 0.03); cyl(inner, 0.025, 0.025, 0.04, 14, M.lantern, 0.06, 0.06, 0.03); }
  if (kind === 'mason') { const ld = box(inner, 0.05, 0.22, 0.01, M.wood, 0.0, 0.05, -0.05); ld.rotation.x = 0.2; box(inner, 0.05, 0.02, 0.04, M.tile, 0.05, 0.1, 0.05); }
  if (kind === 'taxman') {
    // 腋下夹账簿、手拿算盘
    box(inner, 0.05, 0.06, 0.015, M.lacquerBlack, 0.05, 0.08, 0.02);
    const ab = box(inner, 0.06, 0.008, 0.035, M.wood, -0.05, 0.1, 0.05); ab.rotation.x = 0.4;
  }
  if (kind === 'constable') {
    // 红缨帽、哨棒、腰牌
    add(inner, sphGeo(0.01), M.clothRed, 0, 0.225, 0);
    const st = box(inner, 0.007, 0.26, 0.007, M.wood, 0.06, 0.02, 0.04); st.rotation.x = -0.2;
    box(inner, 0.025, 0.03, 0.005, M.ridgeGold, -0.03, 0.09, 0.045);
  }
  if (kind === 'doctor') {
    // 背药箱、腰挂葫芦
    box(inner, 0.07, 0.08, 0.04, M.wood, 0, 0.08, -0.055);
    box(inner, 0.072, 0.012, 0.042, M.door, 0, 0.16, -0.055);
    add(inner, sphGeo(0.016), M.straw, 0.045, 0.075, 0.02); add(inner, sphGeo(0.011), M.straw, 0.045, 0.098, 0.02);
  }
  if (kind === 'scholar') { const sc = add(inner, cylGeo(0.012, 0.012, 0.09, 10), M.plaster, 0.05, 0.12, 0.04); sc.rotation.z = 1.3; }
  if (kind === 'actor') { add(inner, sphGeo(0.034), M.clothRed, 0, 0.19, 0.008); box(inner, 0.004, 0.16, 0.004, M.wood, -0.05, 0.12, 0.02); box(inner, 0.05, 0.07, 0.003, M.clothOchre, -0.025, 0.24, 0.02); }
  if (kind === 'teller') { const fan = add(inner, cylGeo(0.035, 0.035, 0.004, 20), M.plaster, 0.05, 0.14, 0.04); fan.rotation.x = 1.2; fan.scale.set(1, 1, 0.6); }
  const keep = new Set();
  for (const c of Object.values(g.userData.cargo || {})) keep.add(c);
  for (const list of Object.values(g.userData.fill || {})) for (const o of list) keep.add(o);
  mergeStatic(inner, keep);
  inner.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.add(inner);
  g.userData.inner = inner;
  return g;
}

// ---------- 小件：升级旗子、犁（运行时按需挂上） ----------
export function makeFlag(color) {
  const g = new THREE.Group();
  add(g, cylGeo(0.01, 0.012, 0.85, 6), M.wood, 0, 0, 0);
  const geo = cached('pennant', () => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.156, 0, 0.26, -0.078, 0, 0, 0, 0, 0.26, -0.078, 0, 0, -0.156, 0], 3)); b.computeVertexNormals(); return b; });
  add(g, geo, color === 'red' ? M.clothRed : M.clothOchre, 0, 0.84, 0);
  return finish(g);
}
export function makePlough() {
  const g = new THREE.Group();
  const beam = box(g, 0.012, 0.012, 0.22, M.wood, 0, 0.09, -0.2); beam.rotation.x = -0.25;
  box(g, 0.12, 0.01, 0.012, M.wood, 0, 0.13, -0.1);
  const share = box(g, 0.03, 0.04, 0.05, M.bronze, 0, 0.0, -0.3); share.rotation.x = 0.5;
  return finish(g);
}
