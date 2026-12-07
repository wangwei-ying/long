// star-letter.mock.mjs —— 本地预览模拟档（仅用于 star-letter dev，发布时不会上传）
// 按江山筑城实际使用的 sdk.storage 能力实现有状态内存模拟

const stores = {
  user: new Map(),
  game: new Map(),
};

function bucketOf(scope) {
  return scope === 'game' ? stores.game : stores.user;
}

export default {
  'storage.get': async ({ key, scope = 'user' }) => {
    const entry = bucketOf(scope).get(key);
    if (!entry) return { value: null, version: 0 };
    return {
      value: structuredClone(entry.value),
      version: entry.version,
    };
  },

  'storage.set': async ({ key, value, scope = 'user', saveMeta }) => {
    const bucket = bucketOf(scope);
    const prev = bucket.get(key);
    const version = (prev?.version ?? 0) + 1;
    const cloned = structuredClone(value);
    const size = Buffer.byteLength(JSON.stringify(cloned ?? null), 'utf8');
    bucket.set(key, {
      value: cloned,
      version,
      size,
      updateTime: Date.now(),
      saveMeta: saveMeta ? structuredClone(saveMeta) : prev?.saveMeta,
    });
    return { ok: true, version };
  },

  'storage.del': async ({ key, scope = 'user' }) => {
    bucketOf(scope).delete(key);
    return { ok: true };
  },

  'storage.list': async ({ prefix = '', scope = 'user' } = {}) => {
    const bucket = bucketOf(scope);
    const keys = [];
    for (const [key, entry] of bucket.entries()) {
      if (prefix && !key.startsWith(prefix)) continue;
      keys.push({
        key,
        version: entry.version,
        size: entry.size,
        updateTime: entry.updateTime,
        ...(entry.saveMeta ? { saveMeta: structuredClone(entry.saveMeta) } : {}),
      });
    }
    return { keys };
  },

  'storage.getMeta': async ({ key, scope = 'user' }) => {
    const entry = bucketOf(scope).get(key);
    if (!entry) return { key, version: 0, size: 0, updateTime: 0 };
    return {
      key,
      version: entry.version,
      size: entry.size,
      updateTime: entry.updateTime,
      ...(entry.saveMeta ? { saveMeta: structuredClone(entry.saveMeta) } : {}),
    };
  },
};
