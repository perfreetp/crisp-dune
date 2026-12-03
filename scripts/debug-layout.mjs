import { chromium } from 'playwright-core';
const BASE = process.env.SMOKE_URL || 'http://127.0.0.1:5175/';
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.stage-host canvas');
await new Promise((r) => setTimeout(r, 1500));
const m = await page.evaluate(() => {
  const app = document.querySelector('scene-studio-app');
  const cs = getComputedStyle(app);
  const r = app.getBoundingClientRect();
  const kids = [...app.children].map((c) => {
    const b = c.getBoundingClientRect();
    return { tag: c.tagName, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), display: getComputedStyle(c).display, gridArea: getComputedStyle(c).gridArea };
  });
  const host = document.querySelector('.stage-host');
  const hb = host.getBoundingClientRect();
  const cv = document.querySelector('.stage-host canvas');
  const cb = cv.getBoundingClientRect();
  const tl = document.querySelector('.tl-host canvas');
  const tb = tl.getBoundingClientRect();
  const tscroll = document.querySelector('.tl-scroll');
  const tsb = tscroll.getBoundingClientRect();
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    dpr: window.devicePixelRatio,
    mq1180: window.matchMedia('(max-width: 1180px)').matches,
    appGridCols: cs.gridTemplateColumns,
    appGridRows: cs.gridTemplateRows,
    appHeight: cs.height,
    appRect: { w: r.width, h: r.height },
    kids,
    stageHost: { x: hb.x, y: hb.y, w: hb.width, h: hb.height, clientW: host.clientWidth, clientH: host.clientHeight },
    stageCanvas: { x: cb.x, y: cb.y, w: cb.width, h: cb.height, attrW: cv.width, attrH: cv.height },
    tlScroll: { x: tsb.x, y: tsb.y, w: tsb.width, h: tsb.height, scrollLeft: tscroll.scrollLeft, clientW: tscroll.clientWidth },
    tlCanvas: { x: tb.x, y: tb.y, w: tb.width, h: tb.height, attrW: tl.width, attrH: tl.height },
  };
});
console.log(JSON.stringify(m, null, 2));
await page.screenshot({ path: 'scripts/shots/debug-layout.png' });
await browser.close();
