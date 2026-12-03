// 无头浏览器冒烟脚本:通过 CDP 验证真实浏览器运行时(无新依赖,Node 内置 WebSocket)。
// 用法:node scripts/smoke.mjs <url>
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
      /* 等浏览器起来 */
    }
    await sleep(500);
  }
  throw new Error('连不上 Chrome 调试端口 9222 的页面 target');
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
  } else if (msg.method) {
    events.push(msg);
  }
};

function send(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression, awaitPromise = true) {
  const r = await send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
  });
  if (r.result?.exceptionDetails) {
    throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text));
  }
  return r.result?.result?.value;
}

await send('Runtime.enable');
await send('Page.enable');
// 清空连接前可能积压的其他 target/旧页面事件,只统计本次导航后的事件。
events.length = 0;
await send('Page.navigate', { url });

// 等 Solid 挂载与 three 首帧。
await sleep(4000);

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);
const consoleErrors = events
  .filter((e) => e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')
  .map((e) => e.params.args.map((a) => a.value ?? a.description ?? '').join(' '));

const summary = await evaluate(`(() => {
  const q = (sel) => document.querySelectorAll(sel).length;
  const text = (sel) => document.querySelector(sel)?.textContent ?? null;
  return {
    title: document.title,
    toolbarButtons: q('.toolbar button'),
    tabs: q('.tabs button'),
    stallItems: q('.list-item'),
    canvas: q('canvas'),
    aisleText: text('.aisle-bar'),
    firstStallNo: document.querySelector('.list-item .no')?.textContent ?? null,
    conflictCards: q('.conflict-card'),
  };
})()`);

// 交互 1:点第一个摊位,右栏应出现属性面板。
await evaluate(`document.querySelector('.list-item').click()`);
await sleep(300);
const afterPick = await evaluate(`(() => ({
  propsHeading: document.querySelector('.props h3')?.textContent ?? null,
  frameSelects: document.querySelectorAll('.props select').length,
  dimInputs: document.querySelectorAll('.props input[type=number]').length,
  selectedRows: document.querySelectorAll('.list-item.selected').length,
}))()`);

// 交互 2:把选中摊框架切成双开间(select 第一个 FR-D-* 选项)。
await evaluate(`(() => {
  const sel = document.querySelector('.props select');
  const opt = [...sel.options].find((o) => o.value.startsWith('FR-D'));
  sel.value = opt.value;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
await sleep(300);
const afterFrame = await evaluate(`(() => ({
  selectedValue: document.querySelector('.props select')?.value ?? null,
  portChips: [...document.querySelectorAll('.props .port-chip')].map((e) => e.textContent),
  widthInput: document.querySelector('.props input[type=number]')?.value ?? null,
}))()`);

// 交互 3:切到冲突 tab,确认冲突面板有内容。
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === '冲突').click()`);
await sleep(200);
const conflictTab = await evaluate(`(() => ({
  cards: document.querySelectorAll('.conflict-card').length,
  bodyText: document.querySelector('.tab-body')?.textContent?.slice(0, 60) ?? null,
}))()`);

// 交互 4:切回摊位 tab,切到排 tab 并选中一排。
await evaluate(`[...document.querySelectorAll('.tabs button')].find((b) => b.textContent === '排').click()`);
await sleep(200);
await evaluate(`document.querySelector('.tab-body .list-item').click()`);
await sleep(200);
const rowProps = await evaluate(`(() => ({
  templateButtons: [...document.querySelectorAll('.template-btns button')].map((b) => b.textContent.trim().split('\\n')[0]),
}))()`);

const report = { summary, afterPick, afterFrame, conflictTab, rowProps, runtimeErrors: errors, consoleErrors };
console.log(JSON.stringify(report, null, 2));

const hardErrors = errors.length + consoleErrors.filter((t) => !t.includes('favicon')).length;
ws.close();
process.exit(hardErrors > 0 ? 1 : 0);
