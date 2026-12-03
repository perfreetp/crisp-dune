/** 吊机几何与吊装受力计算（纯函数，便于单测） */
import type { CraneConfig, LiftPoint, Vec3 } from './types';
import { deg2rad, dist, rad2deg, sub } from './math';

export interface CraneGeometry {
  /** 吊机底座（地面） */
  base: Vec3;
  /** 桅杆顶 / 吊臂铰点 */
  pivot: Vec3;
  /** 吊臂尖 */
  jibTip: Vec3;
  /** 吊钩位置（吊臂尖下方固定绳长） */
  hook: Vec3;
}

/** 吊索竖直下垂长度（吊臂尖到吊钩） */
export const HOOK_DROP = 3;

export function craneGeometry(crane: CraneConfig): CraneGeometry {
  const base: Vec3 = [crane.baseX, crane.baseY, 0];
  const pivot: Vec3 = [crane.baseX, crane.baseY, crane.mastHeight];
  const a = deg2rad(crane.jibAngle);
  const jibTip: Vec3 = [
    pivot[0] + crane.jibLength * Math.cos(a),
    pivot[1],
    pivot[2] + crane.jibLength * Math.sin(a),
  ];
  const hook: Vec3 = [jibTip[0], jibTip[1], jibTip[2] - HOOK_DROP];
  return { base, pivot, jibTip, hook };
}

/**
 * 计算每个吊点的吊索夹角（吊索与竖直方向的夹角，度）。
 * 多点抬吊时吊钩按吊点展向位置的均值对齐 x，吊索从吊钩连到各吊点。
 */
export function slingAngles(points: LiftPoint[], hook: Vec3): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of points) {
    const d = sub(p.position, hook);
    const horizontal = Math.hypot(d[0], d[1]);
    const vertical = Math.abs(d[2]);
    out.set(p.id, rad2deg(Math.atan2(horizontal, vertical || 1e-6)));
  }
  return out;
}

/** 角度是否在允许范围 */
export function isAngleInvalid(crane: CraneConfig, angleDeg: number): boolean {
  return angleDeg < crane.minSlingAngle || angleDeg > crane.maxSlingAngle;
}

/**
 * 吊装受力线（吊点 > 2 时启用）：按展向位置排序后，
 * 相邻吊点依次连接并汇到吊钩，形成吊装示意折线。
 * 返回每条线的两个端点（世界/局部坐标，与输入一致）。
 */
export function forceLines(points: LiftPoint[], hook: Vec3): Array<[Vec3, Vec3]> {
  if (points.length <= 2) return [];
  const ordered = [...points].sort((a, b) => a.station - b.station);
  const lines: Array<[Vec3, Vec3]> = [];
  for (let i = 0; i < ordered.length - 1; i++) {
    lines.push([ordered[i].position, ordered[i + 1].position]);
  }
  for (const p of ordered) lines.push([p.position, hook]);
  return lines;
}

/** 吊索长度列表（用于界面显示） */
export function slingLengths(points: LiftPoint[], hook: Vec3): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of points) out.set(p.id, dist(p.position, hook));
  return out;
}
