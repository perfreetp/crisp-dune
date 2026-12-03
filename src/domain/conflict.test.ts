import { describe, expect, it } from 'vitest';
import { detectSeamDepthConflicts, solveDepthConflicts } from './conflict';
import { reflowProject } from './reflow';
import { makeProject, stallIdByNo, withFrame } from './testHelpers';

function cookedDoubleProject() {
  // 场景 10:N-01 单开间加熟食操作台 -> 双开间(带 0.35 朝前挑出)
  let p = makeProject();
  const edited = stallIdByNo(p, 'N-01');
  p = withFrame(p, edited, 'FR-D-COOK');
  return { p, edited };
}

describe('场景 10 单改双顶开隔壁背板', () => {
  it('基线项目在默认预算下没有进深错误', () => {
    const p = makeProject();
    const errors = detectSeamDepthConflicts(p).filter((c) => c.severity === 'ERROR');
    expect(errors).toHaveLength(0);
  });

  it('改双开间后与隔壁接缝产生 FOOTPRINT_OVERLAP,且带相邻摊位信息', () => {
    const { p, edited } = cookedDoubleProject();
    const conflicts = detectSeamDepthConflicts(p);
    const overlap = conflicts.find(
      (c) => c.kind === 'FOOTPRINT_OVERLAP' && c.stallIds.includes(edited),
    );
    expect(overlap).toBeDefined();
    expect(overlap!.severity).toBe('ERROR');
    const neighbor = stallIdByNo(p, 'N-02');
    expect(overlap!.stallIds).toEqual(expect.arrayContaining([edited, neighbor]));
    expect(overlap!.detail).toHaveProperty('overflow');
  });

  it('收隔壁进深再顺排后进深错误消除,adjustments 记录邻摊深度下调', () => {
    const { p, edited } = cookedDoubleProject();
    const neighbor = stallIdByNo(p, 'N-02');
    const beforeDepth = p.stalls[neighbor].dims.depth;

    const result = solveDepthConflicts(p, edited);
    expect(result.resolved).toBe(true);
    expect(result.adjustments.length).toBeGreaterThan(0);
    expect(result.adjustments.every((a) => a.stallId === neighbor)).toBe(true);
    expect(result.next.stalls[neighbor].dims.depth).toBeLessThan(beforeDepth);
    // 编辑摊本身不被求解器改动
    expect(result.next.stalls[edited].dims.depth).toBe(p.stalls[edited].dims.depth);

    const finalDepthErrors = result.reflow.conflicts.filter(
      (c) =>
        c.severity === 'ERROR' &&
        (c.kind === 'FOOTPRINT_OVERLAP' || c.kind === 'INSUFFICIENT_GAP'),
    );
    expect(finalDepthErrors).toHaveLength(0);
  });

  it('求解器不修改原始输入(不可变)', () => {
    const { p, edited } = cookedDoubleProject();
    const snapshot = structuredClone(p);
    solveDepthConflicts(p, edited);
    expect(p).toEqual(snapshot);
  });

  it('到达 minDepth 仍无法满足时 resolved=false 且 remaining 非空', () => {
    const { p, edited } = cookedDoubleProject();
    const tight = structuredClone(p);
    tight.settings.seamDepthBudget = 1.0; // 即便都收到最小进深也超预算
    const result = solveDepthConflicts(tight, edited);
    expect(result.resolved).toBe(false);
    expect(result.remaining.length).toBeGreaterThan(0);
    // 邻摊已被压到 minDepth
    const neighbor = stallIdByNo(tight, 'N-02');
    expect(result.next.stalls[neighbor].dims.depth).toBeGreaterThanOrEqual(
      tight.settings.minDepth - 1e-9,
    );
  });
});

describe('reflow 集成冲突标记', () => {
  it('改双开间后 reflow 结果含 ERROR 冲突并在派生摊位 conflictIds 体现', () => {
    const { p, edited } = cookedDoubleProject();
    const result = reflowProject(p);
    const ids = result.derivedStalls[edited].conflictIds;
    expect(ids.length).toBeGreaterThan(0);
    expect(result.conflicts.some((c) => c.id === ids[0])).toBe(true);
  });
});
