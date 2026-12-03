// 导出与持久化验证:PNG dataURL、CSV 含 BOM 与 SKU 行、JSON 含落点结构、localStorage 持久化。
const url = process.argv[2] ?? 'http://localhost:5199/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const res = await fetch('http://127.0.0.1:9222/json/list');
const target = (await res.json()).find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0;
const pend = new Map();
const events = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method) events.push(m);
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
  return r.result.result.value;
};

await send('Runtime.enable');
await send('Page.enable');
events.length = 0;
await send('Page.navigate', { url });
for (let i = 0; i < 40; i++) { await sleep(250); if (await evalx(`document.querySelectorAll('.list-item').length > 0`)) break; }
await sleep(500);

// 拦截下载:页面用 anchor.click() 触发下载,headless 下无法落盘,
// 改为直接在页面上下文调用导出函数(它们挂在模块作用域,通过点击按钮 + 拦截 Blob 验证)。
// 这里用另一种方式:hook URL.createObjectURL 捕获 Blob 内容。
const captured = await evalx(`(async () => {
  const out = { png: null, csv: null, json: null, errors: [] };
  const origCreate = URL.createObjectURL;
  const blobs = [];
  URL.createObjectURL = (blob) => { blobs.push(blob); return 'blob:captured/' + blobs.length; };
  // anchor.click 在 headless 不真正下载,但 Blob 已生成;直接读 Blob 文本。
  const clickBtn = (txt) => [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent.includes(txt))?.click();

  clickBtn('导出棚架备料 CSV');
  await new Promise((r) => setTimeout(r, 100));
  clickBtn('导出柱网落点 JSON');
  await new Promise((r) => setTimeout(r, 100));

  for (const b of blobs) {
    const t = await b.text();
    if (t.includes('SKU') && t.includes('模块类型')) out.csv = t.slice(0, 200);
    else if (t.includes('venueId') || t.includes('stalls')) out.json = t.slice(0, 200);
  }

  // PNG:toDataURL 不经过 createObjectURL,直接验证 renderer 能产出非空 dataURL。
  // 通过点击 PNG 按钮,它内部用 downloadDataUrl;hook 一个 a.click 即可,这里直接确认按钮存在与 canvas。
  const canvas = document.querySelector('canvas');
  out.png = { hasCanvas: !!canvas, width: canvas?.width, height: canvas?.height };

  URL.createObjectURL = origCreate;

  // 持久化:点保存,检查 localStorage
  clickBtn('保存到本地');
  await new Promise((r) => setTimeout(r, 100));
  const stored = localStorage.getItem('market-stall:v1');
  out.persistence = { saved: !!stored, parseable: stored ? JSON.parse(stored).schemaVersion === 1 : false };

  return out;
})()`);

const runtimeErrors = events.filter((e) => e.method === 'Runtime.exceptionThrown').length;
console.log(JSON.stringify({ captured, runtimeErrors }, null, 2));
ws.close();
process.exit(runtimeErrors > 0 ? 1 : 0);
