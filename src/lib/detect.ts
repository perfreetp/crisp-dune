/**
 * 钱体图像自动识别：
 * - 背景色差分割出钱体掩膜
 * - 轮廓点 Kåsa 拟合外圆（cx, cy, r）
 * - 内区暗部聚类求方孔内壁包围盒
 * 全部基于离屏 Canvas 像素分析，坐标换算回原图像素。
 */
import { fitCircle, type Pt } from './geometry.ts';
import type { CircleGeom, Rect } from '../types.ts';

const ANALYSIS_MAX = 480;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图像加载失败'));
    img.src = src;
  });
}

function rgbDist(a: Uint8ClampedArray, b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** 分析单张正/背面渲染图，返回原图坐标系下的圆与方孔几何 */
export async function detectCoinGeometry(src: string): Promise<{ geom: CircleGeom; confidence: number } | null> {
  const img = await loadImage(src);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const scale = Math.min(1, ANALYSIS_MAX / Math.max(iw, ih));
  const w = Math.round(iw * scale), h = Math.round(ih * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // 1) 背景色：四角中位
  const corner = (x: number, y: number): [number, number, number] => {
    const i = (y * w + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const corners = [corner(2, 2), corner(w - 3, 2), corner(2, h - 3), corner(w - 3, h - 3)];
  const bg: [number, number, number] = [0, 1, 2].map(k =>
    corners.map(c => c[k]).sort((a, b) => a - b)[Math.floor(corners.length / 2)]) as [number, number, number];

  const mask = new Uint8Array(w * h);
  let sumX = 0, sumY = 0, count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const px = data.subarray(i, i + 3);
      if (rgbDist(px, bg) > 28) {
        mask[y * w + x] = 1;
        sumX += x; sumY += y; count++;
      }
    }
  }
  if (count < w * h * 0.08) return null;
  const comX = sumX / count, comY = sumY / count;

  // 2) 轮廓点：逐行/逐列取最外侧掩膜像素
  const boundary: Pt[] = [];
  for (let y = 0; y < h; y++) {
    let first = -1, last = -1;
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) { if (first < 0) first = x; last = x; }
    }
    if (first >= 0) { boundary.push({ x: first, y }); boundary.push({ x: last, y }); }
  }
  for (let x = 0; x < w; x++) {
    let first = -1, last = -1;
    for (let y = 0; y < h; y++) {
      if (mask[y * w + x]) { if (first < 0) first = y; last = y; }
    }
    if (first >= 0) { boundary.push({ x, y: first }); boundary.push({ x, y: last }); }
  }
  const fit = fitCircle(boundary);
  if (!fit) return null;

  // 拟合优度：轮廓点到圆周距离的相对标准差
  const dev = boundary.map(p => Math.abs(Math.hypot(p.x - fit.cx, p.y - fit.cy) - fit.r));
  const meanDev = dev.reduce((s, v) => s + v, 0) / dev.length;
  const confidence = Math.max(0, Math.min(1, 1 - meanDev / fit.r / 0.08));

  // 3) 方孔：圆内 0.5R 区域，取亮度显著低于环带中位数的像素
  const rInner = fit.r * 0.5;
  const ringLum: number[] = [];
  const innerDark: Pt[] = [];
  const lumAt = (x: number, y: number): number => {
    const i = (y * w + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - fit.cx, y - fit.cy);
      if (d > fit.r * 0.9) continue;
      const lum = lumAt(x, y);
      if (d < rInner) innerDark.push({ x, y, ...({ lum } as object) } as Pt & { lum: number });
      else if (d > fit.r * 0.62 && d < fit.r * 0.85) ringLum.push(lum);
    }
  }
  ringLum.sort((a, b) => a - b);
  const ringMedian = ringLum[Math.floor(ringLum.length / 2)] ?? 128;

  let hole: Rect | null = null;
  const holePts = (innerDark as (Pt & { lum: number })[]).filter(p => p.lum < ringMedian - 22);
  if (holePts.length > 24) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of holePts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const bw = maxX - minX, bh = maxY - minY;
    const bcx = (minX + maxX) / 2, bcy = (minY + maxY) / 2;
    // 规整为以圆心附近居中的正方形内壁
    const side = Math.max(bw, bh);
    if (side > fit.r * 0.08 && side < fit.r * 0.7) {
      hole = {
        x: bcx - side / 2,
        y: bcy - side / 2,
        w: side,
        h: side,
      };
    }
  }

  const inv = 1 / scale;
  const geom: CircleGeom = {
    cx: fit.cx * inv,
    cy: fit.cy * inv,
    r: fit.r * inv,
    hole: hole ? { x: hole.x * inv, y: hole.y * inv, w: hole.w * inv, h: hole.h * inv } : null,
  };
  // 质心偏离圆心得分折减（图像不完整时的信号）
  const finalConf = confidence * (1 - Math.min(0.4, Math.hypot(comX - fit.cx, comY - fit.cy) / fit.r * 0.5));
  return { geom, confidence: finalConf };
}
