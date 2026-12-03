/** 几何与排版工具函数（纯函数，便于单测） */
import type { Rect } from '../types.ts';

export interface Pt { x: number; y: number }

/** 毫米读数：保留一位小数（游标卡尺口径） */
export function fmtMM(v: number | null): string {
  if (v === null || Number.isNaN(v)) return '—';
  return `${v.toFixed(1)} mm`;
}

/** 重量读数：电子秤保留两位小数，单位 g */
export function fmtG(v: number | null): string {
  if (v === null || Number.isNaN(v)) return '—';
  return `${v.toFixed(2)} g`;
}

export function rect(x: number, y: number, w: number, h: number): Rect {
  return { x, y, w, h };
}

export function rectCenter(r: Rect): Pt {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

export function inflate(r: Rect, pad: number): Rect {
  return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
}

/** 两矩形是否相交（含边界接触） */
export function intersects(a: Rect, b: Rect): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
}

export function rectsOverlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** 点是否在矩形内 */
export function pointInRect(p: Pt, r: Rect, pad = 0): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + pad;
}

/** 线段与矩形是否相交（先查端点包含，再查四边相交） */
export function segmentHitsRect(a: Pt, b: Pt, r: Rect): boolean {
  if (pointInRect(a, r) || pointInRect(b, r)) return true;
  const corners: [Pt, Pt][] = [
    [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }],
    [{ x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }],
    [{ x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }],
    [{ x: r.x, y: r.y + r.h }, { x: r.x, y: r.y }],
  ];
  return corners.some(([c, d]) => segmentsIntersect(a, b, c, d));
}

/** 两线段是否相交（含共线重叠） */
export function segmentsIntersect(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (d === 0) return false;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

/** 矩形到某点的最近点（用于避让位移） */
export function nearestPointOnRect(r: Rect, p: Pt): Pt {
  return {
    x: Math.max(r.x, Math.min(p.x, r.x + r.w)),
    y: Math.max(r.y, Math.min(p.y, r.y + r.h)),
  };
}

export function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Kåsa 圆拟合：由边界点最小二乘拟合 (cx, cy, r)。
 * 模型 x²+y² = D·x + E·y + F，其中 cx=D/2, cy=E/2, r=√(F+cx²+cy²)。
 * 点集过小时返回 null。
 */
export function fitCircle(points: Pt[]): { cx: number; cy: number; r: number } | null {
  const n = points.length;
  if (n < 3) return null;
  let sx = 0, sy = 0, sx2 = 0, sy2 = 0, sxy = 0, sx3 = 0, sy3 = 0, sx2y = 0, sxy2 = 0;
  for (const p of points) {
    const x = p.x, y = p.y, x2 = x * x, y2 = y * y;
    sx += x; sy += y; sx2 += x2; sy2 += y2; sxy += x * y;
    sx3 += x2 * x; sy3 += y2 * y; sx2y += x2 * y; sxy2 += x * y2;
  }
  // 正规方程 M·[D,E,F]ᵀ = v
  // 行：[sum x², sum xy, sum x] ·θ = sum(x³+xy²)
  //     [sum xy, sum y², sum y] ·θ = sum(x²y+y³)
  //     [sum x , sum y , n    ] ·θ = sum(x²+y²)
  const m: number[][] = [
    [sx2, sxy, sx],
    [sxy, sy2, sy],
    [sx, sy, n],
  ];
  const v = [sx3 + sxy2, sx2y + sy3, sx2 + sy2];
  const theta = solve3(m, v);
  if (!theta) return null;
  const [D, E, F] = theta;
  const cx = D / 2, cy = E / 2;
  const r2 = F + cx * cx + cy * cy;
  if (r2 <= 0 || !Number.isFinite(r2)) return null;
  return { cx, cy, r: Math.sqrt(r2) };
}

/** 3×3 线性方程组高斯消元（带部分主元） */
function solve3(a: number[][], b: number[]): number[] | null {
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let r = col + 1; r < 3; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    if (Math.abs(m[piv][col]) < 1e-12) return null;
    [m[col], m[piv]] = [m[piv], m[col]];
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      for (let k = col; k <= 3; k++) m[r][k] -= f * m[col][k];
    }
  }
  return [0, 1, 2].map(i => m[i][3] / m[i][i]);
}

/**
 按测量宽度折行（支持 CJK 逐字断行与拉丁词边界）。
 measure 返回字符串宽度；返回行数组。
 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (paragraph === '') { lines.push(''); continue; }
    let line = '';
    // CJK 逐字、拉丁按词的混合分词
    const tokens = paragraph.match(/[A-Za-z0-9.,%°\s]+|[一-鿿（）()、，。：；·—-]|./g) ?? [paragraph];
    for (const tok of tokens) {
      const candidate = line + tok;
      if (measure(candidate) <= maxWidth || line === '') {
        line = candidate;
      } else {
        // 超长的单个 CJK/长 token 再逐字切
        if (measure(tok) > maxWidth) {
          for (const ch of tok) {
            if (measure(line + ch) <= maxWidth || line === '') line += ch;
            else { lines.push(line.trimEnd()); line = ch; }
          }
        } else {
          lines.push(line.trimEnd());
          line = tok;
        }
      }
    }
    if (line !== '') lines.push(line.trimEnd());
  }
  return lines;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}
