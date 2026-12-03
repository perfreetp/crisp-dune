/**
 * 统一请求层
 * 能力:
 *  1. access/refresh 双 token，access 过期后单飞刷新，并发请求排队、按原顺序重放，不各自弹登录框
 *  2. 同一接口同一参数 800ms 内重复触发 -> 合并为一次在途请求（共享 Promise）
 *  3. 字典/药品等实体走版本化缓存，key 带版本号，后端版本抬升后旧 key 自动失效
 *  4. 全量指标（排队/合并/缓存命中/刷新次数…）推送给请求面板
 */
import { useMetricsStore } from '@/stores/metrics';

export interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
}

export interface CachePolicy {
  entity: string;
  ttl: number;
}

export interface RequestOptions {
  method: string;
  url: string;
  params?: Record<string, unknown>;
  data?: unknown;
  auth?: boolean;
  merge?: boolean;
  cache?: CachePolicy | null;
  invalidates?: string[];
  label?: string;
}

const ACCESS_KEY = 'ap.access_token';
const REFRESH_KEY = 'ap.refresh_token';
const VERSION_KEY = 'ap.cache_versions';
const ENTITY_PREFIX = 'ap.cache:';
const MERGE_WINDOW_MS = 800;

export class ApiError extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

/* ---------------- 指标桥接（惰性取 store，避免模块加载期 pinia 未安装） ---------------- */
function metric() {
  return useMetricsStore();
}

/* ---------------- token 存取 ---------------- */
export const tokenStore = {
  get access() { return localStorage.getItem(ACCESS_KEY) || ''; },
  get refresh() { return localStorage.getItem(REFRESH_KEY) || ''; },
  save(accessToken: string, refreshToken: string) {
    localStorage.setItem(ACCESS_KEY, accessToken);
    localStorage.setItem(REFRESH_KEY, refreshToken);
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

/* ---------------- 版本化缓存 ---------------- */
function readVersionMap(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(VERSION_KEY) || '{}'); } catch { return {}; }
}
function entityVersion(entity: string): string {
  return readVersionMap()[entity] || 'v1';
}
function setEntityVersion(entity: string, version: string) {
  const map = readVersionMap();
  if (map[entity] === version) return;
  const existed = entity in map;
  if (existed) purgeEntity(entity); // 仅在版本真正抬升时清旧 key；首次落版本无旧 key 可清
  map[entity] = version;
  localStorage.setItem(VERSION_KEY, JSON.stringify(map));
}
/** 本地主动失效（与后端 bump 语义一致） */
export function invalidateEntity(entity: string) {
  setEntityVersion(entity, `v${Date.now()}`);
}
function storageKeys(): string[] {
  // 用标准 Storage 接口枚举，避免 Object.keys 在非浏览器垫片上混入内部字段
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k) out.push(k);
  }
  return out;
}
function purgeEntity(entity: string) {
  const prefix = `${ENTITY_PREFIX}${entity}:`;
  storageKeys().filter((k) => k.startsWith(prefix)).forEach((k) => localStorage.removeItem(k));
}
function cacheKey(entity: string, url: string) {
  return `${ENTITY_PREFIX}${entity}:${entityVersion(entity)}:${url}`;
}
interface CacheEntry { expireAt: number; data: unknown }
function readCache(key: string): CacheEntry | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as CacheEntry;
    if (entry.expireAt < Date.now()) {
      localStorage.removeItem(key);
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}
function writeCache(key: string, data: unknown, ttl: number) {
  try {
    localStorage.setItem(key, JSON.stringify({ expireAt: Date.now() + ttl, data }));
  } catch {
    /* 配额满时静默降级为不缓存 */
  }
}

/* ---------------- 401 刷新排队 ---------------- */
interface QueuedCall {
  options: RequestOptions;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
}
let refreshing: Promise<boolean> | null = null;
const waitQueue: QueuedCall[] = [];

type SessionExpiredHandler = (message: string) => void;
let onSessionExpired: SessionExpiredHandler | null = null;
export function setSessionExpiredHandler(fn: SessionExpiredHandler) { onSessionExpired = fn; }

/** 仅供自动化测试：清空模块级单例状态（在途映射/刷新单飞/排队/会话回调） */
export function __resetForTests() {
  inFlight.clear();
  refreshing = null;
  waitQueue.length = 0;
  onSessionExpired = null;
}

function buildUrl(url: string, params?: Record<string, unknown>) {
  if (!params) return url;
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `${url}?${qs}` : url;
}

async function doRefresh(): Promise<boolean> {
  const refreshToken = tokenStore.refresh;
  if (!refreshToken) return false;
  try {
    const resp = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const envelope = (await resp.json()) as ApiEnvelope<{ accessToken: string; refreshToken: string }>;
    if (resp.ok && envelope.code === 0) {
      tokenStore.save(envelope.data.accessToken, envelope.data.refreshToken);
      metric().recordEvent('refresh', 'refresh 成功，新 access token 已就位');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** 单飞刷新：所有过期请求共享同一个刷新 Promise，绝不各自触发登录交互 */
function refreshOnce(): Promise<boolean> {
  if (!refreshing) {
    metric().refreshed++;
    const promise = doRefresh();
    refreshing = promise.finally(() => { refreshing = null; });
    // 刷新结算只由单飞本身收口一次：成功则按原顺序重放，失败则统一弹一次会话失效
    void promise.then((ok) => flushQueue(ok));
  }
  return refreshing;
}

async function flushQueue(ok: boolean) {
  const queued = waitQueue.splice(0, waitQueue.length);
  metric().queued = 0;
  if (!ok) {
    const err = new ApiError(401, '登录已过期，请重新登录');
    queued.forEach((item) => item.reject(err));
    // 只在单飞收口处触发一次；queued 为空（如刷新请求本身失败）也仍需通知 UI 一次
    onSessionExpired?.('登录状态已过期，请重新登录');
    return;
  }
  // 严格按入队原顺序依次重放
  for (const item of queued) {
    try {
      item.resolve(await execute(item.options));
    } catch (e) {
      item.reject(e);
    }
  }
}

/* ---------------- 800ms 合并 ---------------- */
interface InFlight { promise: Promise<unknown>; windowStartedAt: number; subscribers: number; settled: boolean }
const inFlight = new Map<string, InFlight>();
function mergeKey(options: RequestOptions, fullUrl: string) {
  return `${options.method} ${fullUrl} ${JSON.stringify(options.data ?? null)}`;
}

/* ---------------- 实际收发 ---------------- */
async function execute(options: RequestOptions): Promise<unknown> {
  const fullUrl = buildUrl(options.url, options.params);
  const init: RequestInit = {
    method: options.method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (options.auth !== false && tokenStore.access) {
    (init.headers as Record<string, string>).Authorization = `Bearer ${tokenStore.access}`;
  }
  if (options.data !== undefined) init.body = JSON.stringify(options.data);

  const resp = await fetch(fullUrl, init);
  if (resp.status === 401 && options.auth !== false && !options.url.startsWith('/api/auth/')) {
    metric().relayed401++;
    // 进入排队：刷新由单飞统一收口，成功后按原顺序重放，失败时全局只弹一次会话失效
    return new Promise((resolve, reject) => {
      waitQueue.push({ options, resolve, reject });
      metric().queued = waitQueue.length;
      metric().recordEvent('queue', `${options.label || fullUrl} 收到 401，进入刷新队列（深度 ${waitQueue.length}）`);
      void refreshOnce();
    });
  }

  const envelope = (await resp.json().catch(() => ({ code: resp.status, message: '响应解析失败', data: null }))) as ApiEnvelope<unknown>;
  if (!resp.ok || envelope.code !== 0) {
    throw new ApiError(envelope.code || resp.status, envelope.message || '请求失败');
  }
  return envelope.data;
}

/**
 * 统一入口：缓存 -> 合并 -> 执行
 */
export async function request<T>(options: RequestOptions): Promise<T> {
  const m = metric();
  m.totalRequests++;
  m.inFlight++;
  const fullUrl = buildUrl(options.url, options.params);
  const label = options.label || fullUrl;

  try {
    // 1) 版本化缓存命中（仅 GET）
    if (options.cache && options.method === 'GET') {
      const key = cacheKey(options.cache.entity, fullUrl);
      const hit = readCache(key);
      if (hit) {
        m.cacheHits++;
        m.inFlight = Math.max(0, m.inFlight - 1);
        m.recordEvent('cache-hit', `${label} 命中缓存 ${key.split(':').slice(0, 3).join(':')}`);
        return hit.data as T;
      }
    }

    // 2) 800ms 内同参重复触发 -> 合并（无论首请求是否已在途或刚结算，窗口内都共享同一 Promise）
    const key = mergeKey(options, fullUrl);
    const running = inFlight.get(key);
    if (options.merge !== false && running && Date.now() - running.windowStartedAt < MERGE_WINDOW_MS) {
      running.subscribers++;
      m.merged++;
      m.recordEvent('merge', `${label} 与在途请求合并（第 ${running.subscribers} 个订阅者）`);
      // 合并方共享在途 Promise，但各自的 inFlight 计数要在结算时各自回收
      return running.promise.finally(() => {
        m.inFlight = Math.max(0, m.inFlight - 1);
      }) as Promise<T>;
    }

    const now = Date.now();
    const entry: InFlight = { promise: Promise.resolve(), windowStartedAt: now, subscribers: 1, settled: false };
    entry.promise = execute(options)
      .then((data) => {
        if (options.cache && options.method === 'GET') {
          // 先同步后端版本号（首次落版本不 purge，抬版本才清旧 key），再用最终版本键写缓存
          const bundle = data as { cacheVersion?: string } | null;
          if (bundle && typeof bundle.cacheVersion === 'string' && options.cache.entity === 'dicts') {
            setEntityVersion('dicts', bundle.cacheVersion);
          }
          writeCache(cacheKey(options.cache.entity, fullUrl), data, options.cache.ttl);
        }
        return data;
      })
      .finally(() => {
        // 结算后保留条目直到 800ms 窗口结束，使窗口内的重复触发仍可合并；窗口外自然判负
        entry.settled = true;
        window.setTimeout(() => inFlight.delete(key), MERGE_WINDOW_MS);
        m.inFlight = Math.max(0, m.inFlight - 1);
      });

    inFlight.set(key, entry);
    m.recordEvent('request', `${options.method} ${label}`);
    return entry.promise as Promise<T>;
  } catch (e) {
    m.inFlight = Math.max(0, m.inFlight - 1);
    throw e;
  }
}
