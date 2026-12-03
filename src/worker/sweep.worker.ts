/// <reference lib="webworker" />
import type { CellStat, DangerLevel, SweepParams } from '../types.js';
import { getPreset } from '../robot/presets.js';
import {
  jacobian,
  positionalManipulability,
  jointMargin,
  matMul,
  rotX,
  rotZ,
  transZ,
  dhTransform,
  type Mat4,
} from '../robot/kinematics.js';

export interface ComputeRequest {
  type: 'compute';
  jobId: number;
  params: SweepParams;
}

export interface ProgressMsg {
  type: 'progress';
  jobId: number;
  ratio: number;
}

export interface ResultMsg {
  type: 'result';
  jobId: number;
  cells: CellStat[];
  sampleCount: number;
  maxPos: number;
  maxWrist: number;
  elapsedMs: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
}

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
/** 腕部采样配置数上限,超出则等距抽稀 */
const MAX_WRIST_CONFIGS = 27;

/** 腕部灵巧度:|z3·(z4×z5)|,三腕轴接近共面时趋 0(腕奇异) */
function wristDexterity(f3: Mat4, f4: Mat4, f5: Mat4): number {
  const z3x = f3[8], z3y = f3[9], z3z = f3[10];
  const z4x = f4[8], z4y = f4[9], z4z = f4[10];
  const z5x = f5[8], z5y = f5[9], z5z = f5[10];
  const cx = z4y * z5z - z4z * z5y;
  const cy = z4z * z5x - z4x * z5z;
  const cz = z4x * z5y - z4y * z5x;
  return Math.abs(z3x * cx + z3y * cy + z3z * cz);
}

function jointValues(lo: number, hi: number, stepRad: number): number[] {
  const out: number[] = [];
  const n = Math.max(1, Math.round((hi - lo) / stepRad));
  for (let i = 0; i <= n; i++) out.push(lo + ((hi - lo) * i) / n);
  return out;
}

function thinTo<T>(arr: T[], max: number): T[] {
  if (arr.length <= max) return arr;
  const out: T[] = [];
  const stride = arr.length / max;
  for (let i = 0; i < max; i++) out.push(arr[Math.floor(i * stride)]);
  return out;
}

function classify(manipRatio: number, margin: number, p: SweepParams): DangerLevel {
  let level: DangerLevel = 0;
  if (manipRatio < p.dangerManip) level = 3;
  else if (manipRatio < p.warnManip) level = 2;
  else if (manipRatio < p.warnManip * 2.5) level = 1;
  if (margin < p.marginThreshold) level = Math.max(level, 2) as DangerLevel;
  else if (margin < p.marginThreshold * 2) level = Math.max(level, 1) as DangerLevel;
  return level;
}

export function compute(jobId: number, p: SweepParams): ResultMsg {
  const t0 = performance.now();
  const robot = getPreset(p.robotId);
  const dh = robot.dh;

  // 基座变换:平移到安装高度,再按安装姿态旋转
  const base = matMul(matMul(transZ(p.baseHeight), rotZ(p.mountYawDeg * D2R)), rotX(p.mountTiltDeg * D2R));

  const step = p.stepDeg * D2R;
  const wStep = Math.max(p.wristStepDeg, p.stepDeg) * D2R;

  const j1 = jointValues(robot.limits[0][0], robot.limits[0][1], step);
  const j2 = jointValues(robot.limits[1][0], robot.limits[1][1], step);
  const j3 = jointValues(robot.limits[2][0], robot.limits[2][1], step);
  let w4 = jointValues(robot.limits[3][0], robot.limits[3][1], wStep);
  let w5 = jointValues(robot.limits[4][0], robot.limits[4][1], wStep);
  let w6 = jointValues(robot.limits[5][0], robot.limits[5][1], wStep);
  // 腕部配置总数封顶
  const totalWrist = w4.length * w5.length * w6.length;
  if (totalWrist > MAX_WRIST_CONFIGS) {
    const per = Math.max(2, Math.round(Math.cbrt(MAX_WRIST_CONFIGS)));
    w4 = thinTo(w4, per);
    w5 = thinTo(w5, per);
    w6 = thinTo(w6, per);
  }
  const wristConfigs: number[][] = [];
  for (const a of w4) for (const b of w5) for (const c of w6) wristConfigs.push([a, b, c]);

  // 第一阶段:粗扫估计归一化基准(位置可操作度与腕部灵巧度分别归一化)
  let maxPos = 1e-9;
  let maxWrist = 1e-9;
  const coarseStride = 3;
  for (let i = 0; i < j1.length; i += coarseStride) {
    for (let j = 0; j < j2.length; j += coarseStride) {
      for (let k = 0; k < j3.length; k += coarseStride) {
        const c1 = matMul(base, dhTransform(j1[i], dh[0]));
        const c2 = matMul(c1, dhTransform(j2[j], dh[1]));
        const c3 = matMul(c2, dhTransform(j3[k], dh[2]));
        const wPos = positionalManipulability(jacobian([base, c1, c2, c3]), 3);
        if (wPos > maxPos) maxPos = wPos;
        for (const [q4, q5] of wristConfigs) {
          const c4 = matMul(c3, dhTransform(q4, dh[3]));
          const c5 = matMul(c4, dhTransform(q5, dh[4]));
          const d = wristDexterity(c3, c4, c5);
          if (d > maxWrist) maxWrist = d;
        }
      }
    }
  }

  // 第二阶段:细扫并聚合到栅格
  const cells = new Map<string, CellStat>();
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  let sampleCount = 0;
  const totalLoops = j1.length * j2.length * j3.length;
  let loop = 0;
  let lastReport = 0;

  for (const q1 of j1) {
    for (const q2 of j2) {
      for (const q3 of j3) {
        loop++;
        // 进度回报(约每 2%;仅在真实 worker 环境中)
        if (loop - lastReport > totalLoops / 50 && typeof self !== 'undefined') {
          lastReport = loop;
          (self as unknown as Worker).postMessage({ type: 'progress', jobId, ratio: loop / totalLoops } satisfies ProgressMsg);
        }
        // 前 3 关节前缀链(保留各中间坐标系,腕部复用)
        const f1 = matMul(base, dhTransform(q1, dh[0]));
        const f2 = matMul(f1, dhTransform(q2, dh[1]));
        const f3 = matMul(f2, dhTransform(q3, dh[2]));

        // 位置可操作度:J1-J3 决定,每个位置只算一次
        const wPos = positionalManipulability(jacobian([base, f1, f2, f3]), 3);
        const posRatio = wPos / maxPos;

        // 腕部姿态可由工艺调整,故每个位置取腕部最优位形;
        // 危险来自位置奇异(全伸/肘部/头顶)与结构关节限位。
        let bestScore = -1;
        let bestQ: number[] = [];
        let bx = 0, by = 0, bz = 0;
        for (const [q4, q5, q6] of wristConfigs) {
          const f4 = matMul(f3, dhTransform(q4, dh[3]));
          const f5 = matMul(f4, dhTransform(q5, dh[4]));
          const f6 = matMul(f5, dhTransform(q6, dh[5]));
          const score = posRatio * (wristDexterity(f3, f4, f5) / maxWrist);
          if (score > bestScore) {
            bestScore = score;
            bestQ = [q1, q2, q3, q4, q5, q6];
            bx = f6[12]; by = f6[13]; bz = f6[14];
          }
        }

        const ratio = bestScore;
        // 限位余量只看结构关节 J1-J3(腕部可重定向规避)
        const margin = jointMargin([q1, q2, q3], robot.limits.slice(0, 3) as [number, number][]);
        const level = classify(ratio, margin, p);

        const x = bx, y = by, z = bz;
        sampleCount++;
        if (x < bounds.minX) bounds.minX = x;
        if (x > bounds.maxX) bounds.maxX = x;
        if (y < bounds.minY) bounds.minY = y;
        if (y > bounds.maxY) bounds.maxY = y;
        if (z < bounds.minZ) bounds.minZ = z;
        if (z > bounds.maxZ) bounds.maxZ = z;

        const ix = Math.floor(x / p.cellSize);
        const iy = Math.floor(y / p.cellSize);
        const iz = Math.floor(z / p.zBinSize);
        const key = ix + ',' + iy + ',' + iz;
        const existing = cells.get(key);
        if (!existing) {
          cells.set(key, {
            ix, iy, iz,
            count: 1,
            minManip: ratio,
            minMargin: margin,
            level,
            singularConfig: bestQ.map((v) => v * R2D),
          });
        } else {
          existing.count++;
          if (margin < existing.minMargin) existing.minMargin = margin;
          if (ratio < existing.minManip) {
            existing.minManip = ratio;
            existing.singularConfig = bestQ.map((v) => v * R2D);
          }
          if (level > existing.level) existing.level = level;
        }
      }
    }
  }

  return {
    type: 'result',
    jobId,
    cells: [...cells.values()],
    sampleCount,
    maxPos,
    maxWrist,
    elapsedMs: performance.now() - t0,
    bounds,
  };
}

if (typeof self !== 'undefined' && 'onmessage' in self) {
  self.onmessage = (ev: MessageEvent<ComputeRequest>) => {
    const msg = ev.data;
    if (msg.type === 'compute') {
      const result = compute(msg.jobId, msg.params);
      (self as unknown as Worker).postMessage(result);
    }
  };
}
