/** 生产构建（dist/）冒烟：加载 preview，检查错误、组件、画布、导出弹窗渲染。 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shotDir = resolve(root, 'scripts/shots');
mkdirSync(shotDir, { recursive: true });
const BASE = process.env.SMOKE_URL || 'http://127.0.0.1:4173/';

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});

let fail = 0;
const check = (n, c, x = '') => {
  console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${x ? ` :: ${x}` : ''}`);
  if (!c) fail++;
};

try {
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.stage-host canvas', { timeout: 15000 });
  await page.waitForSelector('.tl-host canvas', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1800));

  const ok = await page.evaluate(() => ({
    app: !!customElements.get('scene-studio-app'),
    canvases: document.querySelectorAll('canvas').length,
    grid: getComputedStyle(document.querySelector('scene-studio-app')).gridTemplateColumns,
    overlayHidden: document.querySelector('.modal-overlay').hasAttribute('hidden'),
  }));
  check('生产包：自定义元素注册', ok.app);
  check('生产包：两个 Konva 画布', ok.canvases >= 2, `canvases=${ok.canvases}`);
  check('生产包：三栏网格生效', ok.grid.includes('286px') && ok.grid.includes('322px'), ok.grid);
  check('生产包：导出弹窗初始隐藏', ok.overlayHidden);

  await page.click('[data-top="export"]');
  await page.waitForSelector('.modal:not([hidden]) .export-pre', { timeout: 5000 });
  const json = await page.locator('.export-pre').textContent();
  check('生产包：导出 JSON 可用', json.includes('stateMachine') && json.includes('"totalFrames": 60'), `len=${json.length}`);

  await page.click('.modal-tab[data-tab="md"]');
  await page.waitForSelector('.md-body table', { timeout: 5000 });
  const tables = await page.locator('.md-body table').count();
  const h1 = await page.locator('.md-body h1').textContent();
  const mdText = await page.locator('.md-body blockquote').textContent();
  check('生产包：Markdown 规范渲染', tables >= 4 && h1.includes('动效规范'), `tables=${tables} h1=${h1}`);
  check('生产包：Markdown 换行未被转义', !mdText.includes('<br/>'), mdText.slice(0, 60));
  await page.screenshot({ path: resolve(shotDir, '11-prod-export-md.png') });

  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('生产包：Esc 关闭弹窗', await page.locator('.modal-overlay').isHidden());
  await page.screenshot({ path: resolve(shotDir, '12-prod-default.png') });

  check('生产包：无页面/控制台错误', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (e) {
  console.error('PROD CHECK EXCEPTION', e);
  fail++;
  await page.screenshot({ path: resolve(shotDir, '98-prod-error.png') }).catch(() => {});
} finally {
  await browser.close();
}
console.log(fail === 0 ? '\nPROD CHECK OK' : `\nPROD CHECK FAILED (${fail})`);
process.exit(fail === 0 ? 0 : 1);
