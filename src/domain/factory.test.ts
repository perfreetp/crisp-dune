import { describe, expect, it } from 'vitest';
import { applyRowTemplate, buildProject, countByCategory } from './factory';
import { reflowProject } from './reflow';
import { sampleVenue, buildColumnGrid } from '@/data/sampleVenue';
import { sampleRoster } from '@/data/sampleRoster';
import { makeProject } from './testHelpers';

describe('样例场地与柱网(场景 1)', () => {
  it('柱数 = countX × countZ,抽点坐标正确,编号唯一', () => {
    const grid = sampleVenue.grid;
    expect(grid.columns).toHaveLength(grid.countX * grid.countZ);
    const ids = new Set(grid.columns.map((c) => c.id));
    expect(ids.size).toBe(grid.columns.length);
    const c22 = grid.columns.find((c) => c.id === 'C-02-02')!;
    expect(c22.position).toEqual({ x: grid.origin.x + 3, z: grid.origin.z + 3 });
  });

  it('buildColumnGrid 行列与编号规则', () => {
    const g = buildColumnGrid({ x: 0, z: 0 }, 2, 2, 2, 2);
    expect(g.columns.map((c) => c.id)).toEqual(['C-01-01', 'C-02-01', 'C-01-02', 'C-02-02']);
  });
});

describe('buildProject 名单定量(场景 2)', () => {
  const project = makeProject();

  it('三类数量与名单一致', () => {
    const counts = countByCategory(project.stalls);
    const expected = sampleRoster.reduce<Record<string, number>>((acc, e) => {
      acc[e.category] = (acc[e.category] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts.FRESH).toBe(expected.FRESH);
    expect(counts.COOKED).toBe(expected.COOKED);
    expect(counts.GROCERY).toBe(expected.GROCERY);
  });

  it('requiredDepth 落到摊位 dims.depth', () => {
    const n04 = Object.values(project.stalls).find((s) => s.stallNo === 'N-04')!;
    expect(n04.dims.depth).toBeCloseTo(0.9);
  });

  it('生成南北两排,沿 +X 有序,朝向互逆指通道', () => {
    const north = project.rows['row:NORTH'];
    const south = project.rows['row:SOUTH'];
    expect(north.side).toBe('NORTH');
    expect(south.side).toBe('SOUTH');
    expect(north.axis.outwardDir).toBe(1);
    expect(south.axis.outwardDir).toBe(-1);
    expect(north.axis.facingDir).toBe(-1);
    expect(south.axis.facingDir).toBe(1);
    const layout = reflowProject(project).rowLayouts;
    const nItems = layout[north.id].items;
    for (let i = 1; i < nItems.length; i++) {
      expect(nItems[i].placement.x0).toBeGreaterThan(nItems[i - 1].placement.x0);
    }
  });
});

describe('applyRowTemplate 临街排整体替换(场景 5)', () => {
  it('临街排全部换成带背板双开间,另一排不变,宽度翻倍且接缝重校验', () => {
    const project = makeProject();
    const before = reflowProject(project);
    const next = applyRowTemplate(project, 'row:NORTH', {
      frameSku: 'FR-D-R',
      backboardSku: 'BB-DOUBLE',
    });
    const north = next.rows['row:NORTH'];
    for (const sid of north.stallIds) {
      expect(next.stalls[sid].frameSku).toBe('FR-D-R');
      expect(next.stalls[sid].backboardSku).toBe('BB-DOUBLE');
      expect(next.stalls[sid].dims.width).toBeCloseTo(2.0);
    }
    const south = next.rows['row:SOUTH'];
    expect(south.stallIds.every((sid) => next.stalls[sid].frameSku === 'FR-S-STD' || next.stalls[sid].frameSku === 'FR-S-DEEP')).toBe(true);

    const after = reflowProject(next);
    expect(after.rowLayouts[north.id].totalWidth).toBeGreaterThan(
      before.rowLayouts[north.id].totalWidth,
    );
    // 连续多个右扩展口双开间之间必然出现错位接缝
    expect(after.seams.some((s) => s.rowId === 'row:NORTH' && s.status === 'MISMATCH')).toBe(true);
  });

  it('buildProject 对未知 SKU 抛错', () => {
    expect(() =>
      buildProject(sampleVenue, sampleCatalogLike(), [
        { stallNo: 'N-01', category: 'FRESH', requiredDepth: 1, frameSku: 'NOPE' },
      ]),
    ).toThrow();
  });
});

function sampleCatalogLike() {
  return makeProject().catalog;
}
