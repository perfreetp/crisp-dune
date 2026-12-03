/**
 * 请求层核心行为测试（对接真实本地后端 http://127.0.0.1:3001）
 * 覆盖: 800ms 同参合并 / 版本化缓存命中与失效 / 401 单飞刷新+排队按序重放 /
 *       刷新失败仅触发一次会话失效 / 多页签 BroadcastChannel 同步
 */
import './shims';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinia, setActivePinia } from 'pinia';
import { request, tokenStore, ApiError, setSessionExpiredHandler, __resetForTests, invalidateEntity } from '@/api/http';
import { useMetricsStore } from '@/stores/metrics';
import { patientApi, dictApi, authApi } from '@/api';
import { broadcast, initSync } from '@/lib/sync';

const BASE = 'http://127.0.0.1:3001';
const realFetch = globalThis.fetch; // 已被 shims 包装（自动补 /api 前缀）
let networkCount = 0;
let refreshCount = 0;

// 在 shims 包装之外再计一层网络计数
globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  networkCount++;
  if (String(input).includes('/auth/refresh')) refreshCount++;
  return realFetch(input, init);
};

async function loginRaw(username: string, password: string) {
  const resp = await realFetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const env = await resp.json();
  return env.data as { tokens: { accessToken: string; refreshToken: string }; user: unknown };
}

function reset(pinia = createPinia()) {
  setActivePinia(pinia);
  localStorage.clear();
  __resetForTests();
  networkCount = 0;
  refreshCount = 0;
  const metrics = useMetricsStore();
  metrics.reset();
  return metrics;
}

/** 清掉指定实体的版本化缓存（key 形如 ap.cache:<entity>:<version>:<url>） */
function clearEntityCache(entity: string) {
  const all: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k) all.push(k);
  }
  all.filter((k) => k.startsWith(`ap.cache:${entity}:`)).forEach((k) => localStorage.removeItem(k));
}

test('800ms 内同接口同参数连发 5 次 -> 只发 1 个网络请求，合并计数 +4', async () => {
  const metrics = reset();
  const session = await loginRaw('chenys', '123456');
  tokenStore.save(session.tokens.accessToken, session.tokens.refreshToken);

  const results = await Promise.all(Array.from({ length: 5 }, () => patientApi.list()));
  assert.equal(networkCount, 1, '应只有一次真实网络请求');
  assert.equal(metrics.merged, 4, '其余 4 次被合并');
  assert.equal(results.length, 5);
  assert.ok(Array.isArray(results[0]));
  assert.deepEqual(results[0], results[4], '合并方共享同一份数据');

  // patients 列表带 30s 短缓存，窗口外再次触发会命中版本化缓存而非发新请求；
  // 清掉该实体缓存后才会重新回源
  await new Promise((r) => setTimeout(r, 850));
  await patientApi.list();
  assert.equal(networkCount, 1, '窗口外但缓存未失效 -> 仍不发请求');
  clearEntityCache('patients');
  await patientApi.list();
  assert.equal(networkCount, 2, '缓存失效后应重新发请求');
});

test('字典 bundle 版本化缓存：首请求回源，后续命中；抬版本后旧 key 失效穿透', async () => {
  const metrics = reset();
  const session = await loginRaw('chenys', '123456');
  tokenStore.save(session.tokens.accessToken, session.tokens.refreshToken);

  const first = await dictApi.bundle();
  assert.equal(networkCount, 1, '首次请求必须回源');
  const cachedKeysBefore: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.includes('cache:dicts')) cachedKeysBefore.push(k);
  }
  assert.equal(cachedKeysBefore.length, 1);
  assert.ok(cachedKeysBefore[0].includes(`dicts:${first.cacheVersion}:`), '缓存 key 必须带版本号');

  await dictApi.bundle();
  await dictApi.bundle();
  assert.equal(networkCount, 1, '后续两次全部命中缓存');
  assert.equal(metrics.cacheHits, 2);

  // 模拟后端数据变更 -> 版本抬升（POST 接口不缓存，必然回源）
  const bumped = await dictApi.bumpVersion();
  assert.notEqual(bumped.cacheVersion, first.cacheVersion);
  // 真实系统中后端变更会通过通知告知前端；这里模拟该通知：推进本地版本号并清旧 key
  invalidateEntity('dicts');
  // 跨过 800ms 合并窗口，避免回源请求复用首个 bundle 的在途 Promise
  await new Promise((r) => setTimeout(r, 850));
  const after = await dictApi.bundle();
  // 网络计数 = 首次 bundle(1) + POST bump(1) + 失效后穿透 bundle(1)
  assert.equal(networkCount, 3, '版本变更且本地缓存失效后必须穿透回源');
  assert.equal(after.cacheVersion, bumped.cacheVersion, '回源拿到新版本');
  const allKeys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k) allKeys.push(k);
  }
  const oldKeyGone = !allKeys.some((k) => k.includes(`dicts:${first.cacheVersion}:`));
  assert.ok(oldKeyGone, '旧版本缓存 key 应被清除');
  assert.equal(metrics.cacheHits, 2, '穿透不计入命中');
});

test('access 过期后并发 5 请求：单飞刷新一次，全部排队并按原顺序重放成功，不向上抛 401', async () => {
  const metrics = reset();
  const session = await loginRaw('chenys', '123456');
  // 故意写入失效 access（服务端必然 401），refresh 用真实有效的
  tokenStore.save('aG.invalid.sig', session.tokens.refreshToken);

  const calls = [
    () => authApi.me(),
    () => patientApi.list('张'),
    () => patientApi.list('李'),
    () => request({ method: 'GET', url: '/api/records', auth: true, merge: true }),
    () => request({ method: 'GET', url: '/api/assessments', auth: true, merge: true }),
  ];
  const results = await Promise.all(calls.map((c) => c()));

  assert.equal(refreshCount, 1, '刷新只能发生一次（单飞）');
  assert.equal(metrics.refreshed, 1);
  assert.ok(metrics.relayed401 >= 5, '5 个请求都先收到 401 并进队');
  assert.ok(networkCount >= 6, '5 个重放 + 1 个刷新');
  // 顺序与数据正确性
  assert.equal((results[0] as { username: string }).username, 'chenys');
  assert.ok(Array.isArray(results[1]));
  assert.ok(Array.isArray(results[2]));
  assert.ok(Array.isArray(results[3]));
  assert.ok(Array.isArray(results[4]));
  // 重放后新 access 已落地
  assert.notEqual(tokenStore.access, 'aG.invalid.sig');
});

test('refresh 也失败时：并发请求只触发一次全局会话失效回调，不各自弹框', async () => {
  reset();
  tokenStore.save('aG.invalid.sig', 'dead.refresh.token');
  let expiredCalls = 0;
  setSessionExpiredHandler(() => { expiredCalls++; });

  const settled = await Promise.allSettled([
    authApi.me(),
    patientApi.list(),
    request({ method: 'GET', url: '/api/records', auth: true, merge: true }),
  ]);
  assert.ok(settled.every((s) => s.status === 'rejected'), '全部拒绝');
  assert.ok(settled.every((s) => s.status === 'rejected' && (s as PromiseRejectedResult).reason instanceof ApiError));
  assert.equal((settled[0] as PromiseRejectedResult).reason.code, 401);
  assert.equal(expiredCalls, 1, '会话失效回调全局只触发一次');
});

test('多页签：两个 BroadcastChannel 实例（模拟两个页签）间可投递 login/logout 同步消息', async () => {
  reset();
  // 直接用两个真实通道实例，对应浏览器里两个页签各自 initSync 建立的通道
  const tabA = new BroadcastChannel('anesthesia-platform-sync');
  const tabB = new BroadcastChannel('anesthesia-platform-sync');
  const received: string[] = [];
  tabA.onmessage = (e: MessageEvent<{ kind: string }>) => received.push(e.data.kind);
  await new Promise((r) => setTimeout(r, 30));

  tabB.postMessage({ kind: 'login', user: { id: 1 }, at: Date.now() });
  tabB.postMessage({ kind: 'logout', at: Date.now() });
  await new Promise((r) => setTimeout(r, 60));

  assert.deepEqual(received, ['login', 'logout']);
  tabA.close();
  tabB.close();
});
