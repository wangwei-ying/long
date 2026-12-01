// 打包：把 src/ 连同 three.js 打成一个内联模块，模型内嵌，输出不依赖外部站点的单页 dist/index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const result = await build({
  entryPoints: [join(root, 'src/main.js')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022',
  alias: { three: join(root, 'vendor/three.module.js') },   // three.js 也打进来：单页版不依赖任何外部站点
  legalComments: 'none',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

// 单页发布：把 assets/ 下的清单与模型内嵌成 data URL（网页版直接读 assets/ 文件）
function assetScript() {
  const map = {}, dir = join(root, 'assets');
  if (!existsSync(join(dir, 'manifest.json'))) return '';
  map['manifest.json'] = 'data:application/json;base64,' + readFileSync(join(dir, 'manifest.json')).toString('base64');
  // 单页版的模型去掉 meshopt 压缩：解压要用 WebAssembly，而预览页这类严格的内容安全策略不许运行 wasm
  const gltfpack = join(root, 'node_modules', '.bin', 'gltfpack'), tmp = join(tmpdir(), 'jiangshan-plain');
  let warned = false;
  mkdirSync(tmp, { recursive: true });
  for (const f of readdirSync(join(dir, 'models')).filter(f => f.endsWith('.glb'))) {
    const out = join(tmp, f);
    execFileSync(gltfpack, ['-i', join(dir, 'models', f), '-o', out, '-kn', '-km'], { stdio: 'pipe' });
    // 再压一道：贴图重新编码、几何转置差分（见 tools/pack_dist.py）；没有 Python 就用原样
    let packed = out;
    try { execFileSync('python3', [join(root, 'tools', 'pack_dist.py'), out, out + '.p.glb'], { stdio: 'pipe' }); packed = out + '.p.glb'; } catch (e) { if (!warned) { console.warn('pack_dist.py 没跑成，单页版不做额外压缩：', String(e.stderr || e).slice(0, 200)); warned = true; } }
    map[`models/${f}`] = 'data:application/gzip;base64,' + gzipSync(readFileSync(packed), { level: 9 }).toString('base64');   // 浏览器自带 gzip 解压
  }
  return `<script>window.__ASSETS = ${JSON.stringify(map)};</script>\n`;
}
const html = readFileSync(join(root, 'index.html'), 'utf8');
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1]
  .replace(/<meta charset[^>]*>\s*/, '')
  .replace(/<meta name="viewport"[^>]*>\s*/, '')
  .trim();
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1]
  .replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '')
  .replace(/<script type="module" src="[^"]*"><\/script>/, () => `${assetScript()}<script type="module">\n${js}</script>`)
  .trim();

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/index.html'), `${head}\n${body}\n`);
console.log(`dist/index.html  ${(Buffer.byteLength(head + body) / 1024).toFixed(1)} KB`);
