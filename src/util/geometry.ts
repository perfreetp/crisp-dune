// 钱币几何：自动对齐地章/穿郭、边界收束（需求 1、7）
import type { CoinGeometry } from '../types';
import { createCanvas } from './canvas';

/**
 * 由直径与穿径构造几何：圆心取图像中心，穿郭为居中方孔。
 * 直径/穿径单位为图像像素；holeRotation 度转弧度。
 */
export function buildGeometry(
  imgW: number,
  imgH: number,
  diameter: number,
  holeDiameter: number,
  options: Partial<Pick<CoinGeometry, 'holeRotation' | 'rimWidth' | 'innerRimWidth'>> = {},
): CoinGeometry {
  const cx = imgW / 2;
  const cy = imgH / 2;
  const d = Math.min(diameter, Math.min(imgW, imgH));
  return {
    cx,
    cy,
    diameter: d,
    // 圆穿径 -> 方孔边长：古钱方孔边长约等于给定穿径
    holeSize: Math.min(holeDiameter, d * 0.6),
    holeRotation: options.holeRotation ?? 0,
    rimWidth: options.rimWidth ?? d * 0.035,
    innerRimWidth: options.innerRimWidth ?? d * 0.022,
  };
}

/** 点到圆心距离 */
export function distToCenter(x: number, y: number, g: CoinGeometry): number {
  return Math.hypot(x - g.cx, y - g.cy);
}

/** 点是否在钱体（外圆）内部 */
export function isInsideCoin(x: number, y: number, g: CoinGeometry, margin = 0): boolean {
  return distToCenter(x, y, g) <= g.diameter / 2 - margin;
}

/** 把点变换到穿口局部坐标（含旋转） */
function toHoleLocal(x: number, y: number, g: CoinGeometry): [number, number] {
  const dx = x - g.cx;
  const dy = y - g.cy;
  const cos = Math.cos(-g.holeRotation);
  const sin = Math.sin(-g.holeRotation);
  return [dx * cos - dy * sin, dx * sin + dy * cos];
}

/** 点到方孔边界的有符号距离（孔外为正、孔内为负，恰在边界为 0） */
export function distToHole(x: number, y: number, g: CoinGeometry): number {
  const [lx, ly] = toHoleLocal(x, y, g);
  const hx = Math.abs(lx) - g.holeSize / 2;
  const hy = Math.abs(ly) - g.holeSize / 2;
  // 孔外：到矩形边的欧氏距离；孔内：到最近边的负距离
  const outside = Math.hypot(Math.max(hx, 0), Math.max(hy, 0));
  const inside = Math.min(Math.max(hx, hy), 0);
  return outside + inside;
}

export interface GuardInfo {
  /** 0 = 边界（必须收住），1 = 远离边界 */
  factor: number;
  /** 距离最近的受保护边界的像素距离（负值=在保护区内） */
  nearest: number;
  kind: 'outer' | 'hole' | null;
}

/**
 * 边界收束：方孔内部与钱体之外硬性归零；
 * 穿郭、外郭带宽内按 smoothstep 平滑减淡，避免锈色盖住字口与郭线。
 * strength 0..1 控制边界处最大抑制程度，width 为收束带宽（像素）。
 */
export function boundaryGuard(
  x: number,
  y: number,
  g: CoinGeometry,
  strength: number,
  width: number,
): GuardInfo {
  const r = g.diameter / 2;
  const dCenter = distToCenter(x, y, g);
  // 外郭：地章外沿 = 半径 - 外郭宽（进入地章为正）
  const dOuter = r - g.rimWidth - dCenter;
  // 穿郭：地章内沿 = 孔边距离 - 穿郭宽（进入地章为正）
  const dHoleEdge = distToHole(x, y, g);
  const dHole = dHoleEdge - g.innerRimWidth;

  let kind: GuardInfo['kind'] = dOuter < dHole ? 'outer' : 'hole';

  // 钱体之外、方孔之内：完全收住
  if (dCenter > r || dHoleEdge <= 0) {
    return { factor: 0, nearest: Math.min(dOuter, dHole), kind };
  }

  const nearest = Math.min(dOuter, dHole);
  let factor = 1;
  if (nearest < width) {
    const t = Math.min(1, Math.max(0, nearest / width));
    const eased = t * t * (3 - 2 * t);
    factor = 1 - strength * (1 - eased);
  }
  return { factor, nearest, kind };
}

/** 生成整幅图分辨率的边界收束图：alpha 通道承载收束因子（供 destination-in 直接使用） */
export function buildGuardMap(
  width: number,
  height: number,
  g: CoinGeometry,
  strength: number,
  guardWidth: number,
): HTMLCanvasElement {
  const cv = createCanvas(width, height);
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const data = img.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const { factor } = boundaryGuard(x, y, g, strength, guardWidth);
      const v = Math.round(factor * 255);
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      // 关键：因子必须写入 alpha，destination-in 才能按收束因子裁剪遮罩
      data[i + 3] = v;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** 绘制几何参考线（外郭、地章环、穿郭、方孔）到 2D 上下文 */
export function drawGeometryOverlay(
  ctx: CanvasRenderingContext2D,
  g: CoinGeometry,
  scale: number,
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(g.cx, g.cy);
  ctx.rotate(g.holeRotation);

  // 外圆
  ctx.strokeStyle = 'rgba(80,200,255,0.9)';
  ctx.lineWidth = 2 / scale;
  ctx.beginPath();
  ctx.arc(0, 0, g.diameter / 2, 0, Math.PI * 2);
  ctx.stroke();

  // 地章外沿（外郭内界）
  ctx.strokeStyle = 'rgba(80,200,255,0.45)';
  ctx.setLineDash([6 / scale, 6 / scale]);
  ctx.beginPath();
  ctx.arc(0, 0, g.diameter / 2 - g.rimWidth, 0, Math.PI * 2);
  ctx.stroke();

  // 方孔与穿郭外界
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,190,80,0.9)';
  ctx.lineWidth = 2 / scale;
  ctx.strokeRect(-g.holeSize / 2, -g.holeSize / 2, g.holeSize, g.holeSize);
  ctx.strokeStyle = 'rgba(255,190,80,0.45)';
  ctx.setLineDash([6 / scale, 6 / scale]);
  const h2 = g.holeSize / 2 + g.innerRimWidth;
  ctx.strokeRect(-h2, -h2, h2 * 2, h2 * 2);
  ctx.restore();
}
