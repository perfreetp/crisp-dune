import { idb, KV_KEYS } from './idb';
import { isOnline } from './network';

export class ApiError extends Error {
  constructor(status, payload) {
    super(payload?.error || `请求失败（${status}）`);
    this.status = status;
    this.payload = payload;
  }
}

async function request(method, path, body, { raw = false } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body && !raw ? { 'Content-Type': 'application/json' } : undefined,
      body: raw ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    // 网络层失败（离线/DNS/断连）统一转成带 offline 标记的错误
    throw new ApiError(0, { error: '网络不可用，已切换离线模式', offline: true, cause: err.message });
  }
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  // SW 离线兜底返回的 503
  if (res.status === 503 && data?.offline) {
    throw new ApiError(503, { error: '网络不可用，已切换离线模式', offline: true });
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, body) => request('POST', p, body),
  postRaw: (p, body) => request('POST', p, body, { raw: true }),
};

/**
 * 带 IndexedDB 离线缓存的 GET。
 * 在线：拉网络 -> 写缓存；离线/失败：回退缓存并标记 stale。
 */
export async function cachedGet(path, cacheKey, { merge } = {}) {
  const cached = await idb.get('kv', cacheKey);
  if (!isOnline()) {
    if (cached !== undefined) return { ...cached, _offline: true };
    return { items: [], hasMore: false, _offline: true, _empty: true };
  }
  try {
    const fresh = await api.get(path);
    const toStore = merge ? merge(cached, fresh) : fresh;
    await idb.set('kv', cacheKey, toStore);
    return fresh;
  } catch (err) {
    if (cached !== undefined) return { ...cached, _offline: true, _error: err.message };
    throw err;
  }
}

export { KV_KEYS };
