// 第一步：把游戏里程序生成的 8 级民居导出成 JSON（几何 + 材质信息），交给 Blender 烘焙。
// 用法：node tools/blender/export_houses.mjs
// 只导出静态主体；院里的树（叶团）、动物不导，运行时照旧由代码生成；窗户、灯笼单独导出，保留夜里亮灯。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { makeBuilding, M } from '../../src/models.js';

const out = join(dirname(fileURLToPath(import.meta.url)), '.cache');
mkdirSync(out, { recursive: true });
const NAME = new Map(Object.entries(M).map(([k, m]) => [m, k]));

for (let level = 0; level <= 7; level++) {
  const g = makeBuilding('house', level, 1);
  g.updateMatrixWorld(true);
  const skip = new Set();
  for (const a of g.userData.animals || []) a.obj.traverse(o => skip.add(o));
  const parts = [];
  g.traverse(o => {
    if (!o.isMesh || skip.has(o) || o.userData.sprite || o.isInstancedMesh) return;
    const mat = o.material, key = NAME.get(mat) || 'anon';
    const geo = o.geometry.index ? o.geometry : o.geometry; // 合并后的几何可能有或没有索引
    const pos = geo.attributes.position, nrm = geo.attributes.normal, roof = geo.attributes.aRoof;
    const m4 = o.matrixWorld, n3 = new THREE.Matrix3().getNormalMatrix(m4);
    const v = new THREE.Vector3(), P = [], Nn = [], R = [];
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m4); P.push(+v.x.toFixed(5), +v.y.toFixed(5), +v.z.toFixed(5));
      if (nrm) { v.fromBufferAttribute(nrm, i).applyMatrix3(n3).normalize(); Nn.push(+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)); }
      if (roof) R.push(+roof.getX(i).toFixed(5), +roof.getY(i).toFixed(5));
    }
    const I = geo.index ? Array.from(geo.index.array) : [...Array(pos.count).keys()];
    const kind = mat.customProgramCacheKey && mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? String(mat.customProgramCacheKey()).replace('detail-', '') : 'plain';
    const glow = key === 'window' || key === 'lantern';
    parts.push({ key, kind, glow, color: [mat.color.r, mat.color.g, mat.color.b], rough: mat.roughness, metal: mat.metalness, side: mat.side, P, N: Nn, R: roof ? R : null, I });
  });
  writeFileSync(join(out, `house${level}.json`), JSON.stringify({ level, parts }));
  const tris = parts.reduce((a, p) => a + p.I.length / 3, 0);
  console.log(`house${level}: ${parts.length} 块（${parts.filter(p => p.glow).length} 块灯窗），${Math.round(tris)} 个三角形，材质 ${[...new Set(parts.map(p => p.key + ':' + p.kind))].join(' ')}`);
}
