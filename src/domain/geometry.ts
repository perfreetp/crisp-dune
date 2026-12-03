// 无语义几何工具:XZ 平面矩形运算与柱网最近点。
import type { ColumnGrid, GridColumn, Rect, Vec2 } from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

export interface AxisAmount {
  x: number;
  z: number;
}

/**
 * 两矩形在各轴的穿透量(正值=重叠厚度,负值=净距)。
 * 仅在对应轴确实相交时该轴为正。
 */
export function overlapAmount(a: Rect, b: Rect): AxisAmount {
  const x = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const z = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  return { x, z };
}

/** 两矩形在各轴的净距(正值=分开的距离,负值=重叠量)。 */
export function gapBetween(a: Rect, b: Rect): AxisAmount {
  const ox = overlapAmount(a, b);
  return { x: -ox.x, z: -ox.z };
}

export function makeRect(minX: number, minZ: number, maxX: number, maxZ: number): Rect {
  return { minX, minZ, maxX, maxZ };
}

export interface NearestColumn {
  column: GridColumn;
  distance: number;
}

/** 暴力最近柱点(柱网规模小,无需空间索引)。空柱网抛错。 */
export function nearestGridColumn(p: Vec2, grid: ColumnGrid): NearestColumn {
  if (grid.columns.length === 0) {
    throw new Error('柱网为空,无法求最近柱点');
  }
  let best = grid.columns[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const col of grid.columns) {
    const dx = col.position.x - p.x;
    const dz = col.position.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < bestDist) {
      bestDist = d;
      best = col;
    }
  }
  return { column: best, distance: bestDist };
}

/** 矩形沿 Z 轴(进深方向)的尺寸。 */
export function rectDepth(r: Rect): number {
  return Math.abs(r.maxZ - r.minZ);
}
