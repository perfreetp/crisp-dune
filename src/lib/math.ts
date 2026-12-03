/** 纯数学工具：向量、射线、AABB（不依赖 PlayCanvas，便于单测） */
import type { AABB, Vec3 } from './types';

export const v = (x = 0, y = 0, z = 0): Vec3 => [x, y, z];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: Vec3, b: Vec3): number => len(sub(a, b));
export const normalize = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpV = (a: Vec3, b: Vec3, t: number): Vec3 =>
  [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const clamp = (x: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, x));
export const deg2rad = (d: number): number => (d * Math.PI) / 180;
export const rad2deg = (r: number): number => (r * 180) / Math.PI;

export interface Ray {
  origin: Vec3;
  dir: Vec3;
}

/** Möller–Trumbore 射线/三角形求交（双面），命中返回 t，未命中返回 null */
export function rayTriangle(ray: Ray, a: Vec3, b: Vec3, c: Vec3): number | null {
  const EPS = 1e-7;
  const edge1 = sub(b, a);
  const edge2 = sub(c, a);
  const h = cross(ray.dir, edge2);
  const det = dot(edge1, h);
  if (Math.abs(det) < EPS) return null; // 射线与三角形平行
  const invDet = 1 / det;
  const s = sub(ray.origin, a);
  const u = invDet * dot(s, h);
  if (u < -EPS || u > 1 + EPS) return null;
  const q = cross(s, edge1);
  const t = invDet * dot(edge2, q);
  if (t <= EPS) return null;
  const vv = invDet * dot(ray.dir, q);
  if (vv < -EPS || u + vv > 1 + EPS) return null;
  return t;
}

/** 射线与三角形网格求交，返回最近命中点（局部坐标）与三角形索引 */
export function rayMesh(
  ray: Ray,
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
): { t: number; triIndex: number; point: Vec3 } | null {
  let best: { t: number; triIndex: number } | null = null;
  const triCount = indices.length / 3;
  const va: Vec3 = [0, 0, 0];
  const vb: Vec3 = [0, 0, 0];
  const vc: Vec3 = [0, 0, 0];
  for (let i = 0; i < triCount; i++) {
    const ia = indices[i * 3] * 3;
    const ib = indices[i * 3 + 1] * 3;
    const ic = indices[i * 3 + 2] * 3;
    va[0] = positions[ia]; va[1] = positions[ia + 1]; va[2] = positions[ia + 2];
    vb[0] = positions[ib]; vb[1] = positions[ib + 1]; vb[2] = positions[ib + 2];
    vc[0] = positions[ic]; vc[1] = positions[ic + 1]; vc[2] = positions[ic + 2];
    const t = rayTriangle(ray, va, vb, vc);
    if (t !== null && (best === null || t < best.t)) best = { t, triIndex: i };
  }
  if (!best) return null;
  return { ...best, point: add(ray.origin, scale(ray.dir, best.t)) };
}

export const aabb = (min: Vec3, max: Vec3): AABB => ({ min, max });

export function aabbFromPositions(positions: ArrayLike<number>): AABB {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const x = positions[i + k];
      if (x < min[k]) min[k] = x;
      if (x > max[k]) max[k] = x;
    }
  }
  return { min, max };
}

/** 点到 AABB 的最近点 */
export function closestPointOnAABB(p: Vec3, box: AABB): Vec3 {
  return [
    clamp(p[0], box.min[0], box.max[0]),
    clamp(p[1], box.min[1], box.max[1]),
    clamp(p[2], box.min[2], box.max[2]),
  ];
}

/** 两个 AABB 是否相交 */
export function aabbIntersect(a: AABB, b: AABB): boolean {
  return (
    a.min[0] <= b.max[0] && a.max[0] >= b.min[0] &&
    a.min[1] <= b.max[1] && a.max[1] >= b.min[1] &&
    a.min[2] <= b.max[2] && a.max[2] >= b.min[2]
  );
}

/**
 * 两 AABB 的间隙：分离时为正（最近面距离），
 * 接触/相交时为负（取各轴重叠量中最小者的负值，表示近似穿透深度）。
 */
export function aabbGap(a: AABB, b: AABB): number {
  let minSeparation = Infinity;
  let maxOverlap = -Infinity;
  for (let k = 0; k < 3; k++) {
    const separation = Math.max(a.min[k], b.min[k]) - Math.min(a.max[k], b.max[k]);
    if (separation >= 0) {
      minSeparation = Math.min(minSeparation, separation);
    } else {
      maxOverlap = Math.max(maxOverlap, separation); // separation 为负的重叠量
    }
  }
  // 任一轴分离即整体分离，间隙取最小正间距；否则取最大重叠量（最接近 0 的负值）
  if (Number.isFinite(minSeparation)) return minSeparation;
  return maxOverlap === -Infinity ? 0 : maxOverlap;
}

/** AABB 八顶点 */
export function aabbCorners(box: AABB): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < 8; i++) {
    out.push([
      i & 1 ? box.max[0] : box.min[0],
      i & 2 ? box.max[1] : box.min[1],
      i & 4 ? box.max[2] : box.min[2],
    ]);
  }
  return out;
}

/**
 * 用 4x4 列主序矩阵（PlayCanvas 约定）变换 AABB：变换 8 个角点后重算。
 */
export function transformAABB(box: AABB, m: number[]): AABB {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const c of aabbCorners(box)) {
    const x = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12];
    const y = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13];
    const z = m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14];
    min[0] = Math.min(min[0], x); max[0] = Math.max(max[0], x);
    min[1] = Math.min(min[1], y); max[1] = Math.max(max[1], y);
    min[2] = Math.min(min[2], z); max[2] = Math.max(max[2], z);
  }
  return { min, max };
}

/** 矩阵平移部分 */
export function matrixTranslation(m: number[]): Vec3 {
  return [m[12], m[13], m[14]];
}

export function formatCoord(p: Vec3): string {
  return `(${p[0].toFixed(2)}, ${p[1].toFixed(2)}, ${p[2].toFixed(2)}) m`;
}
