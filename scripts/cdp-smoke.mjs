// 可选的浏览器端到端校验：通过 Chrome DevTools Protocol 驱动无头 Chrome，
// 验证复核退回（含原因/操作人）与农户手机填报（填表+上传照片+提交）的真实前端链路。
// 用法：node scripts/cdp-smoke.mjs （要求本机有 Chrome/Edge，且服务运行在 8791 或 PORT 指定端口）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const BASE = process.env.CDP_BASE || 'http://127.0.0.1:8791';
const DEBUG_PORT = 9223;
const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'orchard-cdp-'));
const photoPath = path.join(tmpProfile, 'evidence.png');
fs.writeFileSync(photoPath, Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'));

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chrome) { console.log('未找到 Chrome/Edge，跳过 CDP 浏览器校验'); process.exit(0); }

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name} ${extra}`); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
  `--remote-debugging-port=${DEBUG_PORT}`, '--remote-allow-origins=*',
  `--user-data-dir=${tmpProfile}`, '--no-first-run', '--no-default-browser-check',
  'about:blank',
], { stdio: 'ignore' });
browser.on('exit', () => {});

async function waitDebugger() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
      if (r.ok) return true;
    } catch { /* wait */ }
    await sleep(300);
  }
  throw new Error('Chrome 调试端口未就绪');
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', rej);
    });
    this.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error('页面 JS 异常: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    }
    return r.result.value;
  }
  async waitFor(expr, timeout = 15000, label = '') {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = await this.eval(expr);
      if (v) return v;
      await sleep(300);
    }
    throw new Error(`等待超时: ${label || expr}`);
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

async function api(path, opts = {}) {
  const r = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(opts.operator ? { 'X-Operator-Id': opts.operator } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => null) };
}

try {
  await waitDebugger();
  const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const pageTarget = list.find((t) => t.type === 'page');
  const cdp = new CDP(pageTarget.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('DOM.enable');

  // ---------- 1. 复核页：切换主管身份 → 退回第一张超限卡片 ----------
  console.log('\n[CDP-1] 主管复核退回流程');
  await cdp.send('Page.navigate', { url: `${BASE}/review` });
  await cdp.waitFor(`document.querySelectorAll('.review-card').length >= 10`, 20000, '复核卡片渲染');
  const beforeCount = await cdp.eval(`document.querySelectorAll('.review-card').length`);
  check(`复核页渲染待复核卡片（当前 ${beforeCount} 张）`, beforeCount >= 10, `got ${beforeCount}`);

  const opSet = await cdp.eval(`(() => {
    const s = document.querySelector('.operator-switch select');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    setter.call(s, 'u-sup-01');
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return s.value;
  })()`);
  check('顶栏身份切换为主管 陈砚', opSet === 'u-sup-01', `got ${opSet}`);

  const cardId = await cdp.eval(`(() => {
    const card = document.querySelectorAll('.review-card')[0];
    const id = card.id;
    card.querySelector('.btn-danger-outline').click();
    return id;
  })()`);
  check('点击第一张卡片的「退回并填写原因」', !!cardId, cardId);

  await cdp.waitFor(`!!document.getElementById(${JSON.stringify(cardId)})?.querySelector('textarea')`, 8000, '退回原因输入框');
  const reason = 'CDP自动化退回：偏差超过15%，请按随机点位重新采样并补拍清晰照片。';
  await cdp.eval(`(() => {
    const card = document.getElementById(${JSON.stringify(cardId)});
    const ta = card.querySelector('textarea');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, ${JSON.stringify(reason)});
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return ta.value;
  })()`);
  await sleep(200);
  await cdp.eval(`document.getElementById(${JSON.stringify(cardId)}).querySelector('.review-decision-box .btn-danger').click()`);
  await cdp.waitFor(`document.querySelectorAll('.review-card').length === ${beforeCount - 1}`, 15000, '退回后队列减一');
  check('退回提交后卡片从待复核队列消失', true);
  await sleep(800);

  const orderId = cardId.replace(/^review-/, '');
  const afterReject = await api(`/api/orders/${orderId}`, { operator: 'u-sup-01' });
  check('后端单据状态=rejected', afterReject.json?.order?.status === 'rejected', afterReject.json?.order?.status);
  check('退回原因已落库', afterReject.json?.order?.rejectReason === reason);
  const rejEvent = afterReject.json?.events?.find((e) => e.action === 'review_reject');
  check('流水记录主管陈砚与时间', rejEvent?.operatorName === '陈砚' && !!rejEvent?.createdAt, JSON.stringify(rejEvent));

  // ---------- 2. 农户手机页：填数 + 上传照片 + 提交 ----------
  console.log('\n[CDP-2] 农户手机填报与幂等提交');
  const targetOrder = 'ord-0002'; // 种子中已下发给周大山的 14 点位单
  await cdp.send('Page.navigate', { url: `${BASE}/m/${targetOrder}` });
  await cdp.waitFor(`document.querySelectorAll('.point-card').length === 14`, 20000, '14 个点位卡片');
  check('手机页渲染 14 个点位', true);
  const farmer = await cdp.eval(`document.querySelector('.m-farmer-select')?.value`);
  check('默认农户为周大山(u-farmer-01)', farmer === 'u-farmer-01', `got ${farmer}`);

  const filled = await cdp.eval(`(() => {
    const inputs = [...document.querySelectorAll('.step-input')];
    inputs.forEach((el, i) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, String(9 + (i % 7) * 2));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return inputs.length;
  })()`);
  check('14 个挂果数已填入', filled === 14, `got ${filled}`);

  // 通过 CDP 给隐藏 file input 设置照片文件；真实流程是逐点位点击拍照槽 → 选图，
  // 这里对 14 个点位依次：点击对应拍照槽（设置 activePhotoIdx）→ 注入文件 → 等待压缩预览
  const doc = await cdp.send('DOM.getDocument', { depth: 0 });
  const q = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input.hidden-file' });
  check('找到隐藏文件输入框', !!q.nodeId);
  for (let i = 0; i < 14; i++) {
    await cdp.eval(`document.querySelectorAll('.photo-slot')[${i}].click()`);
    await sleep(300); // 等待 React 提交 activePhotoIdx 状态与 onChange 闭包
    await cdp.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [photoPath] });
    await cdp.waitFor(`document.querySelectorAll('.photo-slot-filled').length === ${i + 1}`, 15000, `第 ${i + 1} 张照片处理完成`);
  }
  check('14 个点位照片均已就绪（Canvas 压缩预览）', true);
  const ready = await cdp.eval(`document.querySelector('.m-submit-bar .btn-primary')?.disabled === false`);
  check('提交按钮已可用（全部完成）', ready === true);

  await cdp.eval(`document.querySelector('.m-submit-bar .btn-primary').click()`);
  await cdp.waitFor(`!!document.querySelector('.m-success')`, 20000, '成功页出现');
  const successText = await cdp.eval(`document.querySelector('.m-success')?.innerText || ''`);
  check('出现提交成功页', successText.includes('提交成功'), successText.slice(0, 120));
  check('成功页展示汇总', /挂果总数|平均/.test(successText));
  await sleep(500);

  const afterSubmit = await api(`/api/orders/${targetOrder}`);
  check('后端状态=submitted', afterSubmit.json?.order?.status === 'submitted', afterSubmit.json?.order?.status);
  check('落库 14 条点位', afterSubmit.json?.points?.length === 14, `got ${afterSubmit.json?.points?.length}`);
  check('点位照片为上传落盘的 jpg', afterSubmit.json?.points?.[0]?.photoUrl?.startsWith('/uploads/photos/ord-0002/'), afterSubmit.json?.points?.[0]?.photoUrl);
  const submitEvents = afterSubmit.json?.events?.filter((e) => e.action === 'submit') || [];
  check('提交流水仅 1 条（UI 单次提交）', submitEvents.length === 1, `got ${submitEvents.length}`);
  check('提交操作人记录为农户周大山', submitEvents[0]?.operatorName === '周大山');

  cdp.close();
} catch (e) {
  fail++;
  console.error('\n💥 CDP 校验异常:', e.message || e);
  try { console.error('页面状态:', await (async () => { return ''; })()); } catch { /* ignore */ }
} finally {
  browser.kill();
  try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { /* ignore */ }
  console.log(`\nCDP 浏览器校验结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
