// 烘焙源头：地图树的 15 种树干（6 松、6 阔叶、3 柳）与叶团位置。只在导出资源时运行
import * as THREE from 'three';
import { mergeGeos } from './roofs.js';
import { mulberry32 } from '../../src/noise.js';

// ---------- 枝干 ----------
function taperTube(pts, r0, r1, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const seg = Math.max(4, pts.length * 2);
  const frames = curve.computeFrenetFrames(seg, false);
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    const n = frames.normals[i], b = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      pos.push(c.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r, c.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r, c.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r);
    }
  }
  const R = radial + 1;
  for (let i = 0; i < seg; i++) for (let j = 0; j < radial; j++) {
    const a = i * R + j, b = a + 1, c = a + R, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function makePine(rand) {
  const H = 0.95 + rand() * 0.4;
  const lean = rand() * Math.PI * 2, lk = 0.08 + rand() * 0.14;
  const trunkAt = t => V(Math.cos(lean) * lk * t * t + Math.sin(t * 5 + lean) * 0.025, H * t, Math.sin(lean) * lk * t * t + Math.cos(t * 4) * 0.02);
  const tubes = [taperTube([0, 0.25, 0.5, 0.75, 1].map(trunkAt), 0.05, 0.012)];
  const clusters = [];
  const n = 3 + Math.floor(rand() * 3);
  for (let k = 0; k < n; k++) {
    const t = 0.42 + (k / n) * 0.5 + rand() * 0.05;
    const base = trunkAt(t);
    const a = rand() * Math.PI * 2, L = (0.12 + rand() * 0.14) * (1.1 - t * 0.5);
    const mid = base.clone().add(V(Math.cos(a) * L * 0.5, 0.05, Math.sin(a) * L * 0.5));
    const end = base.clone().add(V(Math.cos(a) * L, 0.03 + rand() * 0.05, Math.sin(a) * L));
    tubes.push(taperTube([base, mid, end], 0.014, 0.005, 5));
    clusters.push({ p: end.clone().add(V(0, 0.03, 0)), s: (0.17 + rand() * 0.08) * (1.15 - t * 0.4), t: 1 });
    if (rand() < 0.6) clusters.push({ p: mid.clone().add(V(0, 0.05, 0)), s: 0.11 + rand() * 0.05, t: 1 });
  }
  clusters.push({ p: trunkAt(1).add(V(0, 0.03, 0)), s: 0.14 + rand() * 0.05, t: 1 });
  return { geo: mergeGeos(tubes), clusters, center: V(0, H * 0.75, 0) };
}

function makeBroad(rand) {
  const H = 0.42 + rand() * 0.18;
  const top = V((rand() - 0.5) * 0.06, H, (rand() - 0.5) * 0.06);
  const tubes = [taperTube([V(0, 0, 0), V(0.01, H * 0.5, -0.01), top], 0.045, 0.026)];
  const center = V(top.x, H + 0.24, top.z);
  const clusters = [];
  const nb = 2 + Math.floor(rand() * 2);
  for (let k = 0; k < nb; k++) {
    const a = (k / nb) * Math.PI * 2 + rand();
    const end = center.clone().add(V(Math.cos(a) * 0.17, 0.02 + rand() * 0.1, Math.sin(a) * 0.17));
    const mid = top.clone().lerp(end, 0.5).add(V(0, 0.03, 0));
    tubes.push(taperTube([top, mid, end], 0.022, 0.007, 5));
  }
  const nc = 7 + Math.floor(rand() * 3);
  for (let k = 0; k < nc; k++) {
    const a = rand() * Math.PI * 2, e = (rand() - 0.3) * 1.2;
    const d = V(Math.cos(a) * Math.cos(e) * 0.24, Math.sin(e) * 0.16, Math.sin(a) * Math.cos(e) * 0.24);
    clusters.push({ p: center.clone().add(d), s: 0.15 + rand() * 0.08, t: 0 });
  }
  clusters.push({ p: center.clone().add(V(0, 0.04, 0)), s: 0.22, t: 0 });
  return { geo: mergeGeos(tubes), clusters, center };
}

function makeWillow(rand) {
  const lean = rand() * Math.PI * 2;
  const top = V(Math.cos(lean) * 0.12, 0.55 + rand() * 0.1, Math.sin(lean) * 0.12);
  const tubes = [taperTube([V(0, 0, 0), V(Math.cos(lean) * 0.03, 0.25, Math.sin(lean) * 0.03), top], 0.045, 0.022)];
  const center = top.clone().add(V(0, 0.1, 0));
  const clusters = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + rand() * 0.5;
    const end = center.clone().add(V(Math.cos(a) * 0.2, 0.06, Math.sin(a) * 0.2));
    tubes.push(taperTube([top, top.clone().lerp(end, 0.5).add(V(0, 0.07, 0)), end], 0.016, 0.006, 5));
    clusters.push({ p: end.clone().add(V(0, -0.1, 0)), s: 0.2 + rand() * 0.06, t: 2 });
  }
  clusters.push({ p: center.clone().add(V(0, -0.05, 0)), s: 0.25, t: 2 });
  return { geo: mergeGeos(tubes), clusters, center };
}


export function makeTreeVariants() {
  const rand = mulberry32(4242), out = [];
  for (let k = 0; k < 6; k++) out.push({ kind: 'pine', ...makePine(rand) });
  for (let k = 0; k < 6; k++) out.push({ kind: 'broad', ...makeBroad(rand) });
  for (let k = 0; k < 3; k++) out.push({ kind: 'willow', ...makeWillow(rand) });
  return out;
}
