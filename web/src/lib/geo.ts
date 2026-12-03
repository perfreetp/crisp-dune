import type { Pt } from './types';

/** 鞋带公式求多边形面积（坐标单位平方） */
export function polygonArea(poly: Pt[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

/** 依据多边形面积比例估算亩数 */
export function areaMuByRatio(zonePoly: Pt[], plotPoly: Pt[], plotAreaMu: number): number {
  const pa = polygonArea(plotPoly) || 1;
  return +((polygonArea(zonePoly) / pa) * plotAreaMu).toFixed(2);
}

export function centroidOf(poly: Pt[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const p of poly) { x += p[0]; y += p[1]; }
  return { x: x / poly.length, y: y / poly.length };
}
