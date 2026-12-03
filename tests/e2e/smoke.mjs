/**
 * 端到端冒烟测试（playwright-core + 本机缓存 Chromium）：
 * 1. 自定义元素全部注册
 * 2. 载入样例 → 外圆/方孔识别成功
 * 3. Paper 画布出现栅格与尺寸线
 * 4. 校验无错误并导出转曲 SVG（含 path 字形）
 */
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = 4179;
const EXE = path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1255', 'chrome-win64', 'chrome.exe');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.json': 'application/json' };

function serve() {
  return createServer(async (req, res) => {
    try {
      let url = (req.url ?? '/').split('?')[0];
      if (url === '/') url = '/index.html';
      const fp = path.join(root, url);
      if (!existsSync(fp)) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] ?? 'application/octet-stream' });
      res.end(await readFile(fp));
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  }).listen(PORT);
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const failures = [];
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) failures.push(name);
};

const server = serve();
const browser = await chromium.launch({ executablePath: EXE, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));

try {
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => customElements.get('app-shell') && document.querySelector('app-shell')?.shadowRoot?.childElementCount > 0,
    { timeout: 10000 },
  );
  await sleep(500);

  const registered = await page.evaluate(() =>
    ['app-shell', 'side-panel', 'plate-canvas', 'overlay-dialog', 'detail-loupe', 'validation-panel', 'geometry-editor']
      .every(t => customElements.get(t) !== undefined));
  check('全部自定义元素已注册', registered);

  // 载入样例（穿透 ShadowRoot 点击）
  await page.evaluate(() => {
    const btn = document.querySelector('app-shell').shadowRoot.querySelector('[data-act="sample"]');
    btn.click();
  });
  await sleep(2500); // 等待识别与渲染

  const state = await page.evaluate(() => {
    const rec = JSON.parse(localStorage.getItem('coin-catalog-plate:v1') ?? '{}');
    const r = rec.records?.[0];
    return {
      count: rec.records?.length ?? 0,
      kinds: (r?.images ?? []).map(i => i.kind),
      geom: r?.images?.find(i => i.kind === 'obverse')?.geom ?? null,
      m: r?.measurements ?? null,
    };
  });
  check('样例四视图全部入库', state.count === 1 && state.kinds.length === 4, JSON.stringify(state.kinds));
  check('正面外圆自动识别', !!state.geom && state.geom.r > 100, state.geom ? `r=${state.geom.r.toFixed(1)}` : 'null');
  check('方孔内壁识别', !!state.geom?.hole, state.geom?.hole ? `side=${state.geom.hole.w.toFixed(1)}` : 'null');
  check('卡尺读数一位小数', state.m && state.m.diameter === 24.6 && state.m.thickness === 1.4, JSON.stringify(state.m));
  check('重量读数两位小数', state.m && state.m.weight === 3.86);

  // Paper 画布对象数（线段在 Paper 中 className 为 Path，按两段 segments 识别）
  const paperStats = await page.evaluate(() => {
    const pv = document.querySelector('app-shell').shadowRoot.querySelector('plate-canvas').plateView;
    const items = pv.paper.project.getItems({});
    const rasters = items.filter(i => i.className === 'Raster').length;
    const texts = items.filter(i => i.className === 'PointText').length;
    const lineShapes = items.filter(i => i.className === 'Path' && i.segments?.length === 2).length;
    return { total: items.length, rasters, texts, lines: lineShapes };
  });
  check('Paper 已渲染栅格（>=4）', paperStats.rasters >= 4, JSON.stringify(paperStats));
  check('Paper 已渲染文字注记', paperStats.texts >= 6, `texts=${paperStats.texts}`);
  check('Paper 已绘制尺寸线', paperStats.lines >= 6, `lines=${paperStats.lines}`);

  // 打开放大镜与叠合弹窗
  await page.evaluate(() => document.querySelector('app-shell').shadowRoot.querySelector('[data-act="loupe"]').click());
  await sleep(400);
  check('字口放大镜弹窗挂载', await page.evaluate(() => !!document.querySelector('detail-loupe')));
  await page.evaluate(() => document.querySelector('detail-loupe').shadowRoot.querySelector('[data-act="close"]').click());
  await sleep(200);
  await page.evaluate(() => document.querySelector('app-shell').shadowRoot.querySelector('[data-act="overlay"]').click());
  await sleep(400);
  check('拓片叠合弹窗挂载', await page.evaluate(() => !!document.querySelector('overlay-dialog')));
  await page.evaluate(() => document.querySelector('overlay-dialog').shadowRoot.querySelector('[data-act="close"]').click());

  // 校验并导出
  await page.evaluate(() => document.querySelector('app-shell').shadowRoot.querySelector('[data-act="validate-export"]').click());
  await sleep(600);
  const panelInfo = await page.evaluate(() => {
    const p = document.querySelector('validation-panel');
    if (!p) return null;
    const exportBtn = p.shadowRoot.querySelector('[data-act="export"]');
    return {
      issues: p.shadowRoot.querySelectorAll('.issue').length,
      exportDisabled: exportBtn.disabled,
    };
  });
  check('校验面板出现且导出可用', !!panelInfo && !panelInfo.exportDisabled, JSON.stringify(panelInfo));

  // 拦截下载
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }),
    page.evaluate(() => document.querySelector('validation-panel').shadowRoot.querySelector('[data-act="export"]').click()),
  ]);
  const svgPath = path.join(process.cwd(), 'tests', 'smoke-export.svg');
  await download.saveAs(svgPath);
  const svg = await readFile(svgPath, 'utf8');
  check('导出为 A4 尺寸 SVG', svg.includes('viewBox="0 0 595.28 841.89"'));
  check('文字已转曲为 path', (svg.match(/<path /g) ?? []).length > 10, `paths=${(svg.match(/<path /g) ?? []).length}`);
  check('栅格内嵌 dataURL', svg.includes('xlink:href="data:image') || svg.includes('href="data:image'));
  check('SVG 含 300dpi 元信息', svg.includes('"exportDpi":300'));

  check('浏览器控制台无错误', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('冒烟流程异常', false, String(e));
} finally {
  await browser.close();
  server.close();
}

if (failures.length) { console.error(`\n${failures.length} 项失败`); process.exit(1); }
console.log('\n全部冒烟检查通过');
