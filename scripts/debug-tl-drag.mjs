/** 定向验证：时间轴关键帧菱形拖拽（纵向改幅度、横向改帧）。 */
import { chromium } from 'playwright-core';

const BASE = process.env.SMOKE_URL || 'http://127.0.0.1:5175/';
const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.tl-host canvas');
await new Promise((r) => setTimeout(r, 1500));

const result = await page.evaluate(() => {
  const s = window.__studio.store;
  const k = s.state.tracks['fire.brightness'].keys.find((x) => x.frame === 12);
  s.setSelection({ kind: 'keyframe', trackId: 'fire.brightness', keyId: k.id });
  return { id: k.id, v: k.v, px: 12 };
});
console.log('target key', JSON.stringify(result));

const box = await page.locator('.tl-host canvas').boundingBox();
// 布局常量与 timeline-view 一致：PAD_L=16, RULER_H=30, LANE_H=82；lane0 plotTop=46 plotBottom=100
const px = (box.width - 36) / 60; // 实际缩放
const x0 = box.x + 16 + 12 * px;
const y0 = box.y + 100 - result.v * 54; // v=0.88 -> y≈52.5
console.log('drag from', x0.toFixed(1), y0.toFixed(1), 'canvas', box.width, box.height, 'px', px);

// 纵向向下拖 30px（幅度减小到 ~0.33）
await page.mouse.move(x0, y0);
await page.mouse.down();
await page.mouse.move(x0, y0 + 30, { steps: 8 });
await page.mouse.up();
await new Promise((r) => setTimeout(r, 400));

const afterVertical = await page.evaluate((id) => {
  const k = window.__studio.store.state.tracks['fire.brightness'].keys.find((x) => x.id === id);
  return k ? { frame: k.frame, v: Number(k.v.toFixed(3)) } : null;
}, result.id);
console.log('after vertical drag:', JSON.stringify(afterVertical));

// 横向拖到 frame 18：从菱形当前位置（frame 仍为 12，纵向值已改）按下
const curX = box.x + 16 + 12 * px;
const curY = box.y + 100 - afterVertical.v * 54;
const x1 = box.x + 16 + 18 * px;
await page.mouse.move(curX, curY);
await page.mouse.down();
await page.mouse.move(x1, curY, { steps: 8 });
await page.mouse.up();
await new Promise((r) => setTimeout(r, 400));
const afterHorizontal = await page.evaluate((id) => {
  const k = window.__studio.store.state.tracks['fire.brightness'].keys.find((x) => x.id === id);
  return k ? { frame: k.frame, v: Number(k.v.toFixed(3)) } : null;
}, result.id);
console.log('after horizontal drag:', JSON.stringify(afterHorizontal));

await page.screenshot({ path: 'scripts/shots/13-timeline-key-drag.png' });
console.log('page errors:', errors.length ? errors : 'none');
await browser.close();

const okV = afterVertical && Math.abs(afterVertical.v - 0.33) < 0.12 && afterVertical.frame === 12;
const okH = afterHorizontal && afterHorizontal.frame === 18;
console.log(okV ? 'PASS 纵向拖拽改幅度' : 'FAIL 纵向拖拽', JSON.stringify(afterVertical));
console.log(okH ? 'PASS 横向拖拽改帧' : 'FAIL 横向拖拽', JSON.stringify(afterHorizontal));
process.exit(okV && okH && errors.length === 0 ? 0 : 1);
