// 星匣 GameSDK 适配层：云存档（sdk.storage）与业务日志（sdk.log）
// 严格遵循 GameSDK v2（v2.8.7）规范：IIFE window.GameSDK、直写云端 LWW、不写本地存储。

export const SAVE_KEY = 'save:main';
export const SAVE_SLOTS = [
  { key: 'save:main', name: '自动云存档', auto: true },
  { key: 'save:slot1', name: '存档槽 一', auto: false },
  { key: 'save:slot2', name: '存档槽 二', auto: false },
  { key: 'save:slot3', name: '存档槽 三', auto: false },
];
export const PREFS_KEY = 'prefs:v1';
export const SAVE_VERSION = 1;
export const PREFS_VERSION = 1;
export const GAME_VERSION = '1.0.0';
export const AUTO_SAVE_MIN_INTERVAL_MS = 30_000;
export const PREFS_DEBOUNCE_MS = 1_000;

const VALID_STYLES = new Set(['anno', 'oil', 'ink', 'plain']);
const VALID_QUALITIES = new Set(['auto', 'high', 'mid', 'low']);

export function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

export function formatSaveWhen(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getMonth() + 1}月${date.getDate()}日 ${p(date.getHours())}:${p(date.getMinutes())}`;
}

export function migrateSavePayload(raw) {
  if (!raw || typeof raw !== 'object') return null;

  // 新结构：带 saveVersion 的包络
  if (typeof raw.saveVersion === 'number' && raw.sim && typeof raw.sim === 'object') {
    const out = {
      saveVersion: raw.saveVersion,
      sim: raw.sim,
      playedMs: Number.isFinite(raw.playedMs) && raw.playedMs >= 0 ? raw.playedMs : 0,
      savedAt: Number.isFinite(raw.savedAt) && raw.savedAt >= 0 ? raw.savedAt : 0,
      dateText: typeof raw.dateText === 'string' ? raw.dateText : '',
      whenText: typeof raw.whenText === 'string' ? raw.whenText : '',
    };
    if (out.saveVersion < 1) out.saveVersion = 1;
    out.saveVersion = SAVE_VERSION;
    return out;
  }

  // 兼容旧档结构：直接存储 sim.serialize() 的情形
  if (Array.isArray(raw.buildings)) {
    return {
      saveVersion: SAVE_VERSION,
      sim: raw,
      playedMs: 0,
      savedAt: 0,
      dateText: '旧存档',
      whenText: '',
    };
  }

  return null;
}

export function migratePrefsPayload(raw) {
  const base = {
    prefsVersion: PREFS_VERSION,
    style: 'anno',
    quality: 'auto',
    advisorMuted: false,
    seenTips: [],
  };
  if (!raw || typeof raw !== 'object') return base;
  if (VALID_STYLES.has(raw.style)) base.style = raw.style;
  if (VALID_QUALITIES.has(raw.quality)) base.quality = raw.quality;
  if (typeof raw.advisorMuted === 'boolean') base.advisorMuted = raw.advisorMuted;
  if (Array.isArray(raw.seenTips)) {
    const uniq = [];
    const seen = new Set();
    for (const item of raw.seenTips) {
      if (typeof item === 'string' && item.length <= 64 && !seen.has(item)) {
        seen.add(item);
        uniq.push(item);
        if (uniq.length >= 100) break;
      }
    }
    base.seenTips = uniq;
  }
  return base;
}

export function classifyStorageError(err, isPlatformSDKError) {
  if (typeof isPlatformSDKError === 'function' && isPlatformSDKError(err)) {
    const code = err.code || 'STORAGE_UNKNOWN';
    const retryable = Boolean(err.retryable);
    switch (code) {
      case 'STORAGE_REQUIRE_LOGIN':
        return { code, retryable: false, message: '请登录后使用云存档，当前进度暂留本局内存' };
      case 'PERMISSION_DENIED':
        return { code, retryable: true, message: '请先允许云存档授权后再试' };
      case 'NOT_IMPLEMENTED':
        return { code, retryable: false, message: '当前环境未启用云存档能力' };
      case 'STORAGE_VALUE_TOO_LARGE':
        return { code, retryable: false, message: '存档体积超过上限，无法保存' };
      case 'STORAGE_QUOTA_EXCEEDED':
        return { code, retryable: false, message: '云存档配额已满，无法保存' };
      case 'STORAGE_INVALID_REQUEST':
        return { code, retryable: false, message: '存档格式校验未通过，保存失败' };
      case 'STORAGE_CONFLICT':
        return { code, retryable: true, message: '数据发生并发修改，请重试' };
      case 'STORAGE_RATE_LIMITED':
        return { code, retryable: true, message: '存档过于频繁，请稍后重试' };
      case 'STORAGE_BUSY':
      case 'STORAGE_NETWORK_ERROR':
      case 'SDK_NETWORK_ERROR':
        return { code, retryable: true, message: '云端暂忙，进度已保留在内存，请稍后重试' };
      case 'STORAGE_READ_UNAVAILABLE':
        return { code, retryable: true, message: '云存档暂时不可用，当前进度暂存内存' };
      case 'SDK_NOT_EMBEDDED':
      case 'SDK_NOT_CONNECTED':
        return { code, retryable: false, message: '未连接到星匣平台，进度仅保留在当前内存' };
      default:
        return { code, retryable, message: retryable ? '云存档暂不可用，请稍后重试' : '云存档操作失败' };
    }
  }
  return { code: 'UNKNOWN_ERROR', retryable: true, message: '云存档操作失败，进度已保留在内存' };
}

export class PlatformBridge {
  constructor(options = {}) {
    this.getGlobalSDK = options.getGlobalSDK || (() => (typeof window !== 'undefined' ? window.GameSDK : null));
    this.now = options.now || (() => Date.now());
    this.onAccountChanged = options.onAccountChanged || null;

    this.sdk = null;
    this.connected = false;
    this.initCode = null;
    this.sessionEpoch = 0;
    this.currentUserId = null;
    this.offContextUpdate = null;

    this.cloudReadFailed = false;
    this.lastSaveMeta = null;
    this.lastSaveAt = 0;
    this.savingPromise = null;
    this.pendingSaveArgs = null;

    this.prefs = migratePrefsPayload(null);
    this.prefsTimer = null;
    this.prefsDirty = false;
  }

  isPlatformSDKError(err) {
    const g = this.getGlobalSDK();
    return Boolean(g && typeof g.isPlatformSDKError === 'function' && g.isPlatformSDKError(err));
  }

  async init() {
    const g = this.getGlobalSDK();
    if (!g || typeof g.init !== 'function') {
      this.connected = false;
      this.initCode = 'SDK_SCRIPT_MISSING';
      return { connected: false, code: this.initCode };
    }

    try {
      const sdk = await g.init();
      this.sdk = sdk;
      this.connected = true;
      this.initCode = null;
      this.currentUserId = sdk.context?.user?.id ?? null;

      if (typeof sdk.on === 'function') {
        this.offContextUpdate = sdk.on('context.update', () => {
          const nextUserId = this.sdk?.context?.user?.id ?? null;
          if (nextUserId !== this.currentUserId) {
            this.currentUserId = nextUserId;
            this.sessionEpoch += 1;
            this.pendingSaveArgs = null;
            this.cloudReadFailed = false;
            this.lastSaveMeta = null;
            this.clearPrefsTimer();
            this.log('info', 'sdk:account-changed', { hasUser: nextUserId !== null });
            if (typeof this.onAccountChanged === 'function') {
              this.onAccountChanged(nextUserId);
            }
          }
        });
      }

      this.log('info', 'sdk:init', {
        env: sdk.context?.env ?? 'unknown',
        platform: sdk.context?.platform ?? 'unknown',
        hasUser: this.currentUserId !== null,
      });

      return { connected: true, userId: this.currentUserId };
    } catch (err) {
      this.sdk = null;
      this.connected = false;
      this.initCode = this.isPlatformSDKError(err) ? err.code : 'SDK_INIT_ERROR';
      return { connected: false, code: this.initCode };
    }
  }

  log(level, message, detail) {
    const logger = this.sdk?.log;
    if (!logger || typeof logger[level] !== 'function') return;
    if (detail === undefined) logger[level](message);
    else logger[level](message, detail);
  }

  getSaveMeta() {
    return this.lastSaveMeta ? { ...this.lastSaveMeta } : null;
  }

  canAutoSave() {
    if (!this.connected || !this.sdk || this.cloudReadFailed) return false;
    return this.now() - this.lastSaveAt >= AUTO_SAVE_MIN_INTERVAL_MS;
  }

  async listSaves() {
    if (!this.connected || !this.sdk) {
      return {
        ok: false,
        slots: [],
        code: this.initCode || 'SDK_NOT_EMBEDDED',
        message: '未连接到星匣平台，当前进度仅保留在本局内存',
      };
    }

    const epoch = this.sessionEpoch;
    try {
      const res = await this.sdk.storage.list({ prefix: 'save:' });
      if (epoch !== this.sessionEpoch) {
        return { ok: false, slots: [], code: 'ACCOUNT_CHANGED', message: '账号已切换' };
      }
      const byKey = new Map();
      for (const item of res?.keys || []) {
        if (item && typeof item.key === 'string') byKey.set(item.key, item);
      }
      const mainEntry = byKey.get(SAVE_KEY);
      if (mainEntry && !this.lastSaveMeta) {
        const when = mainEntry.updateTime ? formatSaveWhen(new Date(mainEntry.updateTime)) : '';
        this.lastSaveMeta = {
          date: mainEntry.saveMeta?.label || '云存档',
          when,
        };
      }
      const slots = SAVE_SLOTS.map(def => {
        const entry = byKey.get(def.key) || null;
        return {
          ...def,
          exists: Boolean(entry),
          version: entry?.version ?? 0,
          size: entry?.size ?? 0,
          updateTime: entry?.updateTime ?? 0,
          saveMeta: entry?.saveMeta ?? null,
        };
      });
      return { ok: true, slots };
    } catch (err) {
      const info = classifyStorageError(err, e => this.isPlatformSDKError(e));
      this.log('warn', 'save:list-failed', { code: info.code, retryable: info.retryable });
      return { ok: false, slots: [], ...info };
    }
  }

  async loadSave(key = SAVE_KEY) {
    if (!this.connected || !this.sdk) {
      return {
        status: 'unavailable',
        code: this.initCode || 'SDK_NOT_EMBEDDED',
        message: '未运行在星匣平台环境，当前进度暂留本局内存',
        retryable: false,
      };
    }

    const isMain = key === SAVE_KEY;
    const epoch = this.sessionEpoch;
    try {
      const res = await this.sdk.storage.get({ key });
      if (epoch !== this.sessionEpoch) {
        return { status: 'stale' };
      }
      if (res.value === null || res.value === undefined) {
        if (isMain) {
          this.cloudReadFailed = false;
          this.lastSaveMeta = null;
        }
        return { status: 'empty' };
      }

      const migrated = migrateSavePayload(res.value);
      if (!migrated) {
        if (isMain) this.cloudReadFailed = true;
        this.log('warn', 'save:invalid-payload', { key, version: res.version });
        return {
          status: 'unavailable',
          code: 'INVALID_SAVE_DATA',
          message: '云存档数据异常，已暂停自动覆盖',
          retryable: false,
        };
      }

      const meta = {
        date: migrated.dateText || '云存档',
        when: migrated.whenText || '',
      };
      if (isMain) {
        this.cloudReadFailed = false;
        this.lastSaveMeta = meta;
      }
      this.log('info', 'save:loaded', {
        key,
        version: res.version,
        stage: migrated.sim?.stage ?? 0,
        clientCostMs: res.metrics?.clientCostMs ?? null,
      });
      return {
        status: 'ok',
        key,
        data: migrated.sim,
        playedMs: migrated.playedMs,
        meta,
        version: res.version,
      };
    } catch (err) {
      if (epoch !== this.sessionEpoch) return { status: 'stale' };
      if (isMain) this.cloudReadFailed = true;
      const info = classifyStorageError(err, e => this.isPlatformSDKError(e));
      this.log('warn', 'save:read-failed', { key, code: info.code, retryable: info.retryable });
      return { status: 'unavailable', ...info };
    }
  }

  async saveGame(args, key = SAVE_KEY) {
    if (!this.connected || !this.sdk) {
      return {
        ok: false,
        code: this.initCode || 'SDK_NOT_EMBEDDED',
        message: '未连接到星匣平台，当前进度仅保留在本局内存',
        retryable: false,
      };
    }

    const isMain = key === SAVE_KEY;
    if (isMain && this.savingPromise) {
      this.pendingSaveArgs = args;
      return this.savingPromise;
    }

    const run = async (payloadArgs, targetKey) => {
      const epoch = this.sessionEpoch;
      const nowMs = this.now();
      const whenText = formatSaveWhen(new Date(nowMs));
      const envelope = toPlain({
        saveVersion: SAVE_VERSION,
        savedAt: nowMs,
        dateText: payloadArgs.dateText || '',
        whenText,
        playedMs: Math.max(0, Math.round(payloadArgs.playedMs || 0)),
        sim: payloadArgs.simData,
      });

      const stageNum = Math.min((payloadArgs.stageIndex ?? 0) + 1, payloadArgs.stageTotal ?? 5);
      const saveMeta = {
        label: `${payloadArgs.stageTitle || '江山筑城'} · ${payloadArgs.dateText || ''}`.slice(0, 40),
        progress: `人口 ${Math.round(payloadArgs.population || 0)} · ${Math.round(payloadArgs.money || 0)}文 · ${stageNum}/${payloadArgs.stageTotal ?? 5}阶`.slice(0, 48),
        gameVersion: GAME_VERSION,
        playedTime: envelope.playedMs,
      };

      try {
        const res = await this.sdk.storage.set({
          key: targetKey,
          value: envelope,
          saveMeta,
        });
        if (epoch !== this.sessionEpoch) {
          return { ok: false, code: 'ACCOUNT_CHANGED', message: '账号已切换，旧存档写入已取消', retryable: false };
        }
        const meta = { date: envelope.dateText || '云存档', when: whenText };
        if (targetKey === SAVE_KEY) {
          this.cloudReadFailed = false;
          this.lastSaveAt = this.now();
          this.lastSaveMeta = meta;
        }
        if (!payloadArgs.silent) {
          this.log('info', 'save:saved', {
            key: targetKey,
            version: res.version,
            stage: payloadArgs.stageIndex ?? 0,
            pop: Math.round(payloadArgs.population || 0),
            clientCostMs: res.metrics?.clientCostMs ?? null,
          });
        }
        return { ok: true, key: targetKey, version: res.version, meta };
      } catch (err) {
        if (epoch !== this.sessionEpoch) {
          return { ok: false, code: 'ACCOUNT_CHANGED', message: '账号已切换', retryable: false };
        }
        const info = classifyStorageError(err, e => this.isPlatformSDKError(e));
        this.log('error', 'save:failed', {
          key: targetKey,
          code: info.code,
          retryable: info.retryable,
          silent: Boolean(payloadArgs.silent),
        });
        return { ok: false, ...info };
      }
    };

    if (!isMain) {
      return run(args, key);
    }

    this.savingPromise = (async () => {
      let result = await run(args, SAVE_KEY);
      while (this.pendingSaveArgs) {
        const next = this.pendingSaveArgs;
        this.pendingSaveArgs = null;
        result = await run(next, SAVE_KEY);
      }
      return result;
    })().finally(() => {
      this.savingPromise = null;
    });

    return this.savingPromise;
  }

  async deleteSave(key = SAVE_KEY) {
    const isMain = key === SAVE_KEY;
    if (isMain) this.pendingSaveArgs = null;
    if (!this.connected || !this.sdk) {
      if (isMain) {
        this.lastSaveMeta = null;
        this.cloudReadFailed = false;
      }
      return { ok: true, localOnly: true };
    }

    const epoch = this.sessionEpoch;
    try {
      await this.sdk.storage.del({ key });
      if (epoch === this.sessionEpoch && isMain) {
        this.lastSaveMeta = null;
        this.cloudReadFailed = false;
        this.lastSaveAt = this.now();
      }
      this.log('info', isMain ? 'game:new-city' : 'save:deleted', { key, clearedCloud: true });
      return { ok: true, key };
    } catch (err) {
      const info = classifyStorageError(err, e => this.isPlatformSDKError(e));
      this.log('warn', 'save:delete-failed', { key, code: info.code, retryable: info.retryable });
      return { ok: false, ...info };
    }
  }

  async loadPrefs() {
    if (!this.connected || !this.sdk) {
      this.prefs = migratePrefsPayload(null);
      return { ...this.prefs };
    }

    const epoch = this.sessionEpoch;
    try {
      const res = await this.sdk.storage.get({ key: PREFS_KEY });
      if (epoch !== this.sessionEpoch) return { ...this.prefs };
      this.prefs = migratePrefsPayload(res.value);
      return { ...this.prefs };
    } catch (err) {
      const info = classifyStorageError(err, e => this.isPlatformSDKError(e));
      this.log('warn', 'prefs:read-failed', { code: info.code });
      return { ...this.prefs };
    }
  }

  updatePrefs(patch) {
    this.prefs = migratePrefsPayload({ ...this.prefs, ...patch });
    this.prefsDirty = true;
    this.schedulePrefsSave();
    return { ...this.prefs };
  }

  clearPrefsTimer() {
    if (this.prefsTimer !== null) {
      clearTimeout(this.prefsTimer);
      this.prefsTimer = null;
    }
  }

  schedulePrefsSave() {
    if (!this.connected || !this.sdk) return;
    this.clearPrefsTimer();
    this.prefsTimer = setTimeout(() => {
      this.prefsTimer = null;
      void this.flushPrefs();
    }, PREFS_DEBOUNCE_MS);
  }

  async flushPrefs() {
    if (!this.prefsDirty || !this.connected || !this.sdk) return { ok: true, skipped: true };
    const epoch = this.sessionEpoch;
    const payload = toPlain(this.prefs);
    this.prefsDirty = false;
    try {
      await this.sdk.storage.set({
        key: PREFS_KEY,
        value: payload,
      });
      return { ok: true };
    } catch (err) {
      if (epoch === this.sessionEpoch) this.prefsDirty = true;
      const info = classifyStorageError(err, e => this.isPlatformSDKError(e));
      this.log('warn', 'prefs:save-failed', { code: info.code });
      return { ok: false, ...info };
    }
  }

  destroy() {
    this.clearPrefsTimer();
    if (typeof this.offContextUpdate === 'function') {
      this.offContextUpdate();
      this.offContextUpdate = null;
    }
  }
}

export const platform = new PlatformBridge();
