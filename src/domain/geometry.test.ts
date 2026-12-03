import { describe, expect, it } from 'vitest';
import { clamp, gapBetween, makeRect, nearestGridColumn, overlapAmount, rectsOverlap } from './geometry';
import { sampleVenue } from '@/data/sampleVenue';

describe('geometry 矩形与柱点', () => {
  it('rectsOverlap 区分相交与分离', () => {
    const a = makeRect(0, 0, 2, 2);
    expect(rectsOverlap(a, makeRect(1, 1, 3, 3))).toBe(true);
    expect(rectsOverlap(a, makeRect(2, 0, 4, 2))).toBe(false); // 共边不算重叠
    expect(rectsOverlap(a, makeRect(5, 5, 6, 6))).toBe(false);
  });

  it('overlapAmount 给出各轴穿透厚度', () => {
    const a = makeRect(0, 0, 2, 2);
    const b = makeRect(1, 0, 3, 2);
    const o = overlapAmount(a, b);
    expect(o.x).toBeCloseTo(1);
    expect(o.z).toBeCloseTo(2);
    expect(gapBetween(a, b).x).toBeCloseTo(-1);
  });

  it('gapBetween 分离时为正净距', () => {
    const a = makeRect(0, 0, 1, 1);
    const b = makeRect(2, 0, 3, 1);
    expect(gapBetween(a, b).x).toBeCloseTo(1);
  });

  it('nearestGridColumn 返回最近柱点与距离', () => {
    const { column, distance } = nearestGridColumn({ x: 0.1, z: -9.1 }, sampleVenue.grid);
    expect(column.id).toBe('C-01-01');
    expect(distance).toBeCloseTo(Math.hypot(0.1, 0.1));
  });

  it('clamp 限幅', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});
