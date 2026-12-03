// 渲染：地形着色器、河水着色器、天空与昼夜、实例化树木、建筑与步行者同步、水墨描边后期
import * as THREE from 'three';
import { N, MARGIN, WATER_Y, DAY_SECONDS, T_GRASS, T_MOUNTAIN, T_WATER, BUILDINGS } from './config.js';
import { makeBuilding, makeWalker, glowMats, makeProp, treeVariants } from './models.js';
import { mulberry32 } from './noise.js';
import { Post } from './post.js';
import { Forest, FU, foliageSprite } from './trees.js';
import { FlowLayer } from './flow.js';
import { BRUSH, BRUSH_GLSL, SEASON, ANNO } from './materials.js';
import { seasonLook } from './config.js';

const NOISE_GLSL = /* glsl */`
float tHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tNoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float tFbm(vec2 p){ float v = 0.0, a = 0.5; for (int k = 0; k < 4; k++){ v += a * tNoise(p); p = p * 2.03 + 13.7; a *= 0.5; } return v; }
`;

const lin = hex => new THREE.Color(hex);
const mixC = (a, b, t) => a.clone().lerp(b, Math.min(1, Math.max(0, t)));
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const ANIMAL_SPEED = { buffalo: 0.12, pig: 0.1, sheep: 0.09, dog: 0.16, hen: 0.07, chicken: 0.07, duck: 0.05, goose: 0.06 };

export class Renderer {
  constructor(canvas, world, sim) {
    this.world = world;
    this.sim = sim;
    this.size = N + MARGIN * 2;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // 画质：auto 按帧时间自动调渲染分辨率（动态分辨率）；high / mid / low 固定
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.quality = 'auto';
    this.fps = 60;
    this.ftAcc = 0; this.ftN = 0; this.fastSecs = 0;
    r.setPixelRatio(Math.min(this.dpr, 1.5));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false; // 阴影每 3 帧更新一次
    r.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 1200);
    this.scene.fog = new THREE.Fog(0xb9c6cc, 50, 175);

    this.hemi = new THREE.HemisphereLight(0x9fb3d0, 0x4a3f2c, 0.8);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.time = 0;
    this.dayTime = 0.31;
    this.dayCycle = true;
    this.ink = true;
    this.style = 'anno';   // 'anno' 精绘（纪元式写实）· 'oil' 油画 · 'ink' 国画 · 'plain' 写实
    try { const st = localStorage.getItem('jiangshan-style'); if (['anno', 'oil', 'ink', 'plain'].includes(st)) this.style = st; } catch {}
    this.shadowExt = 0;

    this.buildTiles();
    this.buildTerrain();
    this.buildWater();
    this.buildSky();
    this.buildTrees();
    this.buildPost();

    this.buildingMeshes = new Map();
    this.walkerMeshes = new Map();
    this.ghostCache = new Map();
    this.ghost = null;
    this.raycaster = new THREE.Raycaster();
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    world.on('tiles', () => this.updateTiles());
    world.on('trees', () => this.updateTrees());
    world.on('build', b => this.addBuilding(b));
    world.on('update', b => this.addBuilding(b, true));
    world.on('remove', b => this.removeBuilding(b));
    world.on('roads', () => this.reorientHouses());
    world.on('roads', () => this.updateMapProps());
    world.on('build', () => this.updateMapProps());
    world.on('remove', () => this.updateMapProps());
    world.on('flood', () => this.updateHazards());
    world.on('tiles', () => this.updateHazards());
    this.updateTiles();
    this.updateHazards();
    this.updateMapProps();
    this.flow = new FlowLayer(this.scene);
  }

  // 码头、渔坊的栈桥（模型里朝 +x）转向有水的一侧
  waterFacing(b) {
    const W = this.world, s = b.size, wet = (x, y) => W.inside(x, y) && W.type[W.idx(x, y)] === T_WATER;
    const side = (pts) => pts.filter(([x, y]) => wet(x, y)).length;
    const e = side([...Array(s + 2).keys()].map(k => [b.i + s, b.j - 1 + k]).concat([...Array(s + 2).keys()].map(k => [b.i + s + 1, b.j - 1 + k])));
    const wv = side([...Array(s + 2).keys()].map(k => [b.i - 1, b.j - 1 + k]).concat([...Array(s + 2).keys()].map(k => [b.i - 2, b.j - 1 + k])));
    const n = side([...Array(s + 2).keys()].map(k => [b.i - 1 + k, b.j - 1]).concat([...Array(s + 2).keys()].map(k => [b.i - 1 + k, b.j - 2])));
    const so = side([...Array(s + 2).keys()].map(k => [b.i - 1 + k, b.j + s]).concat([...Array(s + 2).keys()].map(k => [b.i - 1 + k, b.j + s + 1])));
    const best = Math.max(e, wv, n, so);
    return best === e ? 0 : best === wv ? Math.PI : best === n ? Math.PI / 2 : -Math.PI / 2;
  }

  // ---------- 地图上的小件：石桥、铁矿脉的矿石（实例化，一种一次画完） ----------
  propParts(name) {
    this.propCache ||= {};
    if (this.propCache[name]) return this.propCache[name];
    const g = makeProp(name); g.updateMatrixWorld(true);
    const parts = [];
    g.traverse(o => { if (o.isMesh) { const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); parts.push({ geo, mat: o.material }); } });
    return (this.propCache[name] = parts);
  }
  instancedProp(name, mats) {
    const grp = new THREE.Group();
    if (!mats.length) return grp;
    for (const { geo, mat } of this.propParts(name)) {
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((m, n) => im.setMatrixAt(n, m));
      im.castShadow = true; im.receiveShadow = true;
      im.computeBoundingSphere();
      grp.add(im);
    }
    return grp;
  }
  updateMapProps() {
    const W = this.world;
    if (this.mapProps) { this.scene.remove(this.mapProps); this.mapProps.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }
    this.mapProps = new THREE.Group();
    const bridges = [], rocks = [[], []], blocks = [];
    const m4 = (x, y, z, ry, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s));
    for (let k = 0; k < N * N; k++) {
      const i = k % N, j = (k / N) | 0, x = i + 0.5 - N / 2, z = j + 0.5 - N / 2;
      if (W.isBridge(k)) {
        // 东西两边有路（或是桥头）就东西向，否则南北向
        const ew = (W.inside(i - 1, j) && W.road[k - 1]) || (W.inside(i + 1, j) && W.road[k + 1]);
        const ns = (W.inside(i, j - 1) && W.road[k - N]) || (W.inside(i, j + 1) && W.road[k + N]);
        bridges.push(m4(x, 0, z, ew || !ns ? 0 : Math.PI / 2));
      }
      if (W.block[k]) {
        const ew = (W.inside(i - 1, j) && W.road[k - 1]) || (W.inside(i + 1, j) && W.road[k + 1]);
        blocks.push(m4(x, Math.max(0, W.heightAt(i + 0.5, j + 0.5)), z, ew ? Math.PI / 2 : 0));
      }
      if (W.ore[k] && W.occ[k] < 0 && !W.road[k]) {
        const h = W.hash(i, j, 9);
        rocks[h < 0.5 ? 0 : 1].push(m4(x + (h - 0.5) * 0.3, Math.max(0, W.heightAt(i + 0.5, j + 0.5)), z, h * 6.28, 0.85 + h * 0.4));
      }
    }
    this.mapProps.add(this.instancedProp('bridge', bridges));
    this.mapProps.add(this.instancedProp('roadblock', blocks));
    this.mapProps.add(this.instancedProp('ore_rocks0', rocks[0]));
    this.mapProps.add(this.instancedProp('ore_rocks1', rocks[1]));
    this.scene.add(this.mapProps);
  }

  // ---------- 格子数据纹理 ----------
  buildTiles() {
    this.tileData = new Uint8Array(N * N * 4);
    this.tileTex = new THREE.DataTexture(this.tileData, N, N, THREE.RGBAFormat);
    this.tileTex.magFilter = THREE.LinearFilter;
    this.tileTex.minFilter = THREE.LinearFilter;
    this.tileTex.needsUpdate = true;
    this.prevData = new Uint8Array(N * N * 4);
    this.prevTex = new THREE.DataTexture(this.prevData, N, N, THREE.RGBAFormat);
    this.prevTex.magFilter = THREE.NearestFilter;
    this.prevTex.minFilter = THREE.NearestFilter;
    this.prevTex.needsUpdate = true;
    this.prevDirty = [];
    this.hazData = new Uint8Array(N * N * 4);
    this.hazTex = new THREE.DataTexture(this.hazData, N, N, THREE.RGBAFormat);
    this.hazTex.magFilter = this.hazTex.minFilter = THREE.LinearFilter;
    this.hazTex.needsUpdate = true;
    this.wxData = new Uint8Array(N * N * 4);
    this.wxTex = new THREE.DataTexture(this.wxData, N, N, THREE.RGBAFormat);
    this.wxTex.magFilter = this.wxTex.minFilter = THREE.LinearFilter;
    this.wxTex.needsUpdate = true;
  }

  updateHazards() {
    const W = this.world, d = this.hazData;
    for (let k = 0; k < N * N; k++) {
      d[k * 4] = W.flooded && W.flooded[k] ? 255 : 0;
      d[k * 4 + 1] = W.floodRisk && W.floodRisk[k] ? 255 : 0;
      d[k * 4 + 3] = W.ore[k] ? 255 : 0;   // 铁矿脉：地面发红
      if (!(this.deltaDirty || []).includes(k)) d[k * 4 + 2] = 128;
    }
    this.hazTex.needsUpdate = true;
    // 五行：每格主导五行的颜色，透明度表示强弱
    if (W.wx) {
      const wd = this.wxData;
      const cols = [[63, 143, 90], [200, 64, 46], [212, 168, 58], [236, 232, 222], [24, 40, 74]];
      for (let k = 0; k < N * N; k++) {
        const [e, v] = W.wxAt(k % N, (k / N) | 0);
        const c = e >= 0 ? cols[e] : [0, 0, 0];
        wd.set([c[0], c[1], c[2], e >= 0 ? Math.round(Math.min(1, 0.45 + (v - 0.5) / 1.5) * 255) : 0], k * 4);
      }
      this.wxTex.needsUpdate = true;
    }
  }

  updateTiles() {
    const W = this.world, d = this.tileData;
    for (let k = 0; k < N * N; k++) {
      d[k * 4] = W.road[k] === 2 ? 255 : W.road[k] ? 200 : 0;   // 石板路 255，土路 200
      d[k * 4 + 1] = 0;
      d[k * 4 + 2] = W.water[k] === 2 ? 255 : W.water[k] === 1 ? 130 : 0;
      d[k * 4 + 3] = Math.round(Math.min(1, Math.max(0, (W.fengshui[k] + 4) / 12)) * 255);
    }
    for (const b of W.buildings.values()) {
      if (b.type !== 'farm' && b.type !== 'mulberry' && b.type !== 'wheatfield') continue;
      for (const [x, y] of W.footprint(b.i, b.j, b.size)) d[W.idx(x, y) * 4 + 1] = 255;
    }
    this.tileTex.needsUpdate = true;
  }

  setPreview(valid = [], invalid = [], hover = []) {
    const d = this.prevData;
    for (const k of this.prevDirty) { d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = 0; }
    this.prevDirty = [];
    const put = (list, ch) => {
      for (const [i, j] of list) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const k = j * N + i;
        d[k * 4 + ch] = 255;
        this.prevDirty.push(k);
      }
    };
    put(valid, 0); put(invalid, 1); put(hover, 2);
    this.prevTex.needsUpdate = true;
  }

  // ---------- 地形 ----------
  buildTerrain() {
    const S = this.size, seg = S * 3;
    const geo = new THREE.PlaneGeometry(S, S, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, this.world.heightAt(x + N / 2, z + N / 2));
    }
    geo.computeVertexNormals();

    // 高度纹理给河水着色器用（判断水深、岸边白沫）
    const R = S * 2, hd = new Uint8Array(R * R * 4);
    for (let b = 0; b < R; b++) for (let a = 0; a < R; a++) {
      const x = -S / 2 + (a + 0.5) / R * S, z = -S / 2 + (b + 0.5) / R * S;
      const h = this.world.heightAt(x + N / 2, z + N / 2);
      const v = Math.round(Math.min(1, Math.max(0, (h + 1) / 4)) * 255);
      hd.set([v, v, v, 255], (b * R + a) * 4);
    }
    this.heightTex = new THREE.DataTexture(hd, R, R, THREE.RGBAFormat);
    this.heightTex.magFilter = this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.needsUpdate = true;

    this.tu = {
      uTiles: { value: this.tileTex }, uPreview: { value: this.prevTex }, uN: { value: N },
      uSnow: SEASON.uSnow, uOverlay: { value: 0 }, uGrid: { value: 0 }, uTime: { value: 0 }, uHaz: { value: this.hazTex }, uFlood: { value: 0 }, uWx: { value: this.wxTex }, uDelta: { value: 0 },
    };
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.tu);
      sh.uniforms.uBrush = BRUSH;
      sh.uniforms.uAnno = ANNO;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D uTiles; uniform sampler2D uPreview; uniform sampler2D uHaz; uniform sampler2D uWx; uniform float uN, uOverlay, uGrid, uTime, uFlood, uDelta, uSnow, uAnno;
varying vec3 vWPos; varying vec3 vWN;
float gAnnoH = 0.0, gAnnoR = 0.95;
vec3 annoBump(vec3 n, float hgt, float amt){
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dhx = dFdx(hgt) * amt, dhy = dFdy(hgt) * amt;
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * n - grad);
}
${NOISE_GLSL}
${BRUSH_GLSL}`)
        .replace('#include <color_fragment>', /* glsl */`
{
  vec2 tp = vWPos.xz + uN * 0.5;
  vec2 uvT = tp / uN;
  float inside = step(0.0, tp.x) * step(tp.x, uN) * step(0.0, tp.y) * step(tp.y, uN);
  vec4 T = texture2D(uTiles, uvT);
  float h = vWPos.y;
  float n1 = tFbm(tp * 0.32), n2 = tFbm(tp * 2.6), n3 = tFbm(tp * 0.15 + 7.0);
  vec3 col = mix(vec3(0.16, 0.32, 0.17), vec3(0.30, 0.43, 0.22), smoothstep(0.3, 0.7, n1));
  col *= 0.88 + 0.24 * n2;
  col = mix(col, vec3(0.47, 0.42, 0.22), smoothstep(0.6, 0.78, n3) * 0.55);
  // 河岸与河床
  col = mix(col, vec3(0.58, 0.50, 0.33), smoothstep(-0.06, -0.2, h));
  col = mix(col, vec3(0.25, 0.24, 0.17), smoothstep(-0.35, -0.75, h));
  // 山体：按坡度与高度过渡到岩石，山顶覆雪
  float slope = 1.0 - clamp(vWN.y, 0.0, 1.0);
  float rock = max(smoothstep(0.25, 0.55, slope + n2 * 0.15), smoothstep(1.4, 2.4, h + n1));
  col = mix(col, mix(vec3(0.13, 0.27, 0.30), vec3(0.27, 0.40, 0.38), n2), rock * step(0.06, h));
  col = mix(col, vec3(0.42, 0.36, 0.24), smoothstep(0.5, 0.0, h) * rock * step(0.06, h) * 0.6);
  col = mix(col, vec3(0.16, 0.24, 0.12), smoothstep(0.15, 0.6, h) * (1.0 - rock) * 0.7);
  col = mix(col, vec3(0.36, 0.52, 0.48), smoothstep(2.4, 3.1, h + n2 * 0.5));
  // 铁矿脉：红褐色的土
  float oreV = texture2D(uHaz, uvT).a * inside;
  col = mix(col, mix(vec3(0.42, 0.2, 0.11), vec3(0.58, 0.32, 0.17), n2), oreV * 0.6 * (0.75 + 0.25 * n1));
  // 田垄
  float soil = smoothstep(0.45, 0.6, T.g) * inside;
  float furrow = 0.5 + 0.5 * sin(tp.x * 3.14159 * 6.0);
  col = mix(col, mix(vec3(0.24, 0.15, 0.08), vec3(0.36, 0.25, 0.13), furrow) * (0.9 + 0.2 * n2), soil);
  // 道路：线性插值的道路遮罩 + 卵石纹理
  // 土路格子存 0.78、石板路存 1.0：按土路的一半（0.39）定路边，路宽和以前一样
  float road = smoothstep(0.39, 0.49, T.r);
  float edge = smoothstep(0.28, 0.39, T.r) * (1.0 - road);
  vec2 cb = fract(tp * vec2(3.0, 3.0) + vec2(floor(tp.y * 3.0) * 0.5, 0.0));
  float stone = smoothstep(0.0, 0.14, min(min(cb.x, 1.0 - cb.x), min(cb.y, 1.0 - cb.y)));
  vec3 roadC = mix(vec3(0.46, 0.38, 0.26), vec3(0.56, 0.48, 0.34), n2) * (0.82 + 0.18 * stone);
  // 石板路：青灰色长条石板，缝更整齐
  float paved = smoothstep(0.86, 0.97, T.r);
  vec2 sb = fract(tp * vec2(2.0, 4.0) + vec2(floor(tp.y * 4.0) * 0.5, 0.0));
  float slab = smoothstep(0.0, 0.08, min(min(sb.x, 1.0 - sb.x), min(sb.y, 1.0 - sb.y)));
  roadC = mix(roadC, mix(vec3(0.52, 0.53, 0.5), vec3(0.62, 0.62, 0.58), n2) * (0.78 + 0.22 * slab), paved);
  col = mix(col, roadC, road);
  col *= 1.0 - edge * 0.3;

  // ===== 精绘：分层地表（草、土、岩、滩、田、路）+ 微起伏凹凸 =====
  if (uAnno > 0.5) {
    // 一个像素覆盖多少格：远了就把高频细节淡掉，免得满地噪点
    float fw = length(fwidth(tp));
    float kHi = 1.0 - smoothstep(0.012, 0.035, fw), kMid = 1.0 - smoothstep(0.03, 0.08, fw);
    float m1 = tFbm(tp * 0.09 + 3.0);
    float tuft = tNoise(tp * 4.5 + 2.0) * 0.6 + tNoise(tp * 9.0 + 6.0) * 0.4;
    float bl = mix(0.5, tNoise(tp * vec2(23.0, 19.0)), kHi * 0.8);
    vec3 gA = vec3(0.055, 0.11, 0.026), gB = vec3(0.13, 0.19, 0.045), dry = vec3(0.24, 0.21, 0.09);
    vec3 g = mix(gA, gB, smoothstep(0.25, 0.75, n1 * 0.6 + m1 * 0.4));
    g = mix(g, dry, smoothstep(0.6, 0.82, n3) * 0.5);
    g = mix(g, g * vec3(0.7, 0.85, 0.66), smoothstep(0.55, 0.72, tFbm(tp * 0.7 + 11.0)) * 0.55);
    g *= 0.8 + 0.34 * mix(0.5, tuft, kMid) + 0.16 * (bl - 0.5);
    // 野花
    vec2 fcI = floor(tp * 9.0); float fh = tHash(fcI);
    vec2 ff = fract(tp * 9.0) - 0.5 - (vec2(tHash(fcI + 1.7), tHash(fcI + 3.1)) - 0.5) * 0.6;
    float flower = step(0.968, fh) * smoothstep(0.13, 0.05, length(ff)) * smoothstep(0.35, 0.6, m1) * kMid;
    g = mix(g, fh > 0.988 ? vec3(0.85, 0.82, 0.75) : fh > 0.978 ? vec3(0.8, 0.55, 0.06) : vec3(0.42, 0.2, 0.55), flower);
    float aH = bl * 0.4 + tuft * 0.8 + flower * 0.6;
    float rough = 0.95;
    // 山脚林下：深绿夹落叶
    g = mix(g, mix(vec3(0.05, 0.09, 0.025), vec3(0.16, 0.11, 0.05), tNoise(tp * 5.0)), smoothstep(0.15, 0.7, h) * (1.0 - rock) * 0.75);
    // 岩：层理、裂隙、平处长苔
    float strata = tNoise(vec2(h * 7.0 + n1 * 2.5, tp.x * 0.15 + tp.y * 0.1));
    float crev = smoothstep(0.42, 0.28, tNoise(tp * 3.5 + h * 2.0));
    vec3 rk = mix(vec3(0.17, 0.16, 0.14), vec3(0.37, 0.35, 0.31), strata) * (0.78 + 0.44 * n2);
    rk *= 1.0 - crev * 0.5;
    rk = mix(rk, vec3(0.09, 0.14, 0.04), smoothstep(0.55, 0.25, slope) * smoothstep(0.4, 0.7, n1) * 0.7);
    float rockA = rock * step(0.06, h);
    g = mix(g, rk, rockA);
    aH = mix(aH, strata * 2.0 - crev * 1.5 + n2, rockA);
    g = mix(g, vec3(0.55, 0.6, 0.62), smoothstep(2.5, 3.1, h + n2 * 0.5) * 0.7);
    // 铁矿脉
    g = mix(g, mix(vec3(0.30, 0.12, 0.06), vec3(0.48, 0.24, 0.11), n2), oreV * 0.65 * (0.75 + 0.25 * n1));
    // 河滩：干沙 → 湿泥 → 河床（卵石、水下光斑）
    float bank = smoothstep(-0.04, -0.16, h);
    vec2 pbI = floor(tp * 7.0); vec2 pbF = fract(tp * 7.0) - 0.5;
    float pebble = smoothstep(0.26, 0.14, length(pbF + (vec2(tHash(pbI), tHash(pbI + 9.0)) - 0.5) * 0.4)) * step(0.72, tHash(pbI + 4.0)) * kMid * 0.6;
    vec3 sand = mix(vec3(0.36, 0.30, 0.19), vec3(0.46, 0.40, 0.27), n2) * (0.9 + 0.2 * bl);
    sand = mix(sand, mix(vec3(0.25, 0.24, 0.22), vec3(0.42, 0.40, 0.36), tHash(pbI + 2.0)), pebble);
    vec3 wet = sand * vec3(0.45, 0.44, 0.42);
    vec3 bed = mix(wet, vec3(0.10, 0.11, 0.08), smoothstep(-0.3, -0.7, h));
    float ca = tNoise(tp * 2.6 + vec2(uTime * 0.25, -uTime * 0.4)) + tNoise(tp * 3.7 - vec2(uTime * 0.31, uTime * 0.2));
    bed += vec3(0.10, 0.12, 0.09) * smoothstep(1.15, 1.45, ca) * smoothstep(-0.1, -0.35, h);
    vec3 shore = mix(sand, wet, smoothstep(-0.1, -0.2, h));
    shore = mix(shore, bed, smoothstep(-0.18, -0.3, h));
    g = mix(g, shore, bank);
    aH = mix(aH, pebble * 1.5 + bl * 0.3, bank);
    rough = mix(rough, 0.35, smoothstep(-0.1, -0.2, h) * (1.0 - smoothstep(-0.25, -0.35, h)));
    // 田：犁沟起伏
    float furA = 0.5 + 0.5 * sin(tp.x * 3.14159 * 6.0 + tNoise(tp * 2.0) * 0.6);
    vec3 soilC = mix(vec3(0.13, 0.075, 0.04), vec3(0.27, 0.18, 0.10), furA) * (0.85 + 0.3 * n2) * (0.9 + 0.2 * bl);
    g = mix(g, soilC, soil);
    aH = mix(aH, furA * 2.5 + bl * 0.4, soil);
    // 路边踩秃的土与草丛
    float worn = smoothstep(0.18, 0.39, T.r) * (1.0 - road);
    g = mix(g, mix(vec3(0.27, 0.21, 0.13), g, smoothstep(0.45, 0.75, bl + n2 * 0.4)), worn * 0.85);
    // 土路：夯土、车辙浅沟、碎石
    vec2 gvI = floor(tp * 14.0);
    float grav = step(0.93, tHash(gvI)) * smoothstep(0.42, 0.2, length(fract(tp * 14.0) - 0.5)) * kHi * 0.5;
    // 车辙：沿路中心两道略深的印子（用道路遮罩的等值线近似）
    float rut = smoothstep(0.06, 0.0, abs(T.r - 0.62)) * kMid;
    vec3 dirt = mix(vec3(0.25, 0.19, 0.115), vec3(0.37, 0.30, 0.19), smoothstep(0.25, 0.75, n2 * 0.6 + tuft * 0.4));
    dirt = mix(dirt, vec3(0.38, 0.36, 0.31), grav * 0.5);
    dirt *= 1.0 - rut * 0.18 * (1.0 - paved);
    float dirtH = bl * 0.4 + grav * 1.2 + n2;
    // 石板路：每块石板深浅不一、缝里有土和苔
    vec2 sbc = tp * vec2(2.0, 4.0) + vec2(floor(tp.y * 4.0) * 0.5, 0.0);
    vec2 sbI = floor(sbc), sbF = fract(sbc);
    float sEd = min(min(sbF.x, 1.0 - sbF.x) * 0.5, min(sbF.y, 1.0 - sbF.y));
    float slabA = mix(0.85, smoothstep(0.0, 0.07, sEd + (tNoise(tp * 30.0) - 0.5) * 0.03 * kHi), kMid);
    vec3 slabC = mix(vec3(0.30, 0.30, 0.28), vec3(0.48, 0.47, 0.43), tHash(sbI)) * (0.9 + 0.2 * mix(0.5, tNoise(tp * 12.0), kMid));
    slabC = mix(vec3(0.10, 0.11, 0.06), slabC, slabA);
    vec3 roadA = mix(dirt, slabC, paved);
    float roadH = mix(dirtH, slabA * 1.6 + tNoise(tp * 12.0) * 0.4, paved);
    g = mix(g, roadA, road);
    aH = mix(aH, roadH, road);
    rough = mix(rough, mix(0.9, 0.7, paved), road);
    g *= 1.0 - edge * 0.15;
    col = g; gAnnoH = aH; gAnnoR = rough;
  }
  // 冬雪：陆地覆白（坡陡处、路上薄些，河床不积），开春从低处先化
  if (uSnow > 0.001) {
    float lay = uSnow * smoothstep(-0.08, 0.06, h) * (1.0 - slope * 0.6) * (1.0 - road * 0.45);
    lay *= smoothstep(0.15, 0.45, uSnow + n1 * 0.35 + h * 0.08);
    col = mix(col, vec3(0.8, 0.9, 1.1) * (0.92 + 0.08 * n2), clamp(lay * 0.92, 0.0, 1.0));
  }
  // 叠加图层：水源 / 风水
  if (uOverlay > 0.5 && uOverlay < 1.5) {
    col = mix(col, vec3(0.15, 0.45, 0.95), T.b * 0.6 * inside);
  } else if (uOverlay > 1.5) {
    float f = T.a;
    vec3 fc = f < 0.333 ? mix(vec3(0.75, 0.12, 0.08), vec3(0.95, 0.75, 0.25), f * 3.0) : mix(vec3(0.95, 0.75, 0.25), vec3(0.15, 0.7, 0.35), clamp((f - 0.333) * 1.5, 0.0, 1.0));
    col = mix(col, fc, 0.6 * inside * step(h, 0.3));
  }
  // 汛险图层（斜线）与正在被淹的河滩（浑水 + 波纹）
  vec4 Hz = texture2D(uHaz, uvT) * inside;
  if (uOverlay > 3.5) {
    // 五行图层：青木 赤火 黄土 白金 黑水
    vec4 Wx = texture2D(uWx, uvT) * inside;
    vec2 g0 = abs(fract(tp) - 0.5);
    vec3 wc = pow(Wx.rgb, vec3(2.2)) * 1.25;
    float edge = smoothstep(0.42, 0.5, max(g0.x, g0.y));
    col = mix(col * 0.55, wc, Wx.a * 0.9) * (1.0 - edge * 0.25 * Wx.a);
  } else if (uOverlay > 2.5) {
    float hatch = step(0.5, fract((tp.x + tp.y) * 2.0));
    col = mix(col, mix(vec3(0.1, 0.35, 0.95), vec3(0.03, 0.15, 0.6), hatch), Hz.g * 0.72);
  }
  // 放置预览：这座建筑让周边风水升（绿）或降（红）
  if (uDelta > 0.5) {
    float dv = (Hz.b * 255.0 - 128.0) / 40.0 * inside;
    float stripe = 0.75 + 0.25 * step(0.5, fract((tp.x - tp.y) * 2.5 + uTime * 0.6));
    col = mix(col, dv > 0.0 ? vec3(0.15, 0.75, 0.3) : vec3(0.95, 0.2, 0.12), min(1.0, abs(dv) / 2.2) * 0.65 * stripe);
  }
  float fl = smoothstep(0.25, 0.6, Hz.r) * uFlood;
  if (fl > 0.0) {
    float rip = 0.5 + 0.5 * sin((tp.x * 2.3 + tp.y * 1.7) * 6.0 - uTime * 2.5 + tFbm(tp * 1.5) * 5.0);
    vec3 muddy = mix(vec3(0.2, 0.27, 0.26), vec3(0.32, 0.36, 0.32), rip);
    muddy += vec3(0.12, 0.14, 0.13) * smoothstep(0.9, 1.0, rip);
    col = mix(col, muddy, fl * 0.88);
  }
  // 网格
  vec2 g = abs(fract(tp) - 0.5);
  float line = smoothstep(0.465, 0.5, max(g.x, g.y));
  col = mix(col, col * 0.62, line * uGrid * inside * step(h, 0.15) * 0.8);
  // 放置预览
  vec4 P = texture2D(uPreview, uvT) * inside;
  float pulse = 0.85 + 0.15 * sin(uTime * 5.0);
  float border = smoothstep(0.38, 0.48, max(g.x, g.y));
  col = mix(col, vec3(0.35, 0.95, 0.45), P.r * (0.35 + 0.4 * border) * pulse);
  col = mix(col, vec3(1.0, 0.22, 0.15), P.g * (0.45 + 0.4 * border) * pulse);
  col = mix(col, vec3(1.0, 0.95, 0.75), P.b * (0.18 + 0.5 * border));
  // 地图以外：降低饱和度与亮度
  float lum = dot(col, vec3(0.3, 0.59, 0.11));
  col = mix(mix(vec3(lum), col, 0.8), col, inside);
  diffuseColor.rgb = brushPaint(col, vWPos.xz * 1.3);
}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (uAnno > 0.5) roughnessFactor = gAnnoR;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (uAnno > 0.5) normal = annoBump(normal, gAnnoH, 0.035);');
    };
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
  }

  // ---------- 河水 ----------
  buildWater() {
    const S = this.size;
    this.wu = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uHeight: { value: null }, uExt: { value: S },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
      uSky: { value: new THREE.Color(0.6, 0.7, 0.8) }, uLight: { value: 1 }, uPaint: { value: 1 },
      uHorizon: { value: new THREE.Color(0.7, 0.75, 0.8) }, uZenith: { value: new THREE.Color(0.3, 0.45, 0.7) }, uAnno: ANNO,
    }]);
    this.wu.uHeight.value = this.heightTex;
    this.wu.uAnno = ANNO;   // merge 会复制 uniform，开关要接回共享的那一个
    const mat = new THREE.ShaderMaterial({
      uniforms: this.wu, transparent: true, depthWrite: false, fog: true,
      vertexShader: /* glsl */`
        #include <fog_pars_vertex>
        varying vec3 vW;
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        #include <fog_pars_fragment>
        uniform float uTime, uExt, uLight, uPaint, uAnno; uniform sampler2D uHeight;
        uniform vec3 uSunDir, uSunCol, uSky, uHorizon, uZenith;
        varying vec3 vW;
        ${NOISE_GLSL}
        void main(){
          vec2 uv = (vW.xz + uExt * 0.5) / uExt;
          float th = texture2D(uHeight, uv).r * 4.0 - 1.0;
          float depth = vW.y - th;
          if (depth < -0.01) discard;
          vec2 p = vW.xz; float t = uTime;
          vec2 flow = vec2(0.0, -t * 0.35);
          float n = tFbm(p * vec2(1.6, 0.7) + flow);
          if (uAnno > 0.5) {
            // 精绘水面：四组方向波 + 细碎涟漪，菲涅尔反射天色，深度吸收，岸边碎沫
            vec2 gw = vec2(0.0);
            gw += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 3.1 + t * 1.6 + n * 2.0) * 0.08;
            gw += vec2(-0.5, 0.85) * cos(dot(p, vec2(-0.5, 0.85)) * 4.7 + t * 2.1) * 0.06;
            gw += vec2(0.2, -0.98) * cos(dot(p, vec2(0.2, -0.98)) * 7.3 + t * 2.9 + n * 3.0) * 0.045;
            gw += vec2(0.95, -0.3) * cos(dot(p, vec2(0.95, -0.3)) * 11.0 - t * 3.4) * 0.03;
            vec2 rp = p * 7.0 + flow * 3.0;
            vec3 nA = normalize(vec3(-gw.x + (tNoise(rp) - 0.5) * 0.1, 1.0, -gw.y + (tNoise(rp + 7.0) - 0.5) * 0.1));
            vec3 Va = normalize(cameraPosition - vW);
            float fr = 0.02 + 0.98 * pow(1.0 - max(dot(nA, Va), 0.0), 5.0);
            vec3 Rr = reflect(-Va, nA);
            vec3 skyR = mix(uHorizon, uZenith, smoothstep(0.0, 1.0, Rr.y) * 0.45);
            float dk = 1.0 - exp(-depth * 8.0);
            vec3 body = mix(vec3(0.05, 0.13, 0.10), vec3(0.012, 0.042, 0.04), dk) * uLight;
            body += vec3(0.01, 0.04, 0.03) * max(dot(nA, uSunDir), 0.0) * (1.0 - dk) * uLight;
            vec3 ca = mix(body, skyR * 0.6, min(1.0, fr + 0.05));
            ca *= 0.92 + 0.16 * smoothstep(-0.06, 0.06, gw.x + gw.y);   // 波峰亮、波谷暗
            vec3 Ha = normalize(uSunDir + Va);
            float sp = max(dot(nA, Ha), 0.0);
            ca += uSunCol * (pow(sp, 700.0) * 7.0 + pow(sp, 70.0) * 0.2);
            float fn = tNoise(p * 6.0 + vec2(t * 0.3, -t * 0.5)) * 0.6 + tNoise(p * 15.0 - t * 0.7) * 0.4;
            float foamA = smoothstep(0.08, 0.0, depth + (fn - 0.5) * 0.06) * smoothstep(0.3, 0.65, fn + 0.25);
            float streak = smoothstep(0.7, 0.9, tNoise(vec2(p.x * 2.0, p.y * 0.25 + t * 0.35) * 3.0)) * smoothstep(0.05, 0.3, depth);
            ca = mix(ca, vec3(0.88, 0.92, 0.92) * max(uLight, 0.3), clamp(foamA * 0.9 + streak * 0.03, 0.0, 1.0));
            gl_FragColor = vec4(ca, max(mix(0.4, 0.98, smoothstep(0.0, 0.25, depth)), foamA));
            #include <fog_fragment>
            return;
          }
          vec3 nrm = normalize(vec3(
            0.07 * cos(p.x * 1.7 + t * 1.1 + n * 4.0) + 0.04 * cos((p.x + p.y) * 3.1 + t * 1.9),
            1.0,
            0.07 * cos(p.y * 1.3 - t * 1.4 + n * 3.0) + 0.04 * cos((p.x - p.y) * 2.6 + t * 1.6)));
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(dot(nrm, V), 0.0), 3.0);
          vec3 shallow = vec3(0.18, 0.42, 0.40), deep = vec3(0.03, 0.13, 0.18);
          vec3 col = mix(shallow, deep, smoothstep(0.0, 0.55, depth)) * uLight;
          col += vec3(0.04, 0.06, 0.05) * smoothstep(0.55, 0.8, n) * uLight;
          col = mix(col, uSky, clamp(fres * 0.7 + 0.08, 0.0, 1.0));
          vec3 H = normalize(uSunDir + V);
          col += uSunCol * pow(max(dot(nrm, H), 0.0), 140.0) * 2.5;
          float foamBand = 0.5 + 0.5 * sin(depth * 55.0 - t * 2.2 + n * 6.0);
          float foam = smoothstep(0.11, 0.0, depth) * (0.55 + 0.45 * foamBand);
          col = mix(col, vec3(0.85, 0.9, 0.9) * max(uLight, 0.25), foam * 0.75);
          float wl = sin((p.y * 6.5 + sin(p.x * 2.1 + t * 0.5) * 0.7 + tNoise(p * 1.3) * 1.4 - t * 0.7) * 3.14159);
          float wl2 = sin((p.y * 4.3 - p.x * 1.1 + sin(p.x * 3.3 - t * 0.4) * 0.5 - t * 0.45) * 3.14159);
          float lines = max(smoothstep(0.86, 0.99, wl), smoothstep(0.9, 0.995, wl2) * 0.6) * smoothstep(0.02, 0.2, depth) * uPaint;
          col = mix(col, col * 0.5 + vec3(0.01, 0.05, 0.07) * uLight, lines * 0.55);
          col = mix(col, col * vec3(0.85, 1.05, 1.0) + vec3(0.02, 0.05, 0.03) * uLight, uPaint * 0.5);
          float alpha = mix(0.5, 0.93, smoothstep(0.0, 0.45, depth));
          gl_FragColor = vec4(col, max(alpha, foam * 0.9));
          #include <fog_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(S, S, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = WATER_Y;
    this.water.renderOrder = 2;
    this.scene.add(this.water);
  }

  // ---------- 天空 ----------
  buildSky() {
    this.su = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() },
      uTime: { value: 0 }, uNight: { value: 0 }, uPaint: { value: 1 },
      uPaper: { value: new THREE.Color(0.92, 0.88, 0.79) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.su, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform vec3 uSunDir, uZenith, uHorizon, uSunCol, uPaper; uniform float uTime, uNight, uPaint;
        varying vec3 vDir;
        ${NOISE_GLSL}
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uZenith, smoothstep(-0.02, 0.55, h));
          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunCol * (pow(sd, 900.0) * 6.0 + pow(sd, 10.0) * 0.22) * (1.0 - uNight);
          vec3 md = -uSunDir; float mdot = max(dot(d, md), 0.0);
          col += vec3(0.8, 0.85, 1.0) * pow(mdot, 1600.0) * 3.0 * uNight;
          vec2 cp = d.xz / max(h, 0.06) * 0.9 + vec2(uTime * 0.006, uTime * 0.002);
          float c = smoothstep(0.52, 0.78, tFbm(cp));
          vec3 cloud = mix(uHorizon * 1.15, vec3(1.0), 0.45) * (1.0 - uNight * 0.85);
          col = mix(col, cloud, c * smoothstep(0.02, 0.25, h) * 0.65);
          vec2 sp = floor(d.xz / max(h, 0.15) * 160.0);
          float star = step(0.9975, tHash(sp)) * uNight * smoothstep(0.08, 0.4, h) * (1.0 - c);
          col += vec3(star) * 1.4;
          if (uPaint > 0.5) {
            // 画意模式输出的是显示空间颜色，后期合成时直接采用
            vec3 paper = mix(uPaper, vec3(0.12, 0.14, 0.2), uNight * 0.85);
            vec3 pc = mix(paper, paper * vec3(0.9, 0.95, 1.02), smoothstep(0.05, 0.8, h));
            pc = mix(pc, pc * vec3(1.03, 0.92, 0.82), (1.0 - uNight) * pow(max(dot(d, uSunDir), 0.0), 6.0) * 0.5);
            float sunDisk = smoothstep(0.9982, 0.9987, dot(d, uSunDir)) * (1.0 - uNight) * step(-0.03, uSunDir.y);
            pc = mix(pc, vec3(0.78, 0.22, 0.13), sunDisk * 0.92);
            pc = mix(pc, vec3(0.92, 0.9, 0.82), smoothstep(0.9992, 0.9995, dot(d, -uSunDir)) * uNight);
            float cl = smoothstep(0.5, 0.82, tFbm(d.xz / max(h, 0.08) * vec2(0.45, 1.3) + vec2(uTime * 0.004, 0.0)));
            pc = mix(pc, pc * 0.88, cl * smoothstep(0.03, 0.3, h));
            float az = atan(d.z, d.x);
            for (int k = 0; k < 3; k++) {
              float fk = float(k);
              vec2 rp = vec2(cos(az), sin(az)) * (2.2 + fk * 1.7) + fk * 7.3;
              float rg = tFbm(rp) * 0.7 + tFbm(rp * 3.1) * 0.3;
              float hk = 0.012 + (0.17 - fk * 0.045) * pow(rg, 1.7);
              float m = smoothstep(hk + 0.002, hk - 0.002, h);
              vec3 mc = mix(vec3(0.14, 0.17, 0.19), paper, 0.72 - fk * 0.24);
              mc = mix(mc, mix(vec3(0.16, 0.3, 0.3), paper, 0.6 - fk * 0.15), 0.35);
              mc = mix(mc, paper, smoothstep(hk - 0.004, hk - 0.11, h) * 0.9);
              pc = mix(pc, mc, m);
            }
            pc = mix(pc, paper, smoothstep(0.004, -0.04, h));
            pc += vec3(star) * 0.8;
            col = pc;
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), mat);
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
  }

  // ---------- 树木：国画枝干 + 着色器叶团（见 trees.js） ----------
  buildTrees() { this.forest = new Forest(this.scene, this.world, treeVariants()); }
  updateTrees() { this.forest.update(); }

  get paint() { return this.style === 'ink'; }
  set paint(v) { this.style = v ? 'ink' : 'plain'; }

  // 建筑肖像：用同一套模型渲染成工具栏图标（独立的小渲染器，带色调映射）
  thumbnails(list) {
    const size = 112;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(size, size);
    r.setPixelRatio(1);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.15;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xd8e4f0, 0x6a5232, 1.3));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(3, 5, 4); scene.add(sun);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    const out = {};
    for (const [key, type, level] of list) {
      const g = makeBuilding(type, level, BUILDINGS[type]?.size || 1);
      g.traverse(o => { if (o.userData?.piles) for (const l of Object.values(o.userData.piles)) l.forEach(m => { m.visible = true; }); });
      for (const l of Object.values(g.userData.piles || {})) l.slice(0, 3).forEach(m => { m.visible = true; });
      scene.add(g);
      const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2;
      const d = rad / Math.sin((30 * Math.PI) / 360) * 0.78;
      cam.position.set(c.x + d * 0.62, c.y + d * 0.55, c.z + d * 0.56);
      cam.lookAt(c);
      r.setClearColor(0x000000, 0);
      r.render(scene, cam);
      out[key] = r.domElement.toDataURL('image/png');
      scene.remove(g);
    }
    r.dispose();
    r.forceContextLoss?.();
    return out;
  }

  // ---------- 建筑 ----------
  houseFacing(b) {
    return { S: 0, E: Math.PI / 2, W: -Math.PI / 2, N: Math.PI }[this.world.houseFacing(b)];
  }

  // 教程标记：地上一圈光环 + 上下浮动的箭头
  setMarker(i, j, size = 1) {
    if (!this.marker) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 40), new THREE.MeshBasicMaterial({ color: 0xffc04a, transparent: true, opacity: 0.9, depthTest: false }));
      ring.rotation.x = -Math.PI / 2; ring.renderOrder = 30; g.add(ring);
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const x = cv.getContext('2d');
      x.fillStyle = '#c4462f'; x.beginPath(); x.moveTo(64, 120); x.lineTo(20, 60); x.lineTo(48, 60); x.lineTo(48, 8); x.lineTo(80, 8); x.lineTo(80, 60); x.lineTo(108, 60); x.closePath(); x.fill();
      x.strokeStyle = '#fbefe0'; x.lineWidth = 6; x.stroke();
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const arrow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      arrow.scale.setScalar(0.6); arrow.renderOrder = 31; g.add(arrow);
      g.userData = { ring, arrow };
      this.scene.add(g);
      this.marker = g;
    }
    const m = this.marker;
    m.visible = true;
    m.position.set(i + size / 2 - N / 2, 0.05, j + size / 2 - N / 2);
    m.userData.ring.scale.setScalar(Math.max(1, size * 0.9));
    m.userData.size = size;
  }
  clearMarker() { if (this.marker) this.marker.visible = false; }

  // 放置预览：建筑对周边风水的增减（地面红绿着色）
  setFsDelta(cells) {
    const d = this.hazData;
    for (const k of this.deltaDirty || []) d[k * 4 + 2] = 128;
    this.deltaDirty = [];
    for (const [k, v] of cells || []) { d[k * 4 + 2] = Math.max(0, Math.min(255, Math.round(128 + v * 40))); this.deltaDirty.push(k); }
    this.tu.uDelta.value = cells && cells.length ? 1 : 0;
    this.hazTex.needsUpdate = true;
  }

  // ---------- 实例池：同款建筑的主体 / 远景版 / 灯窗各一个 InstancedMesh，一次画完 ----------
  pool(st) {
    this.pools ||= new Map();
    let p = this.pools.get(st.key);
    if (!p) {
      p = { key: st.key, role: st.role, geo: st.geo, mat: st.mat, owners: [], mesh: null, cap: 0 };
      this.pools.set(st.key, p);
    }
    if (p.owners.length >= p.cap) {   // 扩容：换一个更大的 InstancedMesh，拷贝已有矩阵
      const cap = Math.max(8, p.cap * 2), mesh = new THREE.InstancedMesh(p.geo, p.mat, cap);
      if (p.mesh) { mesh.instanceMatrix.array.set(p.mesh.instanceMatrix.array); this.scene.remove(p.mesh); p.mesh.dispose(); }
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.count = p.owners.length;
      this.scene.add(mesh);
      p.mesh = mesh; p.cap = cap;
    }
    return p;
  }
  claim(m) {
    m.slots = [];
    for (const st of m.group.userData.statics || []) {
      const p = this.pool(st), slot = { p, idx: p.owners.length, rel: st.rel, m };
      p.owners.push(slot); p.mesh.count = p.owners.length;
      m.slots.push(slot);
    }
    this.placeSlots(m);
  }
  placeSlots(m) {
    if (!m.slots?.length) return;
    m.group.updateMatrixWorld(true);
    const tmp = this.tmpM4 ||= new THREE.Matrix4();
    for (const s of m.slots) { tmp.multiplyMatrices(m.group.matrixWorld, s.rel); s.p.mesh.setMatrixAt(s.idx, tmp); s.p.mesh.instanceMatrix.needsUpdate = true; }
  }
  release(m) {
    for (const s of m.slots || []) {
      const p = s.p, last = p.owners.length - 1;
      if (s.idx !== last) {
        const moved = p.owners[last];
        p.mesh.instanceMatrix.array.copyWithin(s.idx * 16, last * 16, last * 16 + 16);
        p.owners[s.idx] = moved; moved.idx = s.idx;
      }
      p.owners.pop(); p.mesh.count = p.owners.length; p.mesh.instanceMatrix.needsUpdate = true;
    }
    m.slots = [];
  }
  // 远近切换：镜头拉远时，有远景版的建筑整池换成远景版
  syncPools(far) {
    if (this.poolFar === far || !this.pools) return;
    this.poolFar = far;
    for (const p of this.pools.values()) {
      const hasLod = p.owners[0]?.m.group.userData.hasLod;
      if (p.role === 'main') p.mesh.visible = !(far && hasLod);
      if (p.role === 'lod') p.mesh.visible = far;
    }
  }

  addBuilding(b, animate = false) {
    const old = this.buildingMeshes.get(b.id);
    if (old) { this.scene.remove(old.group); this.release(old); }
    const g = makeBuilding(b.type === 'house' && b.elite && !b.level ? 'manor' : b.type, b.level || 0, b.size, { instanced: true });   // 空的宅邸地用自己的模型
    const cx = b.i + b.size / 2, cz = b.j + b.size / 2;
    g.position.set(cx - N / 2, Math.max(-0.02, this.world.heightAt(cx, cz)), cz - N / 2);
    if (b.type === 'house') g.rotation.y = this.houseFacing(b);
    if (b.type === 'dock' || b.type === 'fishery') g.rotation.y = this.waterFacing(b);
    // 工位上的工人（人数随在岗比例显示）
    g.userData.workers = (g.userData.spots || []).map((sp, k) => {
      const w = makeWalker(sp.act);
      w.position.set(sp.x, 0, sp.z);
      w.rotation.y = sp.ry;
      w.visible = false;
      w.userData.act = sp.act; w.userData.phase = k * 1.7 + b.id;
      w.traverse(o => { if (o.isMesh) o.castShadow = false; });
      g.add(w);
      return w;
    });
    // 头顶状态印章
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    icon.visible = false; icon.renderOrder = 5;
    icon.userData.h = { house: 0.8, farm: 0.75, temple: 1.45, teahouse: 1.45, firehouse: 1.0, repair: 0.75, levee: 0.5, ruin: 0.5, well: 0.8, garden: 0.7 }[b.type] ?? 1.2;
    g.add(icon);
    g.userData.icon = icon;
    this.scene.add(g);
    // 新建与升级都从小到大“长”出来
    const rec = { group: g, born: this.time - (animate ? 0.1 : 0), b };
    this.buildingMeshes.set(b.id, rec);
    this.claim(rec);
    this.poolFar = null;
    g.scale.setScalar(0.01);
    if (b.type === 'farm' || b.type === 'mulberry') this.updateTiles();
  }

  rebuildAll() {
    for (const m of this.buildingMeshes.values()) { this.scene.remove(m.group); this.release(m); }
    this.buildingMeshes.clear();
    for (const g of this.walkerMeshes.values()) this.scene.remove(g);
    this.walkerMeshes.clear();
    for (const b of this.world.buildings.values()) this.addBuilding(b);
    this.updateTiles();
    this.updateTrees();
  }

  reorientHouses() {
    for (const { group, b } of this.buildingMeshes.values()) if (b.type === 'house') group.rotation.y = this.houseFacing(b);
  }

  removeBuilding(b) {
    const m = this.buildingMeshes.get(b.id);
    if (m) { this.scene.remove(m.group); this.release(m); }
    this.buildingMeshes.delete(b.id);
    if (b.type === 'farm' || b.type === 'mulberry') this.updateTiles();
  }

  setGhost(type, i, j, valid) {
    if (!type) { if (this.ghost) this.ghost.visible = false; return; }
    let gh = this.ghostCache.get(type);
    if (!gh) {
      const src = makeBuilding(type, type === 'house' ? 0 : 0);
      const mat = new THREE.MeshStandardMaterial({ color: 0x9fffb0, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.6 });
      src.traverse(o => { if (o.isMesh) { if (o.userData.sprite) o.visible = false; o.material = mat; o.castShadow = false; } });
      src.userData.mat = mat;
      gh = src;
      this.ghostCache.set(type, gh);
      this.scene.add(gh);
    }
    if (this.ghost && this.ghost !== gh) this.ghost.visible = false;
    this.ghost = gh;
    const size = BUILDINGS[type]?.size || 1;
    const cx = i + size / 2, cz = j + size / 2;
    gh.position.set(cx - N / 2, 0.01, cz - N / 2);
    gh.userData.mat.color.set(valid ? 0x9fffb0 : 0xff7766);
    gh.visible = true;
  }

  // ---------- 后期：SSAO + 国画合成（见 post.js） ----------
  buildPost() {
    this.post = new Post(this.renderer, this.camera, N / 2);
    this.pu = this.post.u;
  }

  resize(w, h) {
    this.w = w; this.h = h;
    this.renderer.setSize(w, h, false);
    const pr = this.renderer.getPixelRatio();
    this.post.setSize(Math.floor(w * pr), Math.floor(h * pr), pr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- 画质 ----------
  setQuality(q) {
    this.quality = q;
    const pr = { high: this.dpr, mid: Math.min(this.dpr, 1), low: 0.7, auto: Math.min(this.dpr, 1.5) }[q];
    this.post.setSamples(q === 'low' ? 0 : q === 'mid' ? 2 : 4);
    this.post.ao = q !== 'low';
    this.setScale(pr);
  }
  setScale(pr) {
    pr = Math.round(Math.max(0.6, Math.min(this.dpr, pr)) * 100) / 100;
    if (Math.abs(pr - this.renderer.getPixelRatio()) < 0.01) return;
    this.renderer.setPixelRatio(pr);
    if (this.w) this.resize(this.w, this.h);
  }
  // 每秒统计一次平均帧时间；自动档太慢就降分辨率，连续几秒有余量再升回去
  measure(dt) {
    if (dt > 1.5) return; // 切到后台回来那一帧不算
    this.ftAcc += dt; this.ftN++;
    if (this.ftAcc < 1) return;
    const avg = this.ftAcc / this.ftN;
    this.fps = Math.round(1 / avg);
    this.ftAcc = 0; this.ftN = 0;
    if (this.quality !== 'auto') return;
    const pr = this.renderer.getPixelRatio();
    if (avg > 1 / 45) { this.fastSecs = 0; this.setScale(pr - (avg > 1 / 25 ? 0.2 : 0.1)); }
    else if (avg < 1 / 56 && ++this.fastSecs >= 4) { this.fastSecs = 0; this.setScale(pr + 0.1); }
    if (avg > 1 / 30 && this.renderer.getPixelRatio() <= 0.6) this.post.setSamples(0);
  }

  // ---------- 昼夜 ----------
  updateLighting(target, dist) {
    const a = (this.dayTime - 0.25) * Math.PI * 2;
    const sunDir = new THREE.Vector3(Math.cos(a) * 0.8, Math.sin(a), 0.45 + 0.25 * Math.cos(a)).normalize();
    const e = Math.sin(a);
    const dayK = sstep(-0.12, 0.3, e);
    const duskK = sstep(0.4, 0.0, Math.abs(e + 0.05));
    const nightK = 1 - sstep(-0.18, 0.08, e);

    const sunCol = mixC(lin(0xff8a4a), lin(0xfff1dc), sstep(0.02, 0.45, e));
    const isSun = e > -0.02;
    const lightDir = isSun ? sunDir : sunDir.clone().multiplyScalar(-1);
    this.sun.color.copy(isSun ? sunCol : lin(0x8fa6e8));
    this.sun.intensity = isSun ? 2.7 * sstep(-0.02, 0.18, e) : 0.95 * sstep(0.02, 0.25, -e);
    this.hemi.color.copy(mixC(lin(0x41598c), lin(0xa9bcd6), dayK));
    this.hemi.groundColor.copy(mixC(lin(0x1c1a20), lin(0x5a4a30), dayK));
    this.hemi.intensity = 0.8 + 0.3 * dayK;
    this.pu.uExposure.value = 1.0 + 0.35 * (1 - dayK);

    let zenith = mixC(lin(0x060a1a), lin(0x3f78c4), dayK);
    let horizon = mixC(lin(0x121a2e), lin(0xc4d3dc), dayK);
    horizon = mixC(horizon, lin(0xf2955a), duskK * 0.8);
    zenith = mixC(zenith, lin(0x4a4a7a), duskK * 0.4);
    const anno = this.style === 'anno';
    if (anno) {
      // 纪元式：暖阳更强、天光走环境贴图（半球光只补一点）、曝光略收
      this.sun.color.lerp(lin(0xffdcb0), 0.3 * dayK);
      this.sun.intensity *= 1.3;
      this.hemi.intensity *= 0.6;
      this.scene.environmentIntensity = 0.15 + 0.45 * dayK;
      this.pu.uExposure.value = 0.92 + 0.4 * (1 - dayK);
      zenith = mixC(zenith, lin(0x2f6fd0), dayK * 0.5);
      horizon = mixC(horizon, lin(0xd9e2e6), dayK * (1 - duskK) * 0.5);
    }
    this.scene.fog.near = anno ? 90 : 50; this.scene.fog.far = anno ? 320 : 175;
    this.pu.uHaze.value.copy(horizon).lerp(sunCol, 0.15 * dayK);
    this.wu.uHorizon.value.copy(horizon); this.wu.uZenith.value.copy(zenith);
    this.su.uSunDir.value.copy(sunDir);
    this.su.uZenith.value.copy(zenith);
    this.su.uHorizon.value.copy(horizon);
    this.su.uSunCol.value.copy(sunCol);
    this.su.uNight.value = nightK;
    this.scene.fog.color.copy(this.paint ? mixC(new THREE.Color(1.1, 0.8, 0.5), lin(0x141a2a), nightK) : horizon);

    this.wu.uSunDir.value.copy(lightDir);
    this.wu.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / 2.7);
    this.wu.uSky.value.copy(mixC(horizon, zenith, 0.4));
    this.wu.uLight.value = 0.3 + 0.7 * dayK;

    for (const m of glowMats) m.emissiveIntensity = 0.1 + 1.7 * nightK;
    FU.uSunDir.value.copy(lightDir);
    FU.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / Math.PI);
    FU.uAmb.value.copy(this.hemi.color).lerp(this.hemi.groundColor, 0.35).multiplyScalar(this.hemi.intensity / Math.PI * 1.15);
    FU.uNight.value = nightK;
    this.pu.uNight.value = nightK;
    this.nightK = nightK;

    this.updateEnv();
    this.pu.uFocus.value = dist;
    // 阴影相机跟随视点；精绘用 4096 阴影贴图、取景更紧
    this.coarse ??= !!window.matchMedia?.('(pointer: coarse)').matches;
    const want = anno && !this.coarse && this.quality !== 'low' && this.quality !== 'mid' ? 4096 : 2048;
    if (this.sun.shadow.mapSize.x !== want) { this.sun.shadow.mapSize.set(want, want); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    const ext = Math.min(36, Math.max(12, dist * (anno ? 0.75 : 0.85)));
    this.sun.position.copy(target).addScaledVector(lightDir, 60);
    this.sun.target.position.copy(target);
    if (Math.abs(ext - this.shadowExt) > 0.5) {
      const c = this.sun.shadow.camera;
      c.left = -ext; c.right = ext; c.top = ext; c.bottom = -ext; c.near = 1; c.far = 140;
      c.updateProjectionMatrix();
      this.shadowExt = ext;
    }
  }

  // 精绘：把天空着色器烘成环境贴图（PMREM），给建筑、地面做天光漫反射与高光；日色变了才重算
  updateEnv() {
    if (this.style !== 'anno') { if (this.scene.environment) { this.scene.environment = null; this.envKey = null; } return; }
    const key = Math.round(this.dayTime * 160) + (this.envSnow ? 1000 : 0);
    if (key === this.envKey && this.scene.environment) return;
    if (this.scene.environment && this.time - (this.envAt ?? -9) < 0.5) return;   // 快进时最多半秒重算一次
    this.envKey = key; this.envAt = this.time;
    if (!this.pmrem) {
      this.pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envScene = new THREE.Scene();
      this.envScene.add(new THREE.Mesh(this.sky.geometry, this.sky.material));
      // 下半球给一块草地色，地面反上来的光不至于发蓝
      this.envGround = new THREE.Mesh(new THREE.CircleGeometry(500, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2c3a1c }));
      this.envGround.position.y = -8; this.envScene.add(this.envGround);
    }
    this.envGround.material.color.setRGB(0.17, 0.23, 0.11).multiplyScalar(0.25 + 0.75 * (1 - this.pu.uNight.value));
    const old = this.envRT, z0 = this.su.uZenith.value.clone();
    this.su.uZenith.value.lerp(this.su.uHorizon.value, 0.55);
    this.envRT = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 1000);
    this.su.uZenith.value.copy(z0);
    this.scene.environment = this.envRT.texture;
    old?.dispose();
  }

  // ---------- 每帧 ----------
  pick(ndcX, ndcY) {
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.ground, p)) return null;
    return { i: Math.floor(p.x + N / 2), j: Math.floor(p.z + N / 2), x: p.x, z: p.z };
  }

  render(dt, rig) {
    this.frameDt = dt;
    this.time += dt;
    if (this.dayCycle) this.dayTime = this.sim.dayTime;   // 昼夜跟着模拟里的作息走
    // 季节：雪与秋色跟着月份走
    const look = this.seasonOverride || seasonLook(this.sim.t);
    SEASON.uSnow.value = look.snow; SEASON.uAutumn.value = look.autumn;
    FU.uSnow.value = look.snow; FU.uAutumn.value = look.autumn;
    this.tu.uTime.value = this.time;
    FU.uTime.value = this.time;
    this.wu.uTime.value = this.time;
    this.su.uTime.value = this.time;
    this.pu.uTime.value = this.time;
    this.pu.uInk.value = this.ink ? 1 : 0;
    this.pu.uPaint.value = this.paint ? 1 : 0;
    this.pu.uOil.value = this.style === 'oil' ? 1 : 0;
    this.pu.uAnno.value = ANNO.value = this.style === 'anno' ? 1 : 0;
    BRUSH.value = { oil: 1, ink: 0.35, plain: 0, anno: 0 }[this.style];
    this.su.uPaint.value = this.paint ? 1 : 0;
    this.wu.uPaint.value = this.paint ? 1 : 0;
    this.updateLighting(rig.target, rig.dist);
    this.sky.position.copy(this.camera.position);

    this.nearView = rig.dist < 22;
    this.syncPools(rig.dist > 26);
    // 建筑生长动画、农作物
    for (const m of this.buildingMeshes.values()) {
      const age = this.time - m.born;
      const s = age >= 0.45 ? 1 : easeOutBack(age / 0.45);
      const sc = Math.max(0.01, s);
      if (m.group.scale.x !== sc || !m.placed) { m.group.scale.setScalar(sc); this.placeSlots(m); m.placed = true; }
      this.syncBuilding(m);
      if (m.b.type === 'farm') {
        const gr = m.b.growth || 0;
        m.group.userData.crops.scale.set(1, 0.12 + 0.88 * gr, 1);
        m.group.userData.cropMat.color.setRGB(0.22 + 0.5 * gr * gr, 0.36 + 0.14 * gr, 0.12 - 0.02 * gr);
      }
      if (m.b.type === 'paddy') {   // 稻：青绿 → 金黄
        const gr = m.b.growth || 0;
        m.group.userData.crops.scale.set(1, 0.15 + 0.85 * gr, 1);
        m.group.userData.cropMat.color.setRGB(0.28 + 0.5 * gr * gr, 0.5 + 0.12 * gr, 0.18 - 0.08 * gr);
      }
      if (m.b.type === 'wheatfield') {   // 麦：青 → 麦黄
        const gr = m.b.growth || 0;
        m.group.userData.crops.scale.set(1, 0.12 + 0.88 * gr, 1);
        m.group.userData.cropMat.color.setRGB(0.3 + 0.55 * gr * gr, 0.48 + 0.2 * gr * gr, 0.18 + 0.05 * gr);
      }
      if (m.b.type === 'meadow') {
        const gr = m.b.growth || 0;
        m.group.userData.crops.scale.set(1, 0.2 + 0.8 * gr, 1);
        m.group.userData.cropMat.color.setRGB(0.4 + 0.35 * gr * gr, 0.55 + 0.1 * gr, 0.24 - 0.04 * gr);
      }
    }
    this.syncWalkers();

    this.tu.uFlood.value += ((this.sim.flood ? 1 : 0) - this.tu.uFlood.value) * Math.min(1, dt * 1.5);
    this.flow.update(this.time);
    if (this.marker && this.marker.visible) {
      const s = this.marker.userData.size || 1;
      this.marker.userData.arrow.position.y = 0.9 + s * 0.3 + Math.abs(Math.sin(this.time * 3)) * 0.25;
      this.marker.userData.ring.material.opacity = 0.55 + 0.4 * Math.sin(this.time * 4);
    }
    if ((this.frameNo = (this.frameNo || 0) + 1) % (this.quality === 'low' ? 6 : 3) === 1) this.renderer.shadowMap.needsUpdate = true;
    this.post.render(this.scene);
  }

  // ---------- 货堆、工人、状态印章 ----------
  pileCounts(b) {
    const c = (v, per) => Math.ceil(Math.max(0, v - 0.01) / per);
    switch (b.type) {
      case 'granary': return { rice: c(b.rice || 0, 60), wheat: c(b.wheat || 0, 60), food: c(b.food, 100), fish: c(b.fish, 15), meat: c(b.meat, 20), milk: c(b.milk, 15), egg: c(b.egg, 20) };
      case 'warehouse': return { pottery: c(b.goods.pottery, 25), silk: c(b.goods.silk, 25), tea: c(b.goods.tea, 15), lacquer: c(b.goods.lacquer, 10), wood: c(b.goods.wood || 0, 20), cloth: c(b.goods.cloth || 0, 10), iron: c(b.goods.iron || 0, 10), wine: c(b.goods.wine || 0, 12), stone: c(b.goods.stone || 0, 20), tools: c(b.goods.tools || 0, 10) };
      case 'mine': return { ore: b.growth >= 1 ? 99 : Math.floor(b.growth * 6) };
      case 'quarry': return { stone: b.growth >= 1 ? 99 : Math.floor(b.growth * 6) };
      case 'dock': { const n = Object.values(b.out).reduce((a, v) => a + v, 0); return { pottery: c(n, 25), silk: c(n - 100, 25) }; }
      case 'herbs': return { herb: b.growth >= 1 ? 99 : Math.floor(b.growth * 4) };
      case 'smithy': return { ore: c(b.ore, 25), wood: c(b.wood, 8), iron: c(b.out, 4) };
      case 'brewery': return { grain: c(b.grain, 20), wine: c(b.out, 5) };
      case 'apothecary': return { herb: c(b.herb, 15) };
      case 'lumber': return { wood: b.growth >= 1 ? 99 : Math.floor(b.growth * 6) };
      case 'fishery': return { fish: b.growth >= 1 ? 99 : Math.floor(b.growth * 6) };
      case 'pasture': return { hay: c(b.feed, 15), milk: c(b.milk, 10), meat: c(b.meat, 20), wool: c(b.wool, 10) };
      case 'textile': return { wool: c(b.wool, 25), cloth: c(b.out, 5) };
      case 'pigsty': return { feed: c(b.feed, 12), meat: c(b.meat, 15) };
      case 'coop': return { egg: c(b.egg, 10), feed: c(b.feed, 12) };
      case 'meadow': return { hay: b.growth >= 1 ? 99 : 0 };
      case 'teagarden': return { tea: b.growth >= 1 ? 99 : Math.floor(b.growth * 4) };
      case 'grove': return { sap: b.growth >= 1 ? 99 : Math.floor(b.growth * 4) };
      case 'lacquer': return { sap: c(b.sap, 30), lacquer: c(b.out, 7), wood: c(b.wood, 8) };
      case 'market': { const o = {}; for (const g in b.stock) o[g] = c(b.stock[g], g === 'food' ? 60 : 10); return o; }
      case 'toolsmith': return { tools: c(b.out, 4), iron: c(b.iron, 6), wood: c(b.wood, 6) };
      case 'stable': return { hay: c(b.feed, 15) };
      case 'kiln': return { pottery: c(b.out, 10) };
      case 'silk': return { cocoon: c(b.cocoon, 30), silk: c(b.out, 7) };
      case 'farm': case 'mulberry': case 'paddy': case 'wheatfield': return { harvest: b.growth >= 1 ? 99 : 0 };
    }
    return {};
  }

  iconTexture(text) {
    this.iconTex ||= new Map();
    if (this.iconTex.has(text)) return this.iconTex.get(text);
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const x = cv.getContext('2d');
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    const font = `${text.length > 1 ? 40 : 66}px "ZCOOL XiaoWei", "Noto Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", "Songti SC", sans-serif`;
    const draw = () => {
    x.clearRect(0, 0, 128, 128);
    const good = text === '升';
    x.fillStyle = good ? '#2f7a52' : '#b8322a';
    x.beginPath(); x.roundRect ? x.roundRect(8, 8, 112, 112, 18) : x.rect(8, 8, 112, 112); x.fill();
    x.strokeStyle = 'rgba(255,240,225,0.85)'; x.lineWidth = 5;
    x.beginPath(); x.roundRect ? x.roundRect(18, 18, 92, 92, 10) : x.rect(18, 18, 92, 92); x.stroke();
    x.fillStyle = '#fff4e6';
    x.font = font;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    if (text.length > 1) { x.fillText(text[0], 64, 44); x.fillText(text[1], 64, 86); } else x.fillText(text, 64, 68);
    t.needsUpdate = true;
    };
    draw();
    // 网页字体按需加载：字形到位后重画一次
    if (document.fonts && document.fonts.load) document.fonts.load(font, text).then(draw).catch(() => {});
    this.iconTex.set(text, t);
    return t;
  }

  // 升级标记：2 级一面旗，3 级两面旗，插在建筑一角
  levelFlags(m) {
    const b = m.b, ud = m.group.userData, lv = b.lvl || 1;
    if (ud.lvlShown === lv) return;
    ud.lvlShown = lv;
    if (ud.flags) { m.group.remove(ud.flags); ud.flags = null; }
    if (lv < 2) return;
    const f = new THREE.Group(), e = b.size / 2 - 0.12;
    for (let k = 0; k < lv - 1; k++) {
      const flag = makeProp(k ? 'flag_gold' : 'flag_red');
      flag.position.set(e - k * 0.18, 0, e);
      f.add(flag);
    }
    m.group.add(f);
    ud.flags = f;
  }

  // ---------- 家禽家畜 ----------
  animateAnimals(m, list) {
    const b = m.b, dt = Math.min(0.1, this.frameDt || 0.016), show = this.nearView, run = this.sim.speed > 0;
    // 牧场、猪圈、禽舍：圈里显示的头数就是存栏数
    const shown = b.herd != null ? Math.min(list.length, Math.round(b.herd)) : list.length;
    for (let idx = 0; idx < list.length; idx++) {
      const a = list[idx], o = a.obj;
      o.visible = show && idx < shown;
      if (!o.visible) continue;
      const st = a.st ||= { tx: o.position.x, tz: o.position.z, wait: Math.random() * 3, ph: Math.random() * 6, lane: 0, dir: 1, mode: '' };
      const t = this.time + st.ph, legs = o.userData.legs, body = o.userData.body;
      const speed = ANIMAL_SPEED[a.kind] || 0.08;
      const bird = !legs.length;
      let bounds = a.bounds, walking = false;
      const pick = () => { st.tx = bounds[0] + Math.random() * (bounds[2] - bounds[0]); st.tz = bounds[1] + Math.random() * (bounds[3] - bounds[1]); };
      const step = (tx, tz) => {
        const dx = tx - o.position.x, dz = tz - o.position.z, d = Math.hypot(dx, dz);
        const mv = speed * dt;
        if (d <= mv) { o.position.x = tx; o.position.z = tz; return true; }
        o.position.x += dx / d * mv; o.position.z += dz / d * mv;
        let dr = Math.atan2(dx, dz) - o.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
        o.rotation.y += dr * Math.min(1, dt * 6);
        return false;
      };
      if (a.mode === 'plough') {
        // 耕种期：沿田垄来回犁地；其余时候在草棚边吃草
        const till = (b.growth || 0) < 0.35 && (b.staff || 0) > 0;
        if (o.userData.plough) o.userData.plough.visible = till;
        if (till && run) {
          if (st.mode !== 'till') { st.mode = 'till'; st.lane = 0; st.dir = 1; }
          const laneZ = bounds[1] + 0.05 + st.lane * 0.22, xmax = laneZ < -0.45 ? 0.3 : bounds[2];
          walking = true;
          if (step(st.dir > 0 ? xmax : bounds[0], laneZ)) { st.dir *= -1; st.lane = (st.lane + 1) % 11; }
        } else if (!till) {
          bounds = [0.45, -0.42, 1.25, -0.15];
          if (st.mode !== 'rest') { st.mode = 'rest'; st.wait = 0; pick(); }
        }
        if (till) { a.lastWalk = walking; this.poseAnimal(o, legs, body, t, walking, bird, false); continue; }
      }
      if (run) {
        if (st.wait > 0) st.wait -= dt;
        else {
          walking = true;
          if (step(st.tx, st.tz)) { st.wait = (a.mode === 'swim' ? 0.5 : 1) + Math.random() * 4; pick(); }
        }
      }
      this.poseAnimal(o, legs, body, t, walking, bird, a.mode === 'swim');
    }
  }
  // 腿前后摆（对角两条腿同相），停下时低头吃草 / 啄食；家禽走路一颠一颠，鸭子浮在水面上
  poseAnimal(o, legs, body, t, walking, bird, swim) {
    const f = bird ? 14 : 9;
    legs.forEach((l, i) => { l.rotation.x = walking ? Math.sin(t * f + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.45 : 0; });
    if (swim) { o.position.y = 0.012 + Math.sin(t * 2) * 0.003; body.rotation.x = 0; return; }
    if (bird) {
      o.position.y = walking ? Math.abs(Math.sin(t * f)) * 0.006 : 0;
      body.rotation.x = walking ? 0 : Math.max(0, Math.sin(t * 5)) * 0.7;
    } else body.rotation.x = walking ? Math.sin(t * f * 2) * 0.02 : 0.12 + Math.sin(t * 0.8) * 0.04;
  }

  syncBuilding(m) {
    const b = m.b, ud = m.group.userData;
    if (b.lvl) this.levelFlags(m);
    if (ud.animals) this.animateAnimals(m, ud.animals);
    if (ud.piles) {
      const counts = this.pileCounts(b);
      for (const key in ud.piles) { const n = counts[key] || 0; ud.piles[key].forEach((p, i) => { p.visible = i < n; }); }
    }
    if (ud.activeOnly) for (const o of ud.activeOnly) o.visible = !!b.active;
    if (ud.workers && ud.workers.length) {
      // 远景不画工人（看不清，省绘制）
      const n = !this.nearView || b.resting ? 0 : b.staff > 0 ? Math.max(1, Math.round((b.staff / b.need) * ud.workers.length)) : 0;
      const moving = !!b.active && this.sim.speed > 0;
      ud.workers.forEach((w, i) => {
        w.visible = i < n;
        if (!w.visible) return;
        const inner = w.userData.inner, t = this.time * (w.userData.act === 'hoe' || w.userData.act === 'dig' ? 3.2 : 2.4) + w.userData.phase;
        const act = w.userData.act;
        if (!moving) { inner.rotation.set(0, 0, 0); inner.position.y = 0; return; }
        if (act === 'hoe' || act === 'dig') inner.rotation.x = 0.25 + 0.3 * Math.max(0, Math.sin(t));
        else if (act === 'pick' || act === 'bow') inner.rotation.x = 0.15 + 0.2 * (0.5 + 0.5 * Math.sin(t * 0.6));
        else if (act === 'weave' || act === 'stoke') { inner.rotation.x = 0.12; inner.rotation.z = 0.08 * Math.sin(t * 2); }
        else if (act === 'carry' || act === 'serve') { inner.position.y = Math.abs(Math.sin(t * 2)) * 0.015; inner.rotation.y = 0.5 * Math.sin(t * 0.35); }
        else inner.rotation.x = 0.06 * Math.sin(t);
      });
    }
    if (b.burning && !ud.fire) {
      const f = new THREE.Group(), sz = b.size;
      for (let k = 0; k < 6 + sz * 3; k++) {
        const x = (Math.sin(k * 7.3) * 0.3) * sz, z = (Math.cos(k * 4.1) * 0.3) * sz;
        f.add(foliageSprite(6, 0.2 + 0.07 * sz, x, 0.2 + (k % 3) * 0.1, z, false, (k * 0.37) % 1));
      }
      for (let k = 0; k < 4; k++) f.add(foliageSprite(5, 0.26 * sz, 0, 0.7, 0, false, k / 4));
      // 火光：地面一圈橙红辉光
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.55 * sz, 24), new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03; f.add(glow);
      m.group.add(f);
      ud.fire = f;
    }
    if (ud.fire) ud.fire.visible = !!b.burning;
    const icon = ud.icon;
    if (icon) {
      const text = b.icon;
      if (text) {
        if (icon.userData.text !== text) { icon.material.map = this.iconTexture(text); icon.material.needsUpdate = true; icon.userData.text = text; }
        icon.visible = true;
        const sc = m.group.scale.x || 1;
        icon.position.set(0, icon.userData.h + Math.sin(this.time * 2.5 + b.id) * 0.03, 0);
        icon.scale.setScalar(0.3 / sc * Math.min(1, sc * 4));
      } else icon.visible = false;
    }
  }

  syncWalkers() {
    const seen = new Set();
    for (const wk of this.sim.walkers) {
      if (wk.dead) continue;
      seen.add(wk.id);
      let g = this.walkerMeshes.get(wk.id);
      if (!g) {
        if (wk.kind === 'boat') { g = new THREE.Group(); const inner = makeProp('boat'); g.add(inner); g.userData.inner = inner; }
        else g = makeWalker(wk.horse ? `${wk.kind}Horse` : wk.kind);   // 马够了，推车运工换马车
        this.scene.add(g); this.walkerMeshes.set(wk.id, g);
      }
      const p = this.sim.walkerPose(wk);
      // 走在石桥上：桥面高度
      const tk = Math.floor(p.z) * N + Math.floor(p.x);
      const h = wk.kind === 'boat' ? WATER_Y - 0.04 : this.world.isBridge(tk) ? 0.1 : Math.max(0.0, this.world.heightAt(p.x, p.z));
      const bob = Math.abs(Math.sin(this.time * 9 + wk.id)) * 0.02 * (this.sim.speed > 0 ? 1 : 0);
      g.position.set(p.x - N / 2, h, p.z - N / 2);
      g.userData.inner.position.y = bob;
      const ud = g.userData;
      // 远景：车前水牛的腿看不清，藏起来；路上的人和牲口也不投影
      const far = !this.nearView;
      if (ud.lodFar !== far) {
        ud.lodFar = far;
        g.traverse(o => { if (o.isMesh) o.castShadow = !far && !o.userData.noShadow; });
        for (const an of ud.animals || []) an.userData.legs.forEach(l => { l.visible = !far; });
      }
      // 拉车的水牛、商队的驴：走路时迈腿
      if (ud.animals && !far) {
        const walking = this.sim.speed > 0 && !(wk.phase === 'gone' && wk.depart > 7);
        for (const an of ud.animals) an.userData.legs.forEach((l, i) => { l.rotation.x = walking ? Math.sin(this.time * 8 + wk.id + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.4 : 0; });
      }
      if (ud.cargo) for (const k in ud.cargo) ud.cargo[k].visible = wk.carry > 0 && wk.good === k;
      if (ud.fill) {
        const L = wk.load || {};
        let dom = null, best = 0.5;
        for (const k in ud.fill) if ((L[k] || 0) > best) { best = L[k]; dom = k; }
        for (const k in ud.fill) ud.fill[k].forEach(f => { f.visible = k === dom; });
      }
      if (p.dx || p.dz) {
        const target = Math.atan2(p.dx, p.dz);
        let d = target - g.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        g.rotation.y += d * 0.3;
      }
    }
    for (const [id, g] of this.walkerMeshes) {
      if (!seen.has(id)) { this.scene.remove(g); this.walkerMeshes.delete(id); }
    }
  }
}

function easeOutBack(t) { const c1 = 1.7, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
