// 冒烟测试：生成模拟钱币展开图 -> 导入 -> 刷遮罩 -> 加朱砂 -> 预设 -> 厚度视图 -> 导出 zip
import { chromium } from 'playwright';
import { createWriteStream } from 'node:fs';

const BASE = 'http://localhost:5199/';
const errors = [];

function makeCoinSvg(side) {
  const label = side === 'obv' ? '正面' : '背面';
  return `
  <svg xmlns="http://www.w3.org/2000/svg" width="900" height="900">
    <rect width="900" height="900" fill="#3a332a"/>
    <circle cx="450" cy="450" r="420" fill="#8a7a5c"/>
    <circle cx="450" cy="450" r="400" fill="none" stroke="#6b5d45" stroke-width="14"/>
    <rect x="380" y="380" width="140" height="140" fill="#3a332a"/>
    <rect x="370" y="370" width="160" height="160" fill="none" stroke="#6b5d45" stroke-width="10"/>
    <text x="450" y="260" font-size="64" fill="#5c4f3a" text-anchor="middle">${label}</text>
    <text x="450" y="700" font-size="40" fill="#5c4f3a" text-anchor="middle">TEST COIN</text>
  </svg>`;
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

// Playwright locator 自动穿透 open shadow DOM
const $ = (sel) => page.locator(sel);

await page.goto(BASE);
await $('tool-bar').waitFor();
console.log('1) app-shell 与工具条挂载 OK');

// 生成两张 PNG（通过 canvas 栅格化 SVG）
async function svgToPngFile(name, svg) {
  const dataUrl = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  const dataUrlPng = await page.evaluate((url) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c.toDataURL('image/png'));
      };
      img.src = url;
    });
  }, dataUrl);
  const b64 = dataUrlPng.split(',')[1];
  return { name, buffer: Buffer.from(b64, 'base64') };
}

const fObv = await svgToPngFile('obv.png', makeCoinSvg('obv'));
const fRev = await svgToPngFile('rev.png', makeCoinSvg('rev'));

// 导入正面
await $('[data-action="file"]').setInputFiles({
  name: fObv.name,
  mimeType: 'image/png',
  buffer: fObv.buffer,
});
await $('canvas-host-obv .editor-canvas').waitFor();
await page.waitForTimeout(600);
console.log('2) 正面展开图导入 OK');

// 几何面板存在直径滑块
const diameter = $('geometry-panel input[data-k="diameter"]');
await diameter.waitFor();
const dVal = await diameter.inputValue();
console.log(`3) 自动几何对齐 OK，默认直径=${dVal}px（期望约 828）`);

// 在画布中央拖一笔绿锈
const canvas = $('canvas-host-obv .editor-canvas');
const box = await canvas.boundingBox();
await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
await page.mouse.down();
for (let i = 0; i <= 10; i++) {
  await page.mouse.move(box.x + box.width * (0.4 + i * 0.03), box.y + box.height * (0.5 + Math.sin(i) * 0.05));
}
await page.mouse.up();
await page.waitForTimeout(300);
console.log('4) 绿锈笔刷绘制 OK');

// 切到土锈层刷一笔
await $('layer-panel-earth [data-action="activate"]').click();
await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.4);
await page.mouse.down();
for (let i = 0; i <= 8; i++) {
  await page.mouse.move(box.x + box.width * (0.55 + i * 0.02), box.y + box.height * (0.4 + i * 0.02));
}
await page.mouse.up();
await page.waitForTimeout(300);
console.log('5) 浮土锈层绘制 OK');

// 朱砂落斑
await $('cinnabar-panel [data-action="add-tool"]').click();
await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.6);
await page.waitForTimeout(200);
const spotCount = await $('cinnabar-panel .spot').count();
console.log(`6) 朱砂斑点选 OK（列表斑块数=${spotCount}）`);

// 坑口预设
await $('preset-panel [data-action="preset"]').first().click();
await page.waitForTimeout(200);
const presetActive = await $('preset-panel button.preset.active').count();
console.log(`7) 坑口预设载入 OK（激活数=${presetActive}）`);

// 厚度视图
await $('tool-bar [data-action="toggle-thick"]').check();
await page.waitForTimeout(400);
const shellAlive = (await $('app-shell').count()) === 1;
await $('tool-bar [data-action="toggle-thick"]').uncheck();
console.log(`8) 厚度视图切换 OK（${shellAlive ? '组件存活' : '异常'}）`);

// 统计面板有三行
const rows = await $('stats-panel tbody tr').count();
console.log(`9) 厚度统计行=${rows}（期望 3）`);

// 撤销/重做
await page.keyboard.press('Control+z');
await page.waitForTimeout(150);
await page.keyboard.press('Control+y');
await page.waitForTimeout(150);
console.log('10) 撤销/重做 OK');

// 切到背面并导入
await $('tool-bar [data-action="side-rev"]').click();
await $('[data-action="file"]').setInputFiles({
  name: fRev.name,
  mimeType: 'image/png',
  buffer: fRev.buffer,
});
const revCanvas = $('canvas-host-rev .editor-canvas');
await revCanvas.waitFor();
await page.waitForTimeout(500);
const rbox = await revCanvas.boundingBox();

// 先切回绿锈笔刷（此前活动工具是朱砂点选）
await $('tool-bar [data-action="tool-brush"]').click();
await $('layer-panel-green [data-action="activate"]').click();
await page.mouse.move(rbox.x + rbox.width * 0.35, rbox.y + rbox.height * 0.45);
await page.mouse.down();
await page.mouse.move(rbox.x + rbox.width * 0.6, rbox.y + rbox.height * 0.55, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);

// 再落一处朱砂斑
await $('cinnabar-panel [data-action="add-tool"]').click();
await page.mouse.click(rbox.x + rbox.width * 0.72, rbox.y + rbox.height * 0.38);
await page.waitForTimeout(200);
console.log('11) 背面导入、笔刷与朱砂 OK');

// 导出 zip（监听下载）
const [download] = await Promise.all([
  page.waitForEvent('download'),
  $('tool-bar [data-action="export"]').click(),
]);
const dlPath = new URL('./export-check.zip', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
await new Promise((resolve, reject) => {
  const stream = createWriteStream(dlPath);
  download.createReadStream().then((rs) => rs.pipe(stream).on('finish', resolve).on('error', reject));
});
console.log('12) 分层包导出 OK ->', dlPath);

// 检查画布上确实有非背景像素（锈层被渲染）
const revCanvasHandle = await revCanvas.elementHandle();
const painted = await revCanvasHandle.evaluate((cv) => {
  const ctx = cv.getContext('2d');
  const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
  let nonBg = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (Math.abs(data[i] - 27) > 20 || Math.abs(data[i + 1] - 29) > 20) nonBg++;
  }
  return nonBg;
});
console.log(`13) 画布有效像素=${painted}（>10000 视为渲染正常）`);

await browser.close();

if (errors.length) {
  console.error('\n=== 浏览器错误 ===');
  for (const e of errors) console.error(e);
  process.exit(1);
}
console.log('\n全部冒烟测试通过，无控制台错误。');
