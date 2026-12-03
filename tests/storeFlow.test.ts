import { describe, expect, it, beforeEach } from 'vitest';
import { store } from '../src/lib/store.svelte';
import { checkCollisions } from '../src/lib/collision';
import { createSampleBlade } from '../src/lib/sampleBlade';
import type { PickResult } from '../src/lib/types';
import { v } from '../src/lib/math';

const pick = (station: number, surface: 'spar' | 'skin' = 'spar'): PickResult => ({
  point: [station, 0.5, 0.3],
  station,
  segmentId: station < 8 ? 'seg-1' : 'seg-3',
  surface,
});

describe('布置方案业务流程', () => {
  beforeEach(() => {
    store.schemes = [];
    store.scheme.points = [];
    store.activeSchemeId = null;
  });

  it('拖放吊点：落点吸附并记录坐标与面类型', () => {
    const p = store.addPoint('main', pick(20));
    expect(store.scheme.points).toHaveLength(1);
    expect(p.position).toEqual([20, 0.5, 0.3]);
    expect(p.surface).toBe('spar');
    expect(store.selectedPointId).toBe(p.id);
  });

  it('角度超限标记：写入超范围角度后标红', () => {
    store.addPoint('main', pick(20));
    const p = store.scheme.points[0];
    // 直接构造超限角度表（引擎每帧的 writeSlingAngles 等价调用）
    store.writeSlingAngles(new Map([[p.id, 85]]));
    expect(p.angleInvalid).toBe(true);
    store.writeSlingAngles(new Map([[p.id, 40]]));
    expect(p.angleInvalid).toBe(false);
  });

  it('保存方案 → 另存对比 → 修改 → 切换回原方案位置整体还原', () => {
    store.addPoint('main', pick(20));
    store.setBasket({ reach: 3 });
    store.saveScheme();
    expect(store.schemes).toHaveLength(1);
    const firstId = store.scheme.id;

    store.saveAsScheme('对比 B');
    expect(store.schemes).toHaveLength(2);
    expect(store.scheme.id).not.toBe(firstId);

    // 在对比方案上改动
    store.addPoint('aux', pick(40, 'skin'));
    store.setBasket({ reach: 8 });
    expect(store.scheme.points).toHaveLength(2);
    expect(store.scheme.basket.reach).toBe(8);

    // 切回原方案：吊点与平台位置一起还原
    store.switchScheme(firstId);
    expect(store.scheme.points).toHaveLength(1);
    expect(store.scheme.basket.reach).toBe(3);
  });

  it('锁定切换：未锁定才能改方位角', () => {
    expect(store.scheme.rotorLocked).toBe(true);
    store.setAzimuth(30);
    expect(store.scheme.rotorAzimuth).toBe(0); // 锁定时不生效
    store.toggleLock();
    store.setAzimuth(30);
    expect(store.scheme.rotorAzimuth).toBe(30);
  });

  it('碰撞结果回写：接触分段进入 store 供侧栏列出', () => {
    const blade = createSampleBlade();
    const boxes = new Map(
      blade.segments.map((s) => [s.id, { min: v(s.rStart, -2, -2), max: v(s.rEnd, 2, 2) }]),
    );
    const result = checkCollisions(blade, boxes, [
      { name: '吊臂', box: { min: v(16, -1, -1), max: v(18, 1, 1) } },
    ]);
    store.writeCollision(result, 1.2);
    expect(store.collision.contacts.length).toBeGreaterThan(0);
    expect(store.basketGap).toBe(1.2);
    expect(store.collision.contacts[0].segmentId).toBe('seg-3');
  });

  it('删除吊点与视角跳转请求', () => {
    const p = store.addPoint('guide', pick(50));
    store.removePoint(p.id);
    expect(store.scheme.points).toHaveLength(0);
    store.requestFocus('seg-6');
    expect(store.focusRequest?.segmentId).toBe('seg-6');
    expect(store.focusRequest?.nonce).toBeGreaterThan(0);
  });
});
