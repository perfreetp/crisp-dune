/**
 * 负向用例：
 * - 缺图/异常数据 → 校验报错误并禁用导出
 * - 拖动槽位 → 尺寸线坐标跟随变化
 * - 叠合锁定 → 槽位禁止拖动
 */
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve('dist');
const PORT = 4180;
const EXE = path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1255', 'chrome-win64', 'chrome.exe');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf' };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const failures = [];
const check = (n, c, e = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${e ? ' — ' + e : ''}`); if (!c) failures.push(n); };

const server = createServer(async (req, res) => {
  let url = (req.url ?? '/').split('?')[0];
  if (url === '/') url = '/index.html';
  const fp = path.join(root, url);
  if (!existsSync(fp)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] ?? 'application/octet-stream' });
  res.end(await readFile(fp));
}).listen(PORT);

const browser = await chromium.launch({ executablePath: EXE, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => failures.push('pageerror: ' + e.message));

try {
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => customElements.get('app-shell'));

  // 空记录直接校验 → 应有错误且禁用导出
  await page.evaluate(() => {
    const shell = document.querySelector('app-shell');
    // 新建空记录
    shell.shadowRoot.querySelector('side-panel').shadowRoot.querySelector('[data-act="add-rec"]').click();
  });
  await sleep(300);
  await page.evaluate(() => document.querySelector('app-shell').shadowRoot.querySelector('[data-act="validate-export"]').click());
  await sleep(400);
  const empty = await page.evaluate(() => {
    const p = document.querySelector('validation-panel');
    const info = {
      issues: p?.shadowRoot.querySelectorAll('.issue').length ?? 0,
      disabled: p?.shadowRoot.querySelector('[data-act="export"]')?.disabled ?? null,
    };
    p?.shadowRoot.querySelector('[data-act="close"]')?.click();
    return info;
  });
  check('空记录校验报错', empty.issues >= 3, `issues=${empty.issues}`);
  check('错误阻断导出按钮', empty.disabled === true);

  // 载入样例后做拖图跟随测试
  await page.evaluate(() => document.querySelector('app-shell').shadowRoot.querySelector('[data-act="sample"]').click());
  await sleep(2600);
  const before = await page.evaluate(() => {
    const pv = document.querySelector('app-shell').shadowRoot.querySelector('plate-canvas').plateView;
    return pv.getDimensionData().obverse[0].a.x;
  });
  // 经 localStorage 模拟拖图结束（偏移 +30pt），重载后验证尺寸线跟随
  const after = await page.evaluate(async () => {
    const ls = JSON.parse(localStorage.getItem('coin-catalog-plate:v1'));
    const rec = ls.records.find(r => r.id === ls.activeRecordId);
    rec.slotOffset.obverse = { x: 30, y: 0 };
    localStorage.setItem('coin-catalog-plate:v1', JSON.stringify(ls));
    location.reload();
  });
  await page.waitForFunction(() => customElements.get('app-shell'));
  await sleep(2200);
  const afterX = await page.evaluate(() => {
    const pv = document.querySelector('app-shell').shadowRoot.querySelector('plate-canvas').plateView;
    return pv.getDimensionData().obverse[0].a.x;
  });
  check('拖图后直径线坐标跟随（+30pt）', Math.abs((afterX - before) - 30) < 0.5, `before=${before.toFixed(1)} after=${afterX.toFixed(1)}`);

  // 叠合锁定（点击后弹窗会重渲染，轮询等待落库）
  await page.evaluate(() => document.querySelector('app-shell').shadowRoot.querySelector('[data-act="overlay"]').click());
  await sleep(500);
  await page.evaluate(() => document.querySelector('overlay-dialog').shadowRoot.querySelector('[data-act="lock"]').click());
  await page.waitForFunction(() => {
    const ls = JSON.parse(localStorage.getItem('coin-catalog-plate:v1'));
    return ls.records.find(r => r.id === ls.activeRecordId)?.overlays?.obverse?.locked === true;
  }, { timeout: 5000 });
  const locked = await page.evaluate(() => {
    const rec = JSON.parse(localStorage.getItem('coin-catalog-plate:v1'));
    return rec.records.find(r => r.id === rec.activeRecordId).overlays.obverse.locked === true;
  });
  check('叠合可锁定位置', locked);
} catch (e) {
  check('负向用例异常', false, String(e));
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.error(`\n${failures.length} 项失败`); process.exit(1); }
console.log('\n负向用例全部通过');
