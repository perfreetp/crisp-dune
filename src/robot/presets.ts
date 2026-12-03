import type { RobotPreset } from '../types.js';

const P = Math.PI;

/** 预设机型(标准 DH,尺寸单位 m,限位单位 rad) */
export const ROBOT_PRESETS: RobotPreset[] = [
  {
    id: 'arm-10kg',
    name: '六轴 10kg(臂展 1.3m)',
    dh: [
      { a: 0, alpha: P / 2, d: 0.128 },
      { a: -0.613, alpha: 0, d: 0 },
      { a: -0.571, alpha: 0, d: 0 },
      { a: 0, alpha: P / 2, d: 0.164 },
      { a: 0, alpha: -P / 2, d: 0.116 },
      { a: 0, alpha: 0, d: 0.092 },
    ],
    limits: [
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
    ],
  },
  {
    id: 'arm-5kg',
    name: '六轴 5kg(臂展 0.85m)',
    dh: [
      { a: 0, alpha: P / 2, d: 0.089 },
      { a: -0.425, alpha: 0, d: 0 },
      { a: -0.392, alpha: 0, d: 0 },
      { a: 0, alpha: P / 2, d: 0.109 },
      { a: 0, alpha: -P / 2, d: 0.095 },
      { a: 0, alpha: 0, d: 0.082 },
    ],
    limits: [
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
    ],
  },
  {
    id: 'arm-3kg',
    name: '六轴 3kg(臂展 0.5m)',
    dh: [
      { a: 0, alpha: P / 2, d: 0.152 },
      { a: -0.244, alpha: 0, d: 0 },
      { a: -0.213, alpha: 0, d: 0 },
      { a: 0, alpha: P / 2, d: 0.112 },
      { a: 0, alpha: -P / 2, d: 0.085 },
      { a: 0, alpha: 0, d: 0.082 },
    ],
    limits: [
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
      [-P, P],
    ],
  },
];

export function getPreset(id: string): RobotPreset {
  return ROBOT_PRESETS.find((r) => r.id === id) ?? ROBOT_PRESETS[0];
}

/** 近似最大臂展(用于包络圆与初始视野) */
export function maxReach(robot: RobotPreset): number {
  let reach = 0;
  for (const p of robot.dh) reach += Math.abs(p.a) + Math.abs(p.d);
  return reach;
}
