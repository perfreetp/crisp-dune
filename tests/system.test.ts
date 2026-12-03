import { describe, expect, it } from 'vitest';
import { parseBladeModel } from '../src/lib/importer';
import { craneGeometry, forceLines, isAngleInvalid, slingAngles } from '../src/lib/crane';
import { basketBladeGap, basketLocalBox, checkCollisions } from '../src/lib/collision';
import { createSampleBlade } from '../src/lib/sampleBlade';
import type { LiftPoint } from '../src/lib/types';
import { v } from '../src/lib/math';

describe('模型导入', () => {
  it('合法 JSON 解析', () => {
    const m = parseBladeModel(JSON.stringify({
      name: '测试叶片',
      length: 10,
      spar: { halfWidthRatio: 0.1, centerChord: 0.3 },
      stations: [
        { r: 0, chord: 1, twist: 0, prebend: 0, thickness: 1 },
        { r: 10, chord: 0.2, twist: 0, prebend: 0.2, thickness: 0.18 },
      ],
    }));
    expect(m.name).toBe('测试叶片');
    expect(m.segments).toHaveLength(1);
  });

  it('缺分段时自动切分', () => {
    const m = parseBladeModel(JSON.stringify({
      length: 10,
      stations: [
        { r: 0, chord: 1, twist: 0, prebend: 0, thickness: 1 },
        { r: 5, chord: 0.6, twist: 0, prebend: 0, thickness: 0.4 },
        { r: 10, chord: 0.2, twist: 0, prebend: 0, thickness: 0.18 },
      ],
    }));
    expect(m.segments).toHaveLength(2);
  });

  it('非法输入抛出中文错误', () => {
    expect(() => parseBladeModel('{bad')).toThrow(/合法 JSON/);
    expect(() => parseBladeModel(JSON.stringify({ length: 0, stations: [] }))).toThrow();
    expect(() => parseBladeModel(JSON.stringify({
      length: 10,
      stations: [
        { r: 5, chord: 1, twist: 0, prebend: 0, thickness: 1 },
        { r: 2, chord: 1, twist: 0, prebend: 0, thickness: 1 },
      ],
    }))).toThrow(/递增/);
  });
});

describe('吊机计算', () => {
  const crane = {
    baseX: 0, baseY: 0, mastHeight: 10, jibLength: 20,
    jibAngle: 45, minSlingAngle: 20, maxSlingAngle: 60,
  };

  it('吊臂尖随仰角变化', () => {
    const g45 = craneGeometry(crane);
    const gFlat = craneGeometry({ ...crane, jibAngle: 10 });
    expect(g45.jibTip[2]).toBeGreaterThan(gFlat.jibTip[2]);
    expect(g45.jibTip[0]).toBeLessThan(gFlat.jibTip[0]);
    // 吊臂长度守恒
    const dx = g45.jibTip[0] - g45.pivot[0];
    const dz = g45.jibTip[2] - g45.pivot[2];
    expect(Math.hypot(dx, dz)).toBeCloseTo(20);
  });

  it('吊索夹角与超限判定', () => {
    const g = craneGeometry(crane);
    const pts: LiftPoint[] = [
      { id: 'a', name: 'a', type: 'main', position: v(0, 0, 0), station: 0, surface: 'spar' },
    ];
    const angles = slingAngles(pts, g.hook);
    expect(angles.get('a')).toBeGreaterThan(0);
    expect(isAngleInvalid(crane, 10)).toBe(true);
    expect(isAngleInvalid(crane, 70)).toBe(true);
    expect(isAngleInvalid(crane, 45)).toBe(false);
  });

  it('多于两个吊点生成受力线', () => {
    const hook = v(0, 0, 20);
    const pts: LiftPoint[] = [
      { id: 'a', name: 'a', type: 'main', position: v(10, 0, 0), station: 10, surface: 'spar' },
      { id: 'b', name: 'b', type: 'main', position: v(20, 0, 0), station: 20, surface: 'spar' },
      { id: 'c', name: 'c', type: 'aux', position: v(30, 0, 0), station: 30, surface: 'skin' },
    ];
    const lines = forceLines(pts, hook);
    // 2 条相邻连线 + 3 条到吊钩
    expect(lines).toHaveLength(5);
    expect(forceLines(pts.slice(0, 2), hook)).toHaveLength(0);
  });
});

describe('碰撞与吊篮间隙', () => {
  const blade = createSampleBlade();
  const segmentBoxes = new Map(
    blade.segments.map((s) => [
      s.id,
      { min: v(s.rStart, -2, -2), max: v(s.rEnd, 2, 2) },
    ]),
  );

  it('包围盒相交的分段被列出', () => {
    const result = checkCollisions(blade, segmentBoxes, [
      { name: '吊臂', box: { min: v(16, -1, -1), max: v(18, 1, 1) } },
    ]);
    expect(result.contacts.some((c) => c.segmentId === 'seg-3')).toBe(true);
  });

  it('远离叶片时无接触', () => {
    const result = checkCollisions(blade, segmentBoxes, [
      { name: '吊臂', box: { min: v(16, 40, 40), max: v(18, 42, 42) } },
    ]);
    expect(result.contacts).toHaveLength(0);
  });

  it('吊篮包围盒尺寸正确且间隙随伸出距离增大', () => {
    const near = basketLocalBox({
      station: 30, height: -2, reach: 2, length: 6, width: 1.5, guardHeight: 1,
    });
    expect(near.max[0] - near.min[0]).toBeCloseTo(6);
    const g1 = basketBladeGap(blade, {
      station: 30, height: 0, reach: 2, length: 6, width: 1.5, guardHeight: 1,
    });
    const g2 = basketBladeGap(blade, {
      station: 30, height: 0, reach: 6, length: 6, width: 1.5, guardHeight: 1,
    });
    expect(g2).toBeGreaterThan(g1);
  });
});
