import type { DHParam } from '../types.js';

/**
 * 运动学:标准 DH 正解 + 几何雅可比 + 可操作度。
 * 矩阵用长度 16 的列主序数组(m[col*4+row])。
 */

export type Mat4 = Float64Array;

export function matIdentity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function matMul(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

/** 标准 DH 变换 RotZ(q)·TransZ(d)·TransX(a)·RotX(alpha) */
export function dhTransform(q: number, p: DHParam): Mat4 {
  const cq = Math.cos(q), sq = Math.sin(q);
  const ca = Math.cos(p.alpha), sa = Math.sin(p.alpha);
  // 行主序写出,再按列主序存
  // [ cq -sq*ca  sq*sa  a*cq ]
  // [ sq  cq*ca -cq*sa  a*sq ]
  // [ 0   sa     ca     d    ]
  // [ 0   0      0      1    ]
  const m = new Float64Array(16);
  m[0] = cq;  m[1] = sq;  m[2] = 0;   m[3] = 0;
  m[4] = -sq * ca; m[5] = cq * ca; m[6] = sa; m[7] = 0;
  m[8] = sq * sa;  m[9] = -cq * sa; m[10] = ca; m[11] = 0;
  m[12] = p.a * cq; m[13] = p.a * sq; m[14] = p.d; m[15] = 1;
  return m;
}

export function rotZ(rad: number): Mat4 {
  const c = Math.cos(rad), s = Math.sin(rad);
  const m = matIdentity();
  m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
  return m;
}

export function rotX(rad: number): Mat4 {
  const c = Math.cos(rad), s = Math.sin(rad);
  const m = matIdentity();
  m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
  return m;
}

export function transZ(z: number): Mat4 {
  const m = matIdentity();
  m[14] = z;
  return m;
}

/** 正解:返回基座到各关节坐标系及末端的变换 frames[0..n](frames[0]=base) */
export function forwardFrames(dh: DHParam[], q: number[], base: Mat4): Mat4[] {
  const frames: Mat4[] = [base];
  let t = base;
  for (let i = 0; i < dh.length; i++) {
    t = matMul(t, dhTransform(q[i], dh[i]));
    frames.push(t);
  }
  return frames;
}

/** 末端位置 */
export function endPosition(frames: Mat4[]): [number, number, number] {
  const e = frames[frames.length - 1];
  return [e[12], e[13], e[14]];
}

/**
 * 几何雅可比(6×n),行: [vx vy vz wx wy wz]。
 * 返回长度 6n 数组,列 j 对应关节 j。
 */
export function jacobian(frames: Mat4[]): Float64Array {
  const n = frames.length - 1;
  const e = frames[n];
  const pe = [e[12], e[13], e[14]];
  const J = new Float64Array(6 * n);
  for (let j = 0; j < n; j++) {
    const f = frames[j]; // 关节 j 的基坐标系
    const zx = f[8], zy = f[9], zz = f[10]; // 第三列 = z 轴
    const ox = f[12], oy = f[13], oz = f[14];
    const rx = pe[0] - ox, ry = pe[1] - oy, rz = pe[2] - oz;
    // z × r
    J[0 * n + j] = zy * rz - zz * ry;
    J[1 * n + j] = zz * rx - zx * rz;
    J[2 * n + j] = zx * ry - zy * rx;
    J[3 * n + j] = zx;
    J[4 * n + j] = zy;
    J[5 * n + j] = zz;
  }
  return J;
}

/** 3×3 行列式(行主序 9 元素) */
function det3(m: Float64Array | number[]): number {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6])
  );
}

/** 位置可操作度:|det(Jp)|,Jp 为雅可比前 3 行前 3 列(由 J1-J3 决定的位置子矩阵) */
export function positionalManipulability(J: Float64Array, n: number): number {
  const m = [
    J[0 * n + 0], J[0 * n + 1], J[0 * n + 2],
    J[1 * n + 0], J[1 * n + 1], J[1 * n + 2],
    J[2 * n + 0], J[2 * n + 1], J[2 * n + 2],
  ];
  return Math.abs(det3(m));
}

/** n×n 行列式(LU 部分主元),行主序 */
function detN(a: Float64Array, n: number): number {
  const m = Float64Array.from(a);
  let det = 1;
  for (let col = 0; col < n; col++) {
    let piv = col;
    let max = Math.abs(m[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(m[r * n + col]);
      if (v > max) { max = v; piv = r; }
    }
    if (max < 1e-15) return 0;
    if (piv !== col) {
      for (let k = 0; k < n; k++) {
        const tmp = m[col * n + k];
        m[col * n + k] = m[piv * n + k];
        m[piv * n + k] = tmp;
      }
      det = -det;
    }
    const d = m[col * n + col];
    det *= d;
    for (let r = col + 1; r < n; r++) {
      const f = m[r * n + col] / d;
      for (let k = col + 1; k < n; k++) m[r * n + k] -= f * m[col * n + k];
    }
  }
  return det;
}

/** 全臂可操作度:sqrt(det(J·Jᵀ)) */
export function fullManipulability(J: Float64Array, n: number): number {
  // G = J·Jᵀ (6×6)
  const G = new Float64Array(36);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      let s = 0;
      for (let k = 0; k < n; k++) s += J[r * n + k] * J[c * n + k];
      G[r * 6 + c] = s;
    }
  }
  const d = detN(G, 6);
  return d <= 0 ? 0 : Math.sqrt(d);
}

/** 关节限位余量(0..1):离最近限位的归一化距离,取各关节最小值 */
export function jointMargin(q: number[], limits: [number, number][]): number {
  let best = 1;
  for (let i = 0; i < q.length; i++) {
    const [lo, hi] = limits[i];
    const half = (hi - lo) / 2;
    if (half <= 0) continue;
    const m = Math.min(q[i] - lo, hi - q[i]) / half;
    if (m < best) best = m;
  }
  return Math.max(0, best);
}
