import { describe, expect, it } from 'vitest';
import { reflowProject, placeRow } from './reflow';
import { makeProject, stallIdByNo, withStallDims } from './testHelpers';
import { rowSigns } from './axis';

describe('reflow 改尺寸整排重推(场景 6)', () => {
  it('改第 k 摊宽度,其后各摊平移宽度差且首尾相接无重叠', () => {
    const project = makeProject();
    const before = reflowProject(project);
    const row = project.rows['row:NORTH'];
    const target = row.stallIds[1]; // 第二个摊
    const widened = withStallDims(project, target, { width: 2.0 });
    const after = reflowProject(widened);

    const bItems = before.rowLayouts[row.id].items;
    const aItems = after.rowLayouts[row.id].items;
    // 第一个摊与被加宽摊本身起点不变(起点只由前面的摊位决定)
    expect(aItems[0].placement.x0).toBeCloseTo(bItems[0].placement.x0);
    expect(aItems[1].placement.x0).toBeCloseTo(bItems[1].placement.x0);
    // 被加宽摊之后的所有摊整体右移 1m
    for (let i = 2; i < aItems.length; i++) {
      expect(aItems[i].placement.x0 - bItems[i].placement.x0).toBeCloseTo(1.0);
    }
    // 首尾相接
    for (let i = 1; i < aItems.length; i++) {
      expect(aItems[i].placement.x0).toBeCloseTo(aItems[i - 1].placement.x1);
    }
    expect(after.rowLayouts[row.id].totalWidth - before.rowLayouts[row.id].totalWidth).toBeCloseTo(1.0);
  });

  it('改高度/进深后背板高度与立柱世界坐标跟随,且 tick 变化', () => {
    const project = makeProject();
    const sId = stallIdByNo(project, 'N-02');
    const before = reflowProject(project);
    const changed = withStallDims(project, sId, { height: 2.5, depth: 1.5 });
    const after = reflowProject(changed);
    expect(after.tick).not.toBe(before.tick);
    // 北排后沿 zBack 随后进深增大;前沿(朝通道)不变
    expect(after.derivedStalls[sId].placement.zBack).not.toBeCloseTo(
      before.derivedStalls[sId].placement.zBack,
    );
    expect(after.derivedStalls[sId].placement.zFront).toBeCloseTo(
      before.derivedStalls[sId].placement.zFront,
    );
    // 后立柱(z 较大者)世界坐标跟随,且 x 不变
    const backLeg = (legs: typeof after.derivedStalls[string]['legs']) =>
      [...legs].sort((a, b) => b.position.z - a.position.z)[0];
    expect(backLeg(after.derivedStalls[sId].legs).position.z).not.toBeCloseTo(
      backLeg(before.derivedStalls[sId].legs).position.z,
    );
    expect(backLeg(after.derivedStalls[sId].legs).position.x).toBeCloseTo(
      backLeg(before.derivedStalls[sId].legs).position.x,
    );
  });

  it('placeRow 北排摊位由基线向 +Z 外扩', () => {
    const project = makeProject();
    const row = project.rows['row:NORTH'];
    const layout = placeRow(row, project.stalls, project.catalog);
    const p = layout.items[0].placement;
    expect(p.zBack).toBeGreaterThan(p.zFront);
    expect(rowSigns('NORTH').outwardDir).toBe(1);
  });
});

describe('reflow 主通道净宽回收(场景 7)', () => {
  it('净宽不足时整排外移,after 达标且只改 z 不改 x', () => {
    // 把名义通道压到 1.5,小于最小净宽 2.0,触发回收
    const project = makeProject();
    const squeezed: typeof project = structuredClone(project);
    squeezed.venue.aisle.nominalWidth = 1.5;
    for (const row of Object.values(squeezed.rows)) {
      const half = 0.75;
      const base = squeezed.venue.aisle.centerZ + (row.side === 'NORTH' ? half : -half);
      row.axis.nominalBaselineZ = base;
      row.axis.baselineZ = base;
    }
    const result = reflowProject(squeezed);
    expect(result.aisle.before).toBeLessThan(result.aisle.required);
    expect(result.aisle.after).toBeGreaterThanOrEqual(result.aisle.required - 1e-9);
    expect(result.aisle.shiftedRowIds.length).toBeGreaterThan(0);

    const original = reflowProject(project);
    for (const rowId of result.aisle.shiftedRowIds) {
      const a = result.rowLayouts[rowId].items;
      const b = original.rowLayouts[rowId].items;
      for (let i = 0; i < a.length; i++) {
        expect(a[i].placement.x0).toBeCloseTo(b[i].placement.x0); // x 不变
        expect(a[i].placement.zFront).not.toBeCloseTo(b[i].placement.zFront); // z 外移
      }
    }
  });

  it('净宽足够时不产生通道冲突、shiftZ 为 0', () => {
    const result = reflowProject(makeProject());
    expect(result.aisle.after).toBeGreaterThanOrEqual(result.aisle.required);
    expect(result.conflicts.some((c) => c.kind === 'AISLE_CLEARANCE')).toBe(false);
    for (const layout of Object.values(result.rowLayouts)) {
      expect(layout.shiftZ).toBeCloseTo(0);
    }
  });
});

describe('reflow 纯函数纪律', () => {
  it('reflow 不修改输入摊位(派生数据只在结果中)', () => {
    const project = makeProject();
    const snapshot = structuredClone(project);
    reflowProject(project);
    expect(project).toEqual(snapshot);
  });
});
