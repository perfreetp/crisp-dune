// 读取导出 PNG 的关键像素：孔中心必须透明；锈层颜色不能整体发黑
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const files = {
  greenMask: 'tests/zipcheck/masks/obv-green-mask.png',
  greenRust: 'tests/zipcheck/masks/obv-green-rust.png',
  earthRust: 'tests/zipcheck/masks/obv-earth-rust.png',
  thickness: 'tests/zipcheck/masks/obv-thickness.png',
};
const dataUrls = Object.fromEntries(
  Object.entries(files).map(([k, p]) => [k, 'data:image/png;base64,' + readFileSync(p).toString('base64')]),
);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
const report = await page.evaluate(async (urls) => {
  const load = (u) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = u;
  });
  const out = {};
  for (const [k, u] of Object.entries(urls)) {
    const img = await load(u);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const W = c.width, H = c.height, cx = W / 2, cy = H / 2;
    const px = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    // 采样：孔中心、孔边、地章笔触处（右侧）、图角
    out[k] = {
      size: [W, H],
      holeCenter: px(Math.round(cx), Math.round(cy)),
      holeEdge: px(Math.round(cx + 91), Math.round(cy)),
      strokePoint: px(Math.round(cx + 180), Math.round(cy + 30)),
      corner: px(8, 8),
    };
  }
  // 绿锈层的整体亮度统计（非透明像素）
  const img = await load(urls.greenRust);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let n = 0, sumR = 0, sumG = 0, sumB = 0, maxLum = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 30) {
      n++; sumR += d[i]; sumG += d[i + 1]; sumB += d[i + 2];
      maxLum = Math.max(maxLum, 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    }
  }
  out.greenRust.stats = {
    opaquePixels: n,
    meanRGB: n ? [Math.round(sumR / n), Math.round(sumG / n), Math.round(sumB / n)] : null,
    maxLum: Math.round(maxLum),
  };
  return out;
}, dataUrls);
console.log(JSON.stringify(report, null, 2));
await browser.close();
