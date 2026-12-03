/** PlayCanvas 1.77 数学 API 适配：补齐 transformPoint / 四元数旋转等便捷方法 */
import * as pc from 'playcanvas';
import type { Vec3 as BusinessVec3 } from '../lib/types';

/** Mat4 变换点（库已有，统一出口） */
export function mat4TransformPoint(m: pc.Mat4, v: pc.Vec3): pc.Vec3 {
  return m.transformPoint(v);
}

/** 四元数旋转向量（Vec3 无 transformByQuat，用旋转矩阵代替） */
export function rotateByQuat(q: pc.Quat, v: pc.Vec3): pc.Vec3 {
  const m = new pc.Mat4().setTRS(pc.Vec3.ZERO, q, pc.Vec3.ONE);
  return m.transformPoint(v);
}

/** 业务三元组 → pc.Vec3 */
export const toPc = (v: BusinessVec3): pc.Vec3 => new pc.Vec3(v[0], v[1], v[2]);

/** pc.Vec3 → 业务三元组 */
export const fromPc = (v: pc.Vec3): BusinessVec3 => [v.x, v.y, v.z];

/**
 * 从方向对构造四元数（替代旧版 setFromVectors）。
 * 把局部 x 轴（RIGHT）旋转到给定方向。
 */
export function quatFromTo(from: pc.Vec3, to: pc.Vec3): pc.Quat {
  return new pc.Quat().setFromDirections(from.clone().normalize(), to.clone().normalize());
}
