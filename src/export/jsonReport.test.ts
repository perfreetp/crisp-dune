import { describe, expect, it } from 'vitest';
import { buildStallGridJson } from './jsonReport';
import { reflowProject } from '@/domain/reflow';
import { makeProject, stallIdByNo } from '@/domain/testHelpers';

describe('buildStallGridJson 摊位编号/柱网报告(场景 9)', () => {
  it('每个摊位含编号、footprint、立柱偏差与连接件状态', () => {
    const p = makeProject();
    const report = buildStallGridJson(p, reflowProject(p)) as any;
    expect(report.venueId).toBe(p.venue.id);
    expect(Array.isArray(report.stalls)).toBe(true);
    expect(report.stalls).toHaveLength(Object.keys(p.stalls).length);

    const n01 = report.stalls.find((s: any) => s.stallNo === 'N-01');
    expect(n01.category).toBe('生鲜');
    expect(n01.footprint).toHaveProperty('x0');
    expect(n01.legs.length).toBeGreaterThan(0);
    for (const leg of n01.legs) {
      expect(leg.nearestGridColumnId).toMatch(/^C-\d{2}-\d{2}$/);
      expect(typeof leg.deviation).toBe('number');
      expect(typeof leg.withinSnapTolerance).toBe('boolean');
    }
  });

  it('顶层含通道净宽与冲突摘要', () => {
    const p = makeProject();
    const report = buildStallGridJson(p, reflowProject(p)) as any;
    expect(report.aisle).toMatchObject({ requiredClearWidth: p.venue.aisle.minClearWidth });
    expect(typeof report.aisle.clearWidth).toBe('number');
    expect(Array.isArray(report.conflicts)).toBe(true);
  });

  it('冲突摊位的 conflictIds 非空且能在顶层冲突中找到', () => {
    let p = makeProject();
    const a = stallIdByNo(p, 'N-01');
    // 改成熟食双开间制造进深冲突
    p = structuredClone(p);
    const frame = p.catalog.skus['FR-D-COOK'];
    p.stalls[a].frameSku = frame.sku;
    p.stalls[a].dims = {
      ...p.stalls[a].dims,
      width: frame.bays * p.catalog.bayWidth,
      height: frame.height,
    };
    const result = reflowProject(p);
    const report = buildStallGridJson(p, result) as any;
    const n01 = report.stalls.find((s: any) => s.stallNo === 'N-01');
    expect(n01.conflictIds.length).toBeGreaterThan(0);
    const ids = new Set(report.conflicts.map((c: any) => c.id));
    expect(n01.conflictIds.every((id: string) => ids.has(id))).toBe(true);
  });
});
