/* 社区改造进度播报 Service Worker
 * 策略：
 *  - 构建产物（/assets/*、/index.html）：预缓存，离线直出
 *  - API GET：网络优先，失败回退 IndexedDB 缓存（由页面写入），SW 不重复存
 *  - 上传文件/照片：缓存优先（stale-while-revalidate），离线浏览已缓存照片
 *  - 非 GET 请求一律不拦截，交给页面队列处理
 */
const VERSION = 'cw-v2';
const SHELL_CACHE = `${VERSION}-shell`;
const MEDIA_CACHE = `${VERSION}-media`;
const CORE_ASSETS = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// 运行时把构建产物与壳资源纳入预缓存（首次在线访问后离线可用）
async function cacheShell(req) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch {
    return hit;
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => ![SHELL_CACHE, MEDIA_CACHE].includes(k)).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 1. 带 hash 的构建产物：cache-first（immutable）
  if (/^\/assets\//.test(url.pathname)) {
    event.respondWith(cacheShell(req));
    return;
  }

  // 1b. 壳内固定资源（manifest/icon）：cache-first
  if (url.pathname === '/manifest.webmanifest' || url.pathname === '/icon.svg' || url.pathname === '/favicon.ico') {
    event.respondWith(cacheShell(req));
    return;
  }

  // 2. 照片等上传媒体：stale-while-revalidate，保证离线可见
  if (url.pathname.startsWith('/uploads/')) {
    event.respondWith(
      caches.match(req).then((hit) => {
        const network = fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(MEDIA_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }).catch(() => hit);
        return hit || network;
      })
    );
    return;
  }

  // 3. API GET：网络优先，离线时标记 offline 让页面走 IndexedDB
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(`api:${url.pathname}${url.search}`, copy));
        }
        return res;
      }).catch(async () => {
        const cached = await caches.match(`api:${url.pathname}${url.search}`);
        if (cached) return cached;
        return new Response(JSON.stringify({ offline: true, items: [], hasMore: false }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );
    return;
  }

  // 4. 导航：缓存优先，保证离线/弱网下应用壳一定能启动（PWA app-shell 模式）
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('/index.html').then((shell) => shell || fetch(req).catch(() => caches.match('/')))
    );
  }
});
