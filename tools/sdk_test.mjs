// 星匣 GameSDK 集成与 CDR 专项测试：覆盖初始化、云存档读写迁移、三态保护、错误分级、节流、账号切换、mock 契约与静态合规检查
// 用法：node tools/sdk_test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { World } from '../src/world.js';
import { Sim } from '../src/sim.js';
import { seedStarter } from '../src/scenario.js';
import {
  PlatformBridge,
  SAVE_KEY,
  PREFS_KEY,
  SAVE_VERSION,
  AUTO_SAVE_MIN_INTERVAL_MS,
  migrateSavePayload,
  migratePrefsPayload,
} from '../src/sdk.js';
import mockHandlers from '../star-letter.mock.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0;
let fail = 0;
const check = (ok, text) => {
  console.log(`${ok ? '✓' : '✗'} ${text}`);
  if (ok) pass++;
  else fail++;
};

class FakeSDKError extends Error {
  constructor(code, retryable = false, message = code) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

function makeFakeHost({ initialUser = { id: 'u1', displayName: '城主甲' }, throwOnGet = null, throwOnSet = null } = {}) {
  const kv = new Map();
  const logs = [];
  const listeners = new Map();
  let setCalls = 0;
  let lastSetInput = null;
  let nextThrowGet = throwOnGet;
  let nextThrowSet = throwOnSet;

  const sdk = {
    context: {
      gameId: 10001,
      env: 'dev',
      platform: 'web',
      user: initialUser,
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    log: {
      debug: (m, d) => logs.push({ level: 'debug', m, d }),
      info: (m, d) => logs.push({ level: 'info', m, d }),
      warn: (m, d) => logs.push({ level: 'warn', m, d }),
      error: (m, d) => logs.push({ level: 'error', m, d }),
    },
    storage: {
      async get({ key }) {
        if (nextThrowGet) {
          const e = nextThrowGet;
          nextThrowGet = null;
          throw e;
        }
        if (!kv.has(key)) return { value: null, version: 0, source: 'cloud' };
        const entry = kv.get(key);
        return { value: structuredClone(entry.value), version: entry.version, source: 'cloud', metrics: { clientCostMs: 12, attempts: 1 } };
      },
      async set(input) {
        setCalls++;
        lastSetInput = structuredClone(input);
        if (nextThrowSet) {
          const e = nextThrowSet;
          nextThrowSet = null;
          throw e;
        }
        const prev = kv.get(input.key);
        const version = (prev?.version ?? 0) + 1;
        kv.set(input.key, { value: structuredClone(input.value), version, saveMeta: input.saveMeta });
        return { ok: true, version, metrics: { clientCostMs: 18, attempts: 1 } };
      },
      async del({ key }) {
        kv.delete(key);
        return { ok: true };
      },
      async list({ prefix = '' } = {}) {
        const keys = [];
        for (const [key, entry] of kv.entries()) {
          if (prefix && !key.startsWith(prefix)) continue;
          keys.push({ key, version: entry.version, size: 128, updateTime: Date.now(), saveMeta: entry.saveMeta });
        }
        return { keys };
      },
    },
  };

  const gameSDK = {
    async init() { return sdk; },
    isPlatformSDKError: (e) => e instanceof FakeSDKError,
  };

  return {
    gameSDK,
    sdk,
    kv,
    logs,
    get setCalls() { return setCalls; },
    get lastSetInput() { return lastSetInput; },
    setNextThrowGet(e) { nextThrowGet = e; },
    setNextThrowSet(e) { nextThrowSet = e; },
    emitContext(user) {
      sdk.context.user = user;
      for (const fn of listeners.get('context.update') || []) fn();
    },
  };
}

// 1. 静态合规检查：无 localStorage/sessionStorage/indexedDB，无被拦截境外 CDN，含 GameSDK v2 IIFE、黑屏加载条与存档管理弹窗
{
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  check(html.includes('https://game.virtualoverapp.com/api/developer/game-sdk/v2/sdk.iife.js'), 'index.html 引入 GameSDK v2 可滚动 IIFE 脚本');
  check(html.includes('id="splash"') && html.includes('id="sp-bar"'), 'index.html 包含大黑屏加载层与进度条');
  check(html.includes('id="saves"') && html.includes('id="esc-load">加载存档<') && html.includes('>存档列表<'), 'index.html 包含菜单「加载存档」入口与「存档列表」弹窗');
  check(/#toasts\s*\{[^}]*z-index:\s*30/.test(html), '#toasts 层级 z-index: 30 高于弹窗');
  const blockedDomains = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'fastly.jsdelivr.net', 'gcore.jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com', 'raw.githubusercontent.com'];
  const srcFiles = readdirSync(join(root, 'src')).filter(f => f.endsWith('.js')).map(f => ({ name: `src/${f}`, text: readFileSync(join(root, 'src', f), 'utf8') }));
  const allFiles = [{ name: 'index.html', text: html }, ...srcFiles];

  const badCdnHits = [];
  const webStorageHits = [];
  const forbiddenApiHits = [];
  for (const file of allFiles) {
    for (const domain of blockedDomains) {
      if (file.text.includes(domain)) badCdnHits.push(`${file.name}:${domain}`);
    }
    if (/\b(localStorage|sessionStorage|indexedDB)\b/.test(file.text)) webStorageHits.push(file.name);
    if (/\b(requestFullscreen|webkitRequestFullscreen|msRequestFullscreen|postMessage)\b/.test(file.text)) forbiddenApiHits.push(file.name);
  }
  check(badCdnHits.length === 0, `无境外受限 CDN 引用${badCdnHits.length ? `（命中：${badCdnHits.join(', ')}）` : ''}`);
  check(webStorageHits.length === 0, `零 localStorage/sessionStorage/indexedDB 使用${webStorageHits.length ? `（命中：${webStorageHits.join(', ')}）` : ''}`);
  check(forbiddenApiHits.length === 0, `零禁止 API（requestFullscreen/postMessage）调用${forbiddenApiHits.length ? `（命中：${forbiddenApiHits.join(', ')}）` : ''}`);
}

// 2. 脱离平台环境（SDK_NOT_EMBEDDED）平滑降级不崩溃
{
  const bridge = new PlatformBridge({
    getGlobalSDK: () => ({
      async init() { throw new FakeSDKError('SDK_NOT_EMBEDDED', false); },
      isPlatformSDKError: e => e instanceof FakeSDKError,
    }),
  });
  const initRes = await bridge.init();
  check(!initRes.connected && initRes.code === 'SDK_NOT_EMBEDDED', '离线/非 iframe 环境 init 优雅降级返回 SDK_NOT_EMBEDDED');
  const loadRes = await bridge.loadSave();
  check(loadRes.status === 'unavailable' && loadRes.code === 'SDK_NOT_EMBEDDED', '非平台环境 loadSave 返回 unavailable 且不抛错');
  const saveRes = await bridge.saveGame({ simData: {}, dateText: '元年三月' });
  check(!saveRes.ok && saveRes.code === 'SDK_NOT_EMBEDDED', '非平台环境 saveGame 返回 ok:false 且不写本地存储');
}

// 3. 完整云存档写入 → 体积校检 → saveMeta 完整 → 不传 ifVersion/baseVersion → 读档重建闭环
{
  let now = 1_700_000_000_000;
  const host = makeFakeHost();
  const bridge = new PlatformBridge({ getGlobalSDK: () => host.gameSDK, now: () => now });
  const initRes = await bridge.init();
  check(initRes.connected && initRes.userId === 'u1', 'PlatformBridge.init 握手成功并记录当前用户');
  check(host.logs.some(l => l.m === 'sdk:init'), '初始化记录 sdk:init 业务日志');

  const emptyRes = await bridge.loadSave();
  check(emptyRes.status === 'empty' && !bridge.cloudReadFailed, '云端无档时明确返回 empty（不误判故障）');

  const w = new World();
  const s = new Sim(w);
  seedStarter(s);
  s.money = 8888;
  const simSnapshot = s.serialize();
  const saveRes = await bridge.saveGame({
    simData: simSnapshot,
    dateText: s.dateText(),
    stageTitle: s.stageInfo.title,
    stageIndex: s.stage,
    stageTotal: 5,
    population: s.population,
    money: s.money,
    playedMs: 65_000,
    silent: false,
  });
  check(saveRes.ok && saveRes.version === 1, '手动保存云存档成功返回 version=1');
  check(host.lastSetInput.key === SAVE_KEY, '存档写入独立 key save:main');
  check(host.lastSetInput.ifVersion === undefined && host.lastSetInput.baseVersion === undefined, 'user scope 直写不传 ifVersion / baseVersion');
  check(
    Boolean(host.lastSetInput.saveMeta?.label && host.lastSetInput.saveMeta?.progress && host.lastSetInput.saveMeta?.gameVersion && host.lastSetInput.saveMeta?.playedTime === 65_000),
    'saveMeta 携带完整 label / progress / gameVersion / playedTime'
  );
  const bytes = Buffer.byteLength(JSON.stringify(host.lastSetInput.value), 'utf8');
  check(bytes > 0 && bytes < 16 * 1024 * 1024, `存档体积 ${(bytes / 1024).toFixed(1)} KB 远低于 16MB 上限`);
  check(host.lastSetInput.value.saveVersion === SAVE_VERSION, '存档包含 saveVersion 版本字段');

  // 读档并恢复到全新 Sim 实例
  const loaded = await bridge.loadSave();
  check(loaded.status === 'ok' && loaded.playedMs === 65_000, '读档成功并还原 playedMs');
  const w2 = new World();
  const s2 = new Sim(w2);
  s2.restore(loaded.data);
  check(s2.money === 8888 && w2.buildings.size === w.buildings.size, 'Sim.restore 完整重建城池与资金状态');

  // 自动存档节流（≥30s）
  check(!bridge.canAutoSave(), '刚保存完立即检查 canAutoSave() 为 false（节流生效）');
  now += AUTO_SAVE_MIN_INTERVAL_MS - 1;
  check(!bridge.canAutoSave(), '未满 30 秒前 canAutoSave() 仍为 false');
  now += 1;
  check(bridge.canAutoSave(), '满 30 秒后 canAutoSave() 放行');

  // 删档
  const delRes = await bridge.deleteSave();
  check(delRes.ok && bridge.getSaveMeta() === null && !host.kv.has(SAVE_KEY), 'deleteSave 清除云存档与本地元数据');
}

// 4. 三态读取保护 + 错误码降级：STORAGE_READ_UNAVAILABLE 不得触发自动覆盖
{
  const host = makeFakeHost();
  const bridge = new PlatformBridge({ getGlobalSDK: () => host.gameSDK, now: () => 1_700_000_100_000 });
  await bridge.init();
  host.setNextThrowGet(new FakeSDKError('STORAGE_READ_UNAVAILABLE', true));
  const res = await bridge.loadSave();
  check(res.status === 'unavailable' && res.code === 'STORAGE_READ_UNAVAILABLE', 'STORAGE_READ_UNAVAILABLE 返回 unavailable');
  check(bridge.cloudReadFailed === true && !bridge.canAutoSave(), '读取失败后自动存档被锁定（禁止用空档覆盖云端）');

  // 写入错误分支覆盖
  for (const [code, retryable] of [
    ['STORAGE_REQUIRE_LOGIN', false],
    ['PERMISSION_DENIED', true],
    ['NOT_IMPLEMENTED', false],
    ['STORAGE_VALUE_TOO_LARGE', false],
    ['STORAGE_QUOTA_EXCEEDED', false],
    ['STORAGE_INVALID_REQUEST', false],
    ['STORAGE_RATE_LIMITED', true],
    ['STORAGE_BUSY', true],
  ]) {
    host.setNextThrowSet(new FakeSDKError(code, retryable));
    const r = await bridge.saveGame({ simData: {}, dateText: '元年', silent: false });
    check(!r.ok && r.code === code && Boolean(r.message), `错误码 ${code} 正常捕获并生成用户提示`);
  }

  // 多存档槽 listSaves + save:slot1 存取删闭环
  const slotSave = await bridge.saveGame({ simData: { v: 5, buildings: [], money: 666 }, dateText: '二年春', stageTitle: '营城之志', stageIndex: 0, stageTotal: 5, population: 30, money: 666, playedMs: 12000 }, 'save:slot1');
  check(slotSave.ok && slotSave.key === 'save:slot1', '手动存档槽 save:slot1 写入成功');
  const listed = await bridge.listSaves();
  check(listed.ok && listed.slots.length === 4 && listed.slots.find(x => x.key === 'save:slot1')?.exists === true, 'listSaves 返回 4 个槽位并准确标记已存在槽');
  const slotLoaded = await bridge.loadSave('save:slot1');
  check(slotLoaded.status === 'ok' && slotLoaded.data.money === 666, '手动存档槽 save:slot1 读档成功');
  const slotDel = await bridge.deleteSave('save:slot1');
  check(slotDel.ok && !host.kv.has('save:slot1'), '手动存档槽 save:slot1 删除成功');
}

// 5. 旧档迁移链与偏好设置独立 key（prefs:v1）
{
  const legacy = migrateSavePayload({ v: 5, buildings: [{ id: 1 }], money: 500 });
  check(legacy && legacy.saveVersion === SAVE_VERSION && legacy.sim.money === 500, 'migrateSavePayload 向后兼容旧版裸 sim 对象');

  const prefs = migratePrefsPayload({ style: 'ink', quality: 'high', advisorMuted: true, seenTips: ['night', 'night', 123] });
  check(prefs.style === 'ink' && prefs.quality === 'high' && prefs.advisorMuted === true && prefs.seenTips.length === 1, 'migratePrefsPayload 校验并去重偏好设置');

  const host = makeFakeHost();
  const bridge = new PlatformBridge({ getGlobalSDK: () => host.gameSDK });
  await bridge.init();
  bridge.updatePrefs({ style: 'oil', quality: 'mid', seenTips: ['fire'] });
  const flushRes = await bridge.flushPrefs();
  check(flushRes.ok && host.kv.has(PREFS_KEY), '个人设置独立写入 prefs:v1 key（与主存档隔离）');
  const reloadedPrefs = await bridge.loadPrefs();
  check(reloadedPrefs.style === 'oil' && reloadedPrefs.quality === 'mid' && reloadedPrefs.seenTips[0] === 'fire', '偏好设置云端往返一致');
  bridge.destroy();
}

// 6. 账号切换（context.update）：递增 sessionEpoch 并触发回调，防止跨账号串写
{
  let switchedTo = null;
  const host = makeFakeHost({ initialUser: { id: 'u1' } });
  const bridge = new PlatformBridge({
    getGlobalSDK: () => host.gameSDK,
    onAccountChanged: id => { switchedTo = id; },
  });
  await bridge.init();
  const prevEpoch = bridge.sessionEpoch;
  host.emitContext({ id: 'u2' });
  check(bridge.sessionEpoch === prevEpoch + 1 && switchedTo === 'u2', 'context.update 账号变化时推进 sessionEpoch 并通知重加载');
  bridge.destroy();
}

// 7. star-letter.mock.mjs 契约测试
{
  const empty = await mockHandlers['storage.get']({ key: SAVE_KEY });
  check(empty.value === null && empty.version === 0, 'mock storage.get 空键返回 { value: null, version: 0 }');
  const setRes = await mockHandlers['storage.set']({ key: SAVE_KEY, value: { ok: 1 }, saveMeta: { label: '测试档' } });
  check(setRes.ok === true && setRes.version === 1, 'mock storage.set 返回 { ok: true, version: 1 }');
  const got = await mockHandlers['storage.get']({ key: SAVE_KEY });
  check(got.value?.ok === 1 && got.version === 1, 'mock storage.get 读回已存值');
  const meta = await mockHandlers['storage.getMeta']({ key: SAVE_KEY });
  check(meta.version === 1 && meta.saveMeta?.label === '测试档', 'mock storage.getMeta 返回元数据');
  const listed = await mockHandlers['storage.list']({ prefix: 'save:' });
  check(listed.keys.length === 1 && listed.keys[0].key === SAVE_KEY, 'mock storage.list 按前缀列出键');
  const del = await mockHandlers['storage.del']({ key: SAVE_KEY });
  check(del.ok === true, 'mock storage.del 幂等删除');
}

console.log(`\n总计：${pass} 项通过，${fail} 项失败`);
process.exit(fail ? 1 : 0);
