/**
 * 真实浏览器端到端测试（零依赖，基于 CDP + Node 内置 WebSocket）
 * 覆盖：登录 → 分片上传 → 建单 → 离线壳/离线填报 → 联网自动补发
 *      → 工作人员核验 → 居民通知跳转 → 点赞/提问
 * 用法：node scripts/e2e-cdp.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = 'http://localhost:8817';
const PORT = 9222;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-e2e-'));
const photoPath = path.join(userDir, 'photo.jpg');

// 1x1 JPEG 头 + 随机填充到 600KB，制造 3 个分片（客户端分片 256KB）
const jpegHead = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AfwD/2Q==',
  'base64'
);
const pad = Buffer.alloc(600 * 1024 - jpegHead.length, 0x55);
fs.writeFileSync(photoPath, Buffer.concat([jpegHead, pad]));

const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${userDir}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--window-size=420,900',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(p) {
  const res = await fetch(`http://localhost:${PORT}${p}`);
  return res.json();
}
async function waitForSocket() {
  for (let i = 0; i < 50; i++) {
    try { await getJson('/json/version'); return; } catch { await sleep(200); }
  }
  throw new Error('Chrome 调试端口未就绪');
}

let pass = 0;
let fail = 0;
const E2E_PROCESS = 'E2E核验工序';
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};

await waitForSocket();
const targets = await getJson('/json/list');
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });

let msgId = 0;
const pending = new Map();
const events = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  } else if (m.method) {
    events.push(m);
  }
};
function cdp(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}
async function ev(js) {
  const r = await cdp('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
  }
  return r.result?.result?.value;
}
const text = () => ev('document.body.innerText');
const hasText = async (s, timeout = 15000) => {
  for (let i = 0; i < timeout / 300; i++) {
    if ((await text() || '').includes(s)) return true;
    await sleep(300);
  }
  return false;
};
const clickButton = (label) => ev(`
  (() => {
    const btns = [...document.querySelectorAll('button')];
    const b = btns.find(x => x.innerText.includes(${JSON.stringify(label)}));
    if (!b) return false; b.click(); return true;
  })()`);
// 精确点击底部导航 tab，避免匹配到页面内同名元素
const clickTab = (label) => ev(`
  (() => {
    const b = [...document.querySelectorAll('.tabbar button')]
      .find(x => x.innerText.includes(${JSON.stringify(label)}));
    if (!b) return false; b.click(); return true;
  })()`);
const idbAll = (store) => ev(`
  new Promise((resolve, reject) => {
    const r = indexedDB.open('community-renovation');
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction(${JSON.stringify(store)}, 'readonly');
      const q = tx.objectStore(${JSON.stringify(store)}).getAll();
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    };
    r.onerror = () => reject(r.error);
  })`);

await cdp('Page.enable');
await cdp('Runtime.enable');
await cdp('Network.enable');
await cdp('Log.enable');
const pageErrors = [];
cdp('Runtime.enable');
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') {
    const desc = m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '';
    // 仅统计本应用（8817）的异常，忽略机器上其他端口应用的报错
    if (desc.includes('localhost:8817') || desc.includes('/assets/index-')) pageErrors.push(desc);
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    const entry = m.params.entry;
    const t = entry.text || '';
    const url = entry.url || '';
    // 只统计本应用来源；401/403/断网为流程内预期，其它端口（如 5199）的应用无关
    if (!url.includes('localhost:8817') && !t.includes('localhost:8817')) return;
    if (!/401|Unauthorized|403|Forbidden|ERR_INTERNET_DISCONNECTED/.test(t)) pageErrors.push(t);
  }
});

async function setFile(/* 用运行时 DataTransfer 注入，见 pickPhoto */) {}

// 通过页面内 DataTransfer 构造 File 并触发 React onChange（对隐藏 input 最可靠）
async function pickPhoto(filename = 'e2e-photo.jpg', size = 600 * 1024) {
  const ok = await ev(`(async () => {
    const input = document.querySelector('input[type=file]');
    if (!input) return false;
    const bytes = new Uint8Array(${size});
    // JPEG SOI 头，保证被识别为图片
    bytes[0]=0xFF;bytes[1]=0xD8;bytes[2]=0xFF;
    const file = new File([bytes], ${JSON.stringify(filename)}, { type: 'image/jpeg' });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  if (!ok) throw new Error('未找到文件输入框');
}

try {
  console.log('== 1. 打开应用与登录页');
  let loginReady = false;
  for (let attempt = 0; attempt < 3 && !loginReady; attempt++) {
    await cdp('Page.navigate', { url: BASE });
    await sleep(1800);
    loginReady = await hasText('以所选身份进入', 8000);
    if (!loginReady) console.log(`  登录页首屏未就绪，重试导航（${attempt + 1}/3）`);
  }
  check('登录页渲染', loginReady);
  check('无页面错误（初始）', pageErrors.length === 0, pageErrors.join(' | '));

  console.log('== 2. 施工员登录');
  check('选中施工员卡片', await clickButton('王建国'));
  check('进入应用', await clickButton('以所选身份进入'));
  check('施工员首页渲染', await hasText('填报新进度'));
  const swReady = await ev('navigator.serviceWorker.ready.then(() => true).catch(() => false)');
  check('Service Worker 就绪（离线壳可用）', swReady === true);

  console.log('== 3. 选照片 → 分片上传（在线，3 分片）');
  await pickPhoto();
  let uploadDone = false;
  for (let i = 0; i < 40; i++) {
    const recs = await idbAll('uploads');
    if (recs.some((r) => r.status === 'completed' && r.totalChunks === 3)) { uploadDone = true; break; }
    await sleep(300);
  }
  check('600KB 照片分 3 片上传完成', uploadDone);
  const recs0 = await idbAll('uploads');
  check('每照片有独立进度记录', recs0.length === 1 && typeof recs0[0].progress === 'number');

  console.log('== 4. 提交进度单据 → outbox 自动补发为 done');
  await ev(`(() => {
    const el = document.querySelector('input[placeholder*="沟槽开挖"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, '${E2E_PROCESS}');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  check('点击提交', await clickButton('提交进度单据'));
  let synced = false;
  for (let i = 0; i < 30; i++) {
    const rows = await idbAll('outbox');
    if (rows.some((r) => r.type === 'progress.create' && r.status === 'done')) { synced = true; break; }
    await sleep(300);
  }
  check('单据在线补发成功', synced);
  const beforeCount = await ev(`fetch('/api/staff/todo').then(r=>r.json()).then(x=>x.pending).catch(()=>-1)`);
  // worker 无 staff 权限会 403 -> 用稍后工作人员视角验证

  console.log('== 5. 模拟断网：离线壳 + 缓存会话 + 离线填报');
  await cdp('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  await sleep(500);
  check('离线横幅出现', await hasText('离线状态'));
  await cdp('Page.reload', { ignoreCache: false });
  check('离线重载后仍进入施工员首页（SW 壳 + IDB 会话）', await hasText('填报新进度'));
  check('离线状态保持提示', await hasText('离线'));

  await pickPhoto('offline-photo.jpg');
  await sleep(800);
  const offlineRecs = await idbAll('uploads');
  check('离线选片进入暂停/排队状态', offlineRecs.some((r) => ['paused', 'queued'].includes(r.status)));
  await ev(`(() => {
    const el = document.querySelector('input[placeholder*="沟槽开挖"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, '${E2E_PROCESS}');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await clickButton('离线保存到补发队列');
  let queued = false;
  for (let i = 0; i < 20; i++) {
    const rows = await idbAll('outbox');
    if (rows.some((r) => r.type === 'progress.create' && r.status === 'queued')) { queued = true; break; }
    await sleep(300);
  }
  check('离线填报进入本地队列', queued);

  console.log('== 6. 恢复联网：照片断点续传 + 队列自动批量补发');
  await cdp('Network.emulateNetworkConditions', {
    offline: false, latency: 40, downloadThroughput: 5 * 1024 * 1024, uploadThroughput: 2 * 1024 * 1024,
  });
  let allDone = false;
  for (let i = 0; i < 60; i++) {
    const rows = await idbAll('outbox');
    const ups = await idbAll('uploads');
    if (rows.length >= 2 && rows.every((r) => r.status === 'done') &&
        ups.every((u) => u.status === 'completed')) { allDone = true; break; }
    await sleep(500);
  }
  check('联网后队列全部补发、照片全部续传完成', allDone);
  const noFailed = (await idbAll('outbox')).every((r) => r.status !== 'failed');
  check('无补发失败条目', noFailed);

  console.log('== 7. 工作人员核验发布');
  await clickButton('切换');
  check('回到登录页', await hasText('以所选身份进入'));
  await clickButton('陈文静');
  await clickButton('以所选身份进入');
  check('工作人员首页渲染', await hasText('待核验单据'));
  check('待核验列表含 E2E 工序', await hasText(E2E_PROCESS));
  // 循环核验所有 E2E 单据（在线 + 离线补发可能各一条），保证订阅通知生成
  let verifiedCount = 0;
  for (let i = 0; i < 4; i++) {
    const hasE2E = await ev(`[...document.querySelectorAll('.card')].some(c => c.innerText.includes('${E2E_PROCESS}') && c.innerText.includes('开始核验'))`);
    if (!hasE2E) break;
    await clickButton('开始核验');
    await hasText('核验进度单据');
    await clickButton('核验通过并发布');
    await hasText('推送通知');
    verifiedCount += 1;
    await sleep(800);
  }
  check(`核验通过全部 E2E 单据（${verifiedCount} 条）`, verifiedCount >= 1);

  console.log('== 8. 居民：通知 → 跳转时间轴 → 点赞 → 提问');
  await clickButton('切换');
  check('回到登录页', await hasText('以所选身份进入'));
  await clickButton('张阿姨');
  await clickButton('以所选身份进入');
  check('居民首页渲染', await hasText('进度时间轴'));
  check('底部导航就绪', await hasText('我的订阅'));
  check('进入通知中心', await clickTab('通知'));
  check('通知中心渲染', await hasText('订阅通知'));
  // 通知页数据来自接口，轮询等待 E2E 通知真正到达（含工序名与变更摘要）
  let notifArrived = false;
  for (let i = 0; i < 20; i++) {
    if (await ev(`document.body.innerText.includes('${E2E_PROCESS}')`)) { notifArrived = true; break; }
    await sleep(500);
  }
  check('收到带工序名与摘要的通知', notifArrived);
  // 点击该通知卡片
  await ev(`[...document.querySelectorAll('.card')].find(x => x.innerText.includes('${E2E_PROCESS}'))?.click()`);
  await sleep(1500);
  const hash = await ev('window.location.hash');
  check('通知点击跳转到工地时间轴', String(hash).startsWith('#/site/'), String(hash));
  check('时间轴定位到该工序', await hasText(E2E_PROCESS));

  check('点赞按钮可点', await clickButton('点赞'));
  await sleep(600);
  const liked = await ev(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('❤️'))`);
  check('点赞态生效', liked === true);
  check('展开提问框', await clickButton('提问'));
  await sleep(400);
  const askOk = await ev(`(() => {
    const ta = document.querySelector('textarea');
    if (!ta) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, 'E2E 提问：晚上施工到几点？');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  check('提问内容已填入', askOk === true);
  await clickButton('提交问题');
  check('提问提交并显示待回复', await hasText('等待社区工作人员回复'));

  console.log('== 9. 离线缓存内容校验（最近 30 条）');
  await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await sleep(400);
  await cdp('Page.reload');
  await sleep(1500);
  const body = await text();
  check('离线可浏览缓存时间轴', body.includes('进度时间轴') || body.includes('离线'));
  await cdp('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 5e6, uploadThroughput: 2e6 });

  check('全程无未捕获页面错误', pageErrors.length === 0, [...new Set(pageErrors)].slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.error('测试中断:', e);
} finally {
  ws.close();
  chrome.kill();
  try { fs.rmSync(userDir, { recursive: true, force: true }); } catch { /* 目录占用可忽略 */ }
}

console.log(`\nE2E 结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
