// 第三步：用 gltfpack（meshoptimizer）压缩几何：保留带名字的节点（货堆、腿、货物）和材质
// 用法：node tools/assets/compress.mjs [模型名...]
import { execFileSync } from 'node:child_process';
import { readdirSync, renameSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'models');
const bin = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'node_modules', '.bin', 'gltfpack');
const names = process.argv.slice(2).length ? process.argv.slice(2).map(n => `${n}.glb`) : readdirSync(dir).filter(f => f.endsWith('.glb'));
let before = 0, after = 0;
for (const f of names) {
  const p = join(dir, f), tmp = p + '.tmp.glb';
  before += statSync(p).size;
  execFileSync(bin, ['-i', p, '-o', tmp, '-cc', '-kn', '-km'], { stdio: 'pipe' });
  renameSync(tmp, p);
  after += statSync(p).size;
}
console.log(`${names.length} 个模型：${(before / 1048576).toFixed(2)} MB → ${(after / 1048576).toFixed(2)} MB`);
