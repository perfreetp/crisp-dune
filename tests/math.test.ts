import { describe, expect, it } from 'vitest';
import {
  aabbFromPositions,
  aabbGap,
  aabbIntersect,
  closestPointOnAABB,
  rayMesh,
  transformAABB,
  v,
} from '../src/lib/math';

describe('AABB', () => {
  it('由点集生成包围盒', () => {
    const box = aabbFromPositions([-1, -2, -3, 4, 5, 6]);
    expect(box.min).toEqual([-1, -2, -3]);
    expect(box.max).toEqual([4, 5, 6]);
  });

  it('相交判定与间隙（相交时返回负的最小轴重叠量，分离时返回负的最小轴间距）', () => {
    const a = { min: v(0, 0, 0), max: v(2, 2, 2) };
    const b = { min: v(1, 1, 1), max: v(3, 3, 3) };
    const c = { min: v(3, 0, 0), max: v(4, 2, 2) };
    expect(aabbIntersect(a, b)).toBe(true);
    expect(aabbIntersect(a, c)).toBe(false);
    // 分离：x 方向间距 1 → 正间隙
    expect(aabbGap(a, c)).toBeCloseTo(1);
    // 相交：各轴重叠 1 → 负穿透量 -1
    expect(aabbGap(a, b)).toBeCloseTo(-1);
  });

  it('最近点', () => {
    const box = { min: v(0, 0, 0), max: v(1, 1, 1) };
    expect(closestPointOnAABB(v(5, -2, 0.5), box)).toEqual([1, 0, 0.5]);
  });

  it('平移矩阵变换 AABB', () => {
    const box = { min: v(0, 0, 0), max: v(1, 1, 1) };
    // 列主序平移矩阵
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1];
    const out = transformAABB(box, m);
    expect(out.min).toEqual([10, 20, 30]);
    expect(out.max).toEqual([11, 21, 31]);
  });
});

describe('射线/网格求交', () => {
  it('命中 z=0 平面上的三角形', () => {
    // 两个三角形组成的方块
    const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0];
    const indices = [0, 1, 2, 1, 3, 2];
    const hit = rayMesh(
      { origin: v(0.25, 0.25, 5), dir: v(0, 0, -1) },
      positions,
      indices,
    );
    expect(hit).not.toBeNull();
    expect(hit!.t).toBeCloseTo(5);
    expect(hit!.point[2]).toBeCloseTo(0);
  });

  it('背向/偏离时未命中', () => {
    const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0];
    const indices = [0, 1, 2];
    expect(rayMesh({ origin: v(5, 5, 5), dir: v(1, 0, 0) }, positions, indices)).toBeNull();
  });
});
