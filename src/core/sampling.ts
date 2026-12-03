import type { Keyframe, Track } from './types';
import { clamp } from './types';

/**
 * 关键帧采样：给定轨道与帧位置（可为小数），返回该时刻的轨道值。
 * 循环语义：帧域 [0, totalFrames)，末帧之后绕回首帧。
 * 为保证循环连续，调用方应保证首帧与末帧（frame = totalFrames-1）幅度对齐；
 * 采样器在 wrap 处把最后一个关键帧与第一个关键帧视为相邻循环点。
 */

function sortedKeys(keys: Keyframe[]): Keyframe[] {
  return [...keys].sort((a, b) => a.frame - b.frame);
}

/** 线性插值 */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Catmull-Rom 平滑插值（对关键帧值曲线） */
function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * 采样单条轨道。
 * @param frame 帧位置（浮点，内部按 totalFrames 取模）
 * @param totalFrames 循环总帧数
 */
export function sampleTrack(track: Track, frame: number, totalFrames: number): number {
  const keys = sortedKeys(track.keys);
  if (keys.length === 0) return (track.min + track.max) / 2;
  if (keys.length === 1) return keys[0].v;

  const N = totalFrames;
  // 归一化到 [0, N)
  let f = ((frame % N) + N) % N;

  // 找到 f 所在的关键帧区间；关键帧帧号都在 [0, N-1]
  // 构造带循环镜像的端点：若 f 落在最后一个关键帧之后，则区间为 last -> first(+N)
  const first = keys[0];
  const last = keys[keys.length - 1];

  // f 早于第一个关键帧：归入 wrap 区间 last -> first（循环）
  if (f <= first.frame) {
    const f0 = last.frame;
    const f1 = first.frame + N;
    const t = clamp((f + N - f0) / (f1 - f0), 0, 1);
    return interpolateSegment(track, keys, keys.length - 1, 0, t, /*wrap*/ true, N);
  }

  // f 晚于最后一个关键帧：last -> first+N
  if (f >= last.frame) {
    const f0 = last.frame;
    const f1 = first.frame + N;
    const t = clamp((f - f0) / (f1 - f0), 0, 1);
    return interpolateSegment(track, keys, keys.length - 1, 0, t, true, N);
  }

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (f >= a.frame && f <= b.frame) {
      const t = b.frame === a.frame ? 0 : (f - a.frame) / (b.frame - a.frame);
      return interpolateSegment(track, keys, i, i + 1, t, false, N);
    }
  }

  return last.v;
}

/**
 * 区间插值。i/j 为 keys 下标；wrap=true 表示区间跨循环边界（i=last, j=first 的循环镜像）。
 */
function interpolateSegment(
  track: Track,
  keys: Keyframe[],
  i: number,
  j: number,
  t: number,
  wrap: boolean,
  N: number,
): number {
  const a = keys[i];
  const b = keys[j];
  if (track.interp === 'linear' || keys.length < 3) {
    return clamp(lerp(a.v, b.v, t), track.min - 0.05, track.max + 0.05);
  }

  // 取相邻控制点（循环语义）
  const n = keys.length;
  const prev = i === 0 ? keys[n - 1] : keys[i - 1];
  let next: Keyframe;
  if (j === n - 1 && wrap) {
    next = keys[0]; // 跨边界后的下一点是首帧（循环）
  } else if (j === n - 1) {
    next = keys[0];
  } else {
    next = keys[j + 1];
  }

  // Catmull-Rom 在非均匀帧距下用帧距归一化的参数近似（t 已是帧区间比例）
  const v = catmullRom(prev.v, a.v, b.v, next.v, t);
  return clamp(v, track.min - 0.05, track.max + 0.05);
}

/** 烘焙整循环每帧采样值（用于导出逐帧说明 / 校验首尾对齐） */
export function bakeFrames(track: Track, totalFrames: number): number[] {
  const out: number[] = new Array(totalFrames);
  for (let f = 0; f < totalFrames; f++) {
    out[f] = sampleTrack(track, f, totalFrames);
  }
  return out;
}

/**
 * 首尾接缝差值：比较第 0 帧与最后一帧的采样值（循环接缝）。
 * 幅度轨道返回线性差值；相位轨道按圆周最短角差（360°≡0° 视为对齐）。
 * 返回差值；|diff| <= eps 视为对齐。
 */
export function seamDelta(track: Track, totalFrames: number): number {
  const a = sampleTrack(track, 0, totalFrames);
  const b = sampleTrack(track, totalFrames - 1, totalFrames);
  if (track.kind === 'phase') {
    const d = b - a;
    return ((((d + 180) % 360) + 360) % 360) - 180;
  }
  return b - a;
}

/** 相位圆周差（度） */
function circularDelta(a: number, b: number): number {
  const d = a - b;
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

/**
 * 把首尾关键帧幅度对齐：令首帧关键帧与末帧关键帧取同一值（取两者平均，或指定值）。
 * 若轨道没有位于 frame=0 / frame=N-1 的关键帧，则在两端各补一个对齐关键帧。
 * 返回新的 keys 数组（不可变更新）。
 */
export function alignSeam(
  track: Track,
  totalFrames: number,
  mode: 'average' | 'first' | 'last' = 'average',
): Keyframe[] {
  const keys = track.keys.map((k) => ({ ...k }));
  const firstFrame = 0;
  const lastFrame = totalFrames - 1;

  let k0 = keys.find((k) => k.frame === firstFrame);
  let kN = keys.find((k) => k.frame === lastFrame);

  const v0 = k0?.v ?? sampleTrack(track, 0, totalFrames);
  const vN = kN?.v ?? sampleTrack(track, lastFrame, totalFrames);

  // 相位是角度：360° 与 0° 同点。已圆周闭合则保持原曲线（保留 0→360 的推进）；
  // 未闭合时把首帧归一化到末帧角度，保证接缝连续。
  if (track.kind === 'phase') {
    if (Math.abs(circularDelta(vN, v0)) < 0.5) {
      if (!k0) k0 = { id: `kf-seam-${Date.now()}-0`, frame: firstFrame, v: v0 };
      if (!kN) kN = { id: `kf-seam-${Date.now()}-N`, frame: lastFrame, v: vN };
      if (!keys.includes(k0)) keys.push(k0);
      if (!keys.includes(kN)) keys.push(kN);
      return keys.sort((a, b) => a.frame - b.frame);
    }
    const aligned = ((vN % 360) + 360) % 360;
    if (!k0) {
      k0 = { id: `kf-seam-${Date.now()}-0`, frame: firstFrame, v: aligned };
      keys.push(k0);
    } else {
      k0.v = aligned;
    }
    if (!kN) {
      kN = { id: `kf-seam-${Date.now()}-N`, frame: lastFrame, v: vN };
      keys.push(kN);
    }
    return keys.sort((a, b) => a.frame - b.frame);
  }

  const aligned =
    mode === 'first' ? v0 : mode === 'last' ? vN : Math.round(((v0 + vN) / 2) * 1000) / 1000;

  if (!k0) {
    k0 = { id: `kf-seam-${Date.now()}-0`, frame: firstFrame, v: aligned };
    keys.push(k0);
  } else {
    k0.v = aligned;
  }
  if (!kN) {
    kN = { id: `kf-seam-${Date.now()}-N`, frame: lastFrame, v: aligned };
    keys.push(kN);
  } else {
    kN.v = aligned;
  }
  return keys.sort((a, b) => a.frame - b.frame);
}

/** 节奏匹配：把目标轨道的关键帧帧位重排到与参考节奏网格一致（每周期 subdivisions 个点） */
export function rhythmGridFrames(totalFrames: number, cycles: number, subdivisions = 2): number[] {
  const frames: number[] = [];
  const cells = cycles * subdivisions;
  for (let i = 0; i <= cells; i++) {
    const f = Math.round((i / cells) * (totalFrames - 1));
    if (!frames.includes(f)) frames.push(f);
  }
  return frames;
}
