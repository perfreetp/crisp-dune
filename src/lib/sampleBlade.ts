/** 内置示例叶片：60 m 级风电叶片，6 个分段 */
import type { BladeModel } from './types';

export function createSampleBlade(): BladeModel {
  // r, chord, twist°, prebend, 相对厚度
  const raw: Array<[number, number, number, number, number]> = [
    [0, 4.2, 13.5, 0.0, 1.0],
    [3, 4.6, 13.5, 0.05, 1.0],
    [8, 4.8, 12.0, 0.15, 0.62],
    [15, 4.5, 10.2, 0.35, 0.45],
    [25, 3.9, 7.8, 0.7, 0.34],
    [35, 3.2, 5.6, 1.1, 0.28],
    [45, 2.4, 3.4, 1.55, 0.23],
    [52, 1.7, 1.8, 1.85, 0.2],
    [57, 1.1, 0.7, 2.0, 0.18],
    [60, 0.6, 0.0, 2.1, 0.18],
  ];
  return {
    name: '示例叶片 B-60（内置参数化模型）',
    length: 60,
    spar: { halfWidthRatio: 0.08, centerChord: 0.25 },
    stations: raw.map(([r, chord, twist, prebend, thickness]) => ({
      r, chord, twist, prebend, thickness,
    })),
    segments: [
      { id: 'seg-1', name: '叶根段 S1（0–8 m）', rStart: 0, rEnd: 8 },
      { id: 'seg-2', name: '过渡段 S2（8–15 m）', rStart: 8, rEnd: 15 },
      { id: 'seg-3', name: '主梁段 S3（15–30 m）', rStart: 15, rEnd: 30 },
      { id: 'seg-4', name: '主梁段 S4（30–45 m）', rStart: 30, rEnd: 45 },
      { id: 'seg-5', name: '外段 S5（45–54 m）', rStart: 45, rEnd: 54 },
      { id: 'seg-6', name: '叶尖段 S6（54–60 m）', rStart: 54, rEnd: 60 },
    ],
  };
}
