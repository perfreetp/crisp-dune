import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve('dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf' };
const server = createServer(async (req, res) => {
  let url = req.url.split('?')[0]; if (url === '/') url = '/index.html';
  const fp = path.join(root, url);
  if (!existsSync(fp)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] ?? 'application/octet-stream' });
  res.end(await readFile(fp));
}).listen(4183);
const EXE = path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1255', 'chrome-win64', 'chrome.exe');
const browser = await chromium.launch({ executablePath: EXE, headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 980 } });
await page.goto('http://localhost:4183/', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => customElements.get('app-shell'));
await page.evaluate(() => document.querySelector('app-shell').shadowRoot.querySelector('[data-act="sample"]').click());
await new Promise(r => setTimeout(r, 3200));
mkdirSync('tests/e2e/shots', { recursive: true });
await page.screenshot({ path: 'tests/e2e/shots/plate.png' });
// 放大镜弹窗
await page.evaluate(() => document.querySelector('app-shell').shadowRoot.querySelector('[data-act="loupe"]').click());
await new Promise(r => setTimeout(r, 600));
await page.screenshot({ path: 'tests/e2e/shots/loupe.png' });
await browser.close(); server.close();
console.log('shots saved');
