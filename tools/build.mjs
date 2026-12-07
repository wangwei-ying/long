// 打包：把 src/ 连同 three.js 打成一个内联模块。
//   node tools/build.mjs          → 单页 dist/index.html（模型内嵌成 data URL）
//   node tools/build.mjs --multi  → 多文件 dist/web/（index.html + assets/，模型单独成文件，适合精绘的大贴图）
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MULTI = process.argv.includes('--multi');
const outDir = join(root, MULTI ? 'dist/web' : 'dist');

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
  if (MULTI) {   // 多文件：清单与模型各自成文件，页面里只记相对地址（同样去掉 meshopt，不用 wasm）
    rmSync(join(outDir, 'assets'), { recursive: true, force: true });
    mkdirSync(join(outDir, 'assets', 'models'), { recursive: true });
    copyFileSync(join(dir, 'manifest.json'), join(outDir, 'assets', 'manifest.json'));
    map['manifest.json'] = 'assets/manifest.json';
    for (const f of readdirSync(join(dir, 'models')).filter(f => f.endsWith('.glb'))) {
      execFileSync(gltfpack, ['-i', join(dir, 'models', f), '-o', join(outDir, 'assets', 'models', f), '-kn', '-km'], { stdio: 'pipe' });
      map[`models/${f}`] = `assets/models/${f}`;
    }
    const hd = join(dir, 'models_hd');   // 高清贴图版：进游戏后后台补
    if (existsSync(join(hd, 'index.json'))) {
      mkdirSync(join(outDir, 'assets', 'models_hd'), { recursive: true });
      copyFileSync(join(hd, 'index.json'), join(outDir, 'assets', 'models_hd', 'index.json'));
      map['models_hd/index.json'] = 'assets/models_hd/index.json';
      for (const f of readdirSync(hd).filter(f => f.endsWith('.glb'))) {
        execFileSync(gltfpack, ['-i', join(hd, f), '-o', join(outDir, 'assets', 'models_hd', f), '-kn', '-km'], { stdio: 'pipe' });
        map[`models_hd/${f}`] = `assets/models_hd/${f}`;
      }
    }
    return `<script>window.__ASSETS = ${JSON.stringify(map)};</script>\n`;
  }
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
  .replace(/<meta charset[^>]*>\s*/, m => MULTI ? m : '')          // 多文件版直接当网页用，留着字符集与视口
  .replace(/<meta name="viewport"[^>]*>\s*/, m => MULTI ? m : '')
  .trim();
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1]
  .replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '')
  .replace(/<script type="module" src="[^"]*"><\/script>/, () => `${assetScript()}<script type="module">\n${js}</script>`)
  .trim();

mkdirSync(outDir, { recursive: true });
const outHtml = MULTI
  ? `<!doctype html>\n<html lang="zh-CN">\n<head>\n${head}\n</head>\n<body>\n${body}\n</body>\n</html>\n`
  : `${head}\n${body}\n`;
writeFileSync(join(outDir, 'index.html'), outHtml);
const rel = MULTI ? 'dist/web/index.html' : 'dist/index.html';
let total = Buffer.byteLength(outHtml);
if (MULTI) for (const d of ['models', 'models_hd']) if (existsSync(join(outDir, 'assets', d))) for (const f of readdirSync(join(outDir, 'assets', d))) total += statSync(join(outDir, 'assets', d, f)).size;
console.log(`${rel}  ${(Buffer.byteLength(head + body) / 1024).toFixed(1)} KB${MULTI ? `，连同资源共 ${(total / 1048576).toFixed(1)} MB` : ''}`);
