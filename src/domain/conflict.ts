// 接缝进深冲突检测(场景 10)与"收隔壁进深再顺排"贪心求解。
import { cloneState } from './clone';
import {
  SOLVE_DEPTH_STEP,
  SOLVE_MAX_ITERATIONS,
} from './constants';
import { effectiveDepth, reflowProject } from './reflow';
import type {
  Conflict,
  ProjectState,
  ReflowResult,
  SolveOptions,
  SolveResult,
  DepthAdjustment,
} from './types';

/**
 * 同排相邻两摊共用后排服务区。两摊"有效进深"(进深 + 朝通道挑出)之和
 * 超过项目的接缝进深预算时,判定为接缝进深冲突:
 *  - 超预算但不足一个 minGap:间距不足(WARNING)
 *  - 超出一个 minGap 及以上:占位重叠,背板被顶开(ERROR)
 * 冲突始终带相邻两摊编号。
 */
export function detectSeamDepthConflicts(
  state: ProjectState,
): Conflict[] {
  const conflicts: Conflict[] = [];
  const budget = state.settings.seamDepthBudget;
  const minGap = state.settings.minGap;

  for (const rowId of state.rowOrder) {
    const row = state.rows[rowId];
    for (let i = 0; i < row.stallIds.length - 1; i++) {
      const left = state.stalls[row.stallIds[i]];
      const right = state.stalls[row.stallIds[i + 1]];
      const dl = effectiveDepth(left, state.catalog);
      const dr = effectiveDepth(right, state.catalog);
      const overflow = dl + dr - budget;
      if (overflow <= 0) continue;

      const isOverlap = overflow >= minGap;
      conflicts.push({
        id: `conflict:seam-depth:${row.id}:${i}`,
        kind: isOverlap ? 'FOOTPRINT_OVERLAP' : 'INSUFFICIENT_GAP',
        severity: isOverlap ? 'ERROR' : 'WARNING',
        rowId: row.id,
        stallIds: [left.id, right.id],
        message: isOverlap
          ? `接缝进深重叠 ${overflow.toFixed(2)}m:${left.stallNo} 与 ${right.stallNo} 后排构件顶碰`
          : `接缝进深间距不足:${left.stallNo} 与 ${right.stallNo} 净距小于 ${minGap}m`,
        detail: {
          seamIndex: i,
          leftStallId: left.id,
          rightStallId: right.id,
          leftDepth: dl,
          rightDepth: dr,
          budget,
          overflow,
        },
      });
    }
  }
  return conflicts;
}

function depthErrors(r: ReflowResult): Conflict[] {
  // 求解器只处理进深类错误;连接件错位等其它问题不在"收进深"职责内。
  return r.conflicts.filter(
    (c) => c.severity === 'ERROR' && (c.kind === 'FOOTPRINT_OVERLAP' || c.kind === 'INSUFFICIENT_GAP'),
  );
}

/**
 * 贪心迭代:每轮找出与 editedStallId 同排、卷入 ERROR 进深冲突的相邻摊位,
 * 按 depthStep 收缩其进深,然后跑完整 reflow(通道/背板/柱网同步刷新)。
 * 终止三态:无 ERROR(成功)/ 目标摊到达 minDepth(失败,保留醒目冲突)/ 达迭代上限。
 */
export function solveDepthConflicts(
  state: ProjectState,
  editedStallId: string,
  opts: SolveOptions = {},
): SolveResult {
  const maxIterations = opts.maxIterations ?? SOLVE_MAX_ITERATIONS;
  const depthStep = opts.depthStep ?? SOLVE_DEPTH_STEP;
  const minDepth = opts.minDepth ?? state.settings.minDepth;

  const work: ProjectState = cloneState(state);
  const editedRowId = work.stalls[editedStallId]?.rowId;
  const adjustments: DepthAdjustment[] = [];
  let lastReflow = reflowProject(work);
  let iterations = 0;

  for (; iterations < maxIterations; iterations++) {
    const errors = depthErrors(lastReflow);
    if (errors.length === 0) {
      return {
        next: work,
        reflow: lastReflow,
        iterations,
        resolved: true,
        adjustments,
        remaining: [],
      };
    }

    // 候选:与编辑摊同排、被进深冲突卷入、且不是编辑摊本身的邻居。
    const targetIds = new Set<string>();
    for (const c of errors) {
      if (c.rowId !== editedRowId) continue;
      for (const sid of c.stallIds) {
        if (sid !== editedStallId) targetIds.add(sid);
      }
    }

    let progressed = false;
    for (const sid of targetIds) {
      const stall = work.stalls[sid];
      const from = stall.dims.depth;
      const to = Math.max(minDepth, from - depthStep);
      if (to < from) {
        stall.dims = { ...stall.dims, depth: to };
        adjustments.push({ stallId: sid, fromDepth: from, toDepth: to });
        progressed = true;
      }
    }

    if (!progressed) {
      return {
        next: work,
        reflow: lastReflow,
        iterations,
        resolved: false,
        adjustments,
        remaining: depthErrors(lastReflow),
      };
    }
    lastReflow = reflowProject(work);
  }

  return {
    next: work,
    reflow: lastReflow,
    iterations,
    resolved: depthErrors(lastReflow).length === 0,
    adjustments,
    remaining: depthErrors(lastReflow),
  };
}
