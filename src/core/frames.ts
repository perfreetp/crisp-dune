// 阿偶 40 格动画的部件姿势表。帧号 1..40。
// 约定：部件图层的基础 offset 由场景工厂给出，这里返回每帧的额外位移（格）。
// 第 37 格是复盘故障格：角色自身左臂（画面右侧部件）前摆、压到身体右缘，
// 一旦图层顺序错（身体在左臂之上），重叠像素被身体盖住 → 视觉上"左臂跳了一下"。
import { BUG_FRAME } from './types.ts';

export interface PoseOffset {
  dx: number;
  dy: number;
}

export type PartId =
  | 'ch_xiaoou_head'
  | 'ch_xiaoou_body'
  | 'ch_xiaoou_left_arm' // 角色自身左臂（画面右侧）
  | 'ch_xiaoou_right_arm' // 角色自身右臂（画面左侧）
  | 'ch_xiaoou_legs';

const EMPTY: PoseOffset = { dx: 0, dy: 0 };

export function poseForFrame(frame: number): Record<PartId, PoseOffset> {
  const f = ((frame - 1) % 8 + 8) % 8; // 8 格一个走路循环
  const phase = (f / 8) * Math.PI * 2;
  const s = Math.sin(phase);
  const bob = Math.round(-Math.abs(s) * 1);

  const pose: Record<PartId, PoseOffset> = {
    ch_xiaoou_head: { dx: 0, dy: bob },
    ch_xiaoou_body: { dx: 0, dy: bob },
    ch_xiaoou_legs: { dx: Math.round(s * 2), dy: 0 },
    // 角色左臂在画面右侧，走路摆动方向与右腿? 保持对摆
    ch_xiaoou_left_arm: { dx: Math.round(-s * 2), dy: bob },
    ch_xiaoou_right_arm: { dx: Math.round(s * 2), dy: bob },
  };

  if (frame === BUG_FRAME) {
    // 关键故障姿态：左臂大幅前摆，x 方向压入身体约 3 格、上抬 1 格
    pose.ch_xiaoou_left_arm = { dx: -3, dy: -1 };
  }
  return pose;
}

/** 上一格（叠图对比用）；第 1 格的上一格回绕到第 40 格 */
export function prevFrame(frame: number): number {
  return frame <= 1 ? 40 : frame - 1;
}
