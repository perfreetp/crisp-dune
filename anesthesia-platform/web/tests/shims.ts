/**
 * Node 环境垫片：浏览器 API 的内存实现，供请求层在 node:test 中运行
 */
// 内存 localStorage。显式提供 keys()，不依赖 Object.keys —— 打包后私有字段可能被编译成可枚举属性
class MemoryLocalStorage {
  #m = new Map<string, string>();
  get length() { return this.#m.size; }
  getItem(k: string) { return this.#m.has(k) ? this.#m.get(k)! : null; }
  setItem(k: string, v: string) { this.#m.set(k, String(v)); }
  removeItem(k: string) { this.#m.delete(k); }
  clear() { this.#m.clear(); }
  key(i: number) { return [...this.#m.keys()][i] ?? null; }
  keys(): string[] { return [...this.#m.keys()]; }
}
const memoryStorage = new MemoryLocalStorage();
globalThis.localStorage = memoryStorage as unknown as Storage;
// http.ts 使用 window.setTimeout；Node 下把 window 指向全局
const g = globalThis as unknown as Record<string, unknown>;
g.window = globalThis;
// sync.ts 用到 window.addEventListener（storage 兜底通道）
g.addEventListener = () => {};
g.removeEventListener = () => {};
// Node 18+ 自带 BroadcastChannel，无需垫片

// 浏览器里 /api 由 Vite 代理转发；Node 直连后端时统一补全绝对地址与 /api 前缀
const BASE = 'http://127.0.0.1:3001';
const rawFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  let url = String(input);
  if (url.startsWith('/')) url = `${BASE}${url.startsWith('/api') ? '' : '/api'}${url}`;
  else if (url.startsWith(BASE) && !url.includes('/api/')) url = url.replace(BASE, `${BASE}/api`);
  return rawFetch(url, init);
};
