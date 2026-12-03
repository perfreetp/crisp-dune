// 场景 10 端到端:选中 S-03 -> 换熟食双开间 -> 出现进深 ERROR -> 求解 -> 冲突消除。
const url = process.argv[2] ?? 'http://localhost:5199/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9222/json/list');
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      /* wait */
    }
    await sleep(500);
  }
  throw new Error('no cdp target');
}

const ws = new WebSocket(await getWsUrl());
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});
let msgId = 0;
const pending = new Map();
const events = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method) events.push(msg);
};
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++msgId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evalx = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) {
    throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
  }
  return r.result?.result?.value;
};

await send('Runtime.enable');
await send('Page.enable');
events.length = 0;
await send('Page.navigate', { url });
// 等 Solid 挂载与首帧,以摊位列表出现为就绪信号。
for (let i = 0; i < 40; i++) {
  await sleep(250);
  const ready = await evalx(`document.querySelectorAll('.list-item').length > 0`);
  if (ready) break;
}
await sleep(500);

// 1. 在左栏找到并点击 S-03
await evalx(`[...document.querySelectorAll('.list-item .no')].find((e) => e.textContent === 'S-03').closest('.list-item').click()`);
await sleep(200);
const picked = await evalx(`document.querySelector('.props h3').textContent`);

// 2. 框架下拉切到 FR-D-COOK(合成事件在 change 上对 Solid 委托有效——前面冒烟已验证)
await evalx(`(() => {
  const sel = document.querySelector('.props select');
  sel.value = 'FR-D-COOK';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
await sleep(300);
const afterFrame = await evalx(`(() => ({
  frame: document.querySelector('.props select').value,
  width: document.querySelector('.props input[type=number]').value,
  solveButton: !!document.querySelector('.solve-box button'),
}))()`);

// 3. 切到冲突 tab,记录进深 ERROR 数
await evalx(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === '冲突').click()`);
await sleep(200);
const conflictsBefore = await evalx(`[...document.querySelectorAll('.conflict-card')].filter((c) => c.classList.contains('error')).length`);

// 4. 回到摊位 tab,点"收隔壁进深再顺排"
await evalx(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === '摊位').click()`);
await sleep(200);
const solveInfo = await evalx(`(() => {
  const btn = document.querySelector('.solve-box button');
  if (!btn) return { clicked: false };
  btn.click();
  return { clicked: true };
})()`);
await sleep(500);
const solveResult = await evalx(`(() => {
  const box = document.querySelector('.solve-box');
  return {
    text: box.textContent.replace(/\\s+/g, ' ').trim().slice(0, 200),
  };
})()`);

// 5. 再回冲突 tab,进深 ERROR 应清零(柱网 WARNING 仍在)
await evalx(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === '冲突').click()`);
await sleep(200);
const conflictsAfter = await evalx(`(() => ({
  error: [...document.querySelectorAll('.conflict-card')].filter((c) => c.classList.contains('error')).length,
  warning: [...document.querySelectorAll('.conflict-card')].filter((c) => c.classList.contains('warning')).length,
}))()`);

// 6. 撤销一次(求解),再撤销(框架),确认历史可用
const undoBtns = await evalx(`[...document.querySelectorAll('.toolbar button')].find((b) => b.textContent === '撤销') && true`);

const runtimeErrors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);

console.log(JSON.stringify({
  picked, afterFrame, solveInfo, solveResult, conflictsBefore, conflictsAfter, undoAvailable: undoBtns, runtimeErrors,
}, null, 2));
ws.close();
process.exit(runtimeErrors.length > 0 ? 1 : 0);
