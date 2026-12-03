// 排内推位 + 主通道净宽约束 + 总装流水线。纯函数,不修改入参。
import { depthExtent, rowSigns } from './axis';
import { buildBackboard, computeDisplayCounter, getModule, resolveStallDims } from './catalog';
import { evaluateSeam, seamToConflict } from './connector';
import { makeRect } from './geometry';
import { buildSnapReport } from './grid';
import { detectSeamDepthConflicts } from './conflict';
import type {
  AisleClearanceResult,
  Conflict,
  ProjectState,
  ReflowResult,
  RowLayout,
  RowState,
  SeamConnector,
  StallPlacement,
  StallState,
} from './types';

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 由输入内容派生确定性 tick,供 three 层做更新标记(无 Date/random 依赖)。 */
export function computeTick(state: ProjectState): number {
  const parts = state.rowOrder.map((rid) => {
    const row = state.rows[rid];
    return row.stallIds
      .map((sid) => {
        const s = state.stalls[sid];
        return `${s.stallNo}:${s.frameSku}:${s.backboardSku ?? '-'}:${s.dims.width}/${s.dims.depth}/${s.dims.height}`;
      })
      .join('|');
  });
  return hashString(parts.join('||'));
}

/** 顺序累加 bay 宽度推位:摊位沿 +X 首尾相接,接缝 x = 下一摊 x0。 */
export function placeRow(
  row: RowState,
  stalls: Record<string, StallState>,
  catalog: ProjectState['catalog'],
): RowLayout {
  const signs = rowSigns(row.side);
  let cursor = row.axis.startX;
  const items: RowLayout['items'] = [];
  for (const stallId of row.stallIds) {
    const stall = stalls[stallId];
    const dims = resolveStallDims(stall, catalog);
    const frame = getModule(catalog, stall.frameSku);
    const x0 = cursor;
    const x1 = cursor + dims.width;
    const { zFront, zBack } = depthExtent(
      row.axis.baselineZ,
      dims.depth,
      signs.outwardDir,
      frame.frontOverhang,
    );
    const placement: StallPlacement = {
      x0,
      x1,
      zFront,
      zBack,
      center: { x: (x0 + x1) / 2, y: dims.height / 2, z: (zFront + zBack) / 2 },
      footprint: makeRect(x0, Math.min(zFront, zBack), x1, Math.max(zFront, zBack)),
    };
    items.push({ stallId, placement });
    cursor = x1;
  }
  return {
    rowId: row.id,
    totalWidth: cursor - row.axis.startX,
    baselineZ: row.axis.baselineZ,
    shiftZ: row.axis.baselineZ - row.axis.nominalBaselineZ,
    items,
  };
}

function frontEdge(row: RowState, layout: RowLayout): number {
  // 北排朝 -Z,前沿=最小 z;南排朝 +Z,前沿=最大 z。
  return row.side === 'NORTH'
    ? Math.min(...layout.items.map((it) => it.placement.zFront))
    : Math.max(...layout.items.map((it) => it.placement.zFront));
}

function outerEdge(row: RowState, layout: RowLayout): number {
  return row.side === 'NORTH'
    ? Math.max(...layout.items.map((it) => it.placement.zBack))
    : Math.min(...layout.items.map((it) => it.placement.zBack));
}

/**
 * 主通道净宽约束(场景 7)。
 * 净宽 = 北排前沿 z − 南排前沿 z;不足则两排各向外移 delta/2。
 * 临街排外移会越场地边界时,改由可移动的另一侧整排全额外移;仍越界落 VENUE_BOUNDARY。
 * 外移只改基线 z 并重算 z,不动 x 与接缝。
 */
export function enforceAisleClearance(
  state: ProjectState,
  layoutsIn: RowLayout[],
): { layouts: RowLayout[]; aisle: AisleClearanceResult; boundaryErrors: Conflict[] } {
  const { venue, rows, catalog } = state;
  const byId = new Map(layoutsIn.map((l) => [l.rowId, l]));
  const north = layoutsIn.find((l) => rows[l.rowId].side === 'NORTH');
  const south = layoutsIn.find((l) => rows[l.rowId].side === 'SOUTH');
  const boundaryErrors: Conflict[] = [];
  if (!north || !south) {
    const aisle: AisleClearanceResult = {
      before: 0,
      after: 0,
      required: venue.aisle.minClearWidth,
      shiftedRowIds: [],
    };
    return { layouts: layoutsIn, aisle, boundaryErrors };
  }
  const northRow = rows[north.rowId];
  const southRow = rows[south.rowId];
  const before = frontEdge(northRow, north) - frontEdge(southRow, south);
  const delta = venue.aisle.minClearWidth - before;
  const shiftedRowIds: string[] = [];

  if (delta <= 0) {
    return {
      layouts: layoutsIn,
      aisle: { before, after: before, required: venue.aisle.minClearWidth, shiftedRowIds },
      boundaryErrors,
    };
  }

  // 各排向外可移动的剩余空间(到场地边界)。
  const room = (row: RowState, layout: RowLayout): number => {
    const edge = outerEdge(row, layout);
    const b = venue.bounds;
    return row.side === 'NORTH' ? b.minZ + b.depth - edge : edge - b.minZ;
  };

  const northRoom = room(northRow, north);
  const southRoom = room(southRow, south);
  const northStreet = northRow.role === 'STREET';
  const southStreet = southRow.role === 'STREET';

  // 期望位移量(米,正数):北排朝 +Z、南排朝 -Z。
  let northShift = delta / 2;
  let southShift = delta / 2;

  // 临街排若空间不足,把它承担的份额转给另一侧。
  if (northStreet && northRoom < northShift) {
    southShift += northShift - northRoom;
    northShift = Math.max(0, northRoom);
  }
  if (southStreet && southRoom < southShift) {
    northShift += southShift - southRoom;
    southShift = Math.max(0, southRoom);
  }
  // 二次校验:转移后另一侧也可能不足。
  if (northShift > northRoom) {
    boundaryErrors.push(makeBoundaryError(north.rowId, northShift - northRoom));
    northShift = Math.max(0, northRoom);
  }
  if (southShift > southRoom) {
    boundaryErrors.push(makeBoundaryError(south.rowId, southShift - southRoom));
    southShift = Math.max(0, southRoom);
  }

  const shiftOf = (rowId: string): number => {
    if (rowId === north.rowId) return northRow.axis.outwardDir * northShift;
    if (rowId === south.rowId) return southRow.axis.outwardDir * southShift;
    return 0;
  };

  const layouts = state.rowOrder.map((rid) => {
    const base = byId.get(rid);
    if (!base) throw new Error(`缺少排布局: ${rid}`);
    const dz = shiftOf(rid);
    if (dz === 0) return base;
    shiftedRowIds.push(rid);
    const row = rows[rid];
    const movedRow: RowState = {
      ...row,
      axis: { ...row.axis, baselineZ: row.axis.baselineZ + dz },
    };
    return placeRow(movedRow, state.stalls, catalog);
  });

  const newNorth = layouts.find((l) => l.rowId === north.rowId)!;
  const newSouth = layouts.find((l) => l.rowId === south.rowId)!;
  const after = frontEdge(northRow, newNorth) - frontEdge(southRow, newSouth);
  return {
    layouts,
    aisle: { before, after, required: venue.aisle.minClearWidth, shiftedRowIds },
    boundaryErrors,
  };
}

function makeBoundaryError(rowId: string, overflow: number): Conflict {
  return {
    id: `conflict:boundary:${rowId}`,
    kind: 'VENUE_BOUNDARY',
    severity: 'ERROR',
    rowId,
    stallIds: [],
    message: `整排回收超出场地边界,缺口 ${overflow.toFixed(2)}m,请减少摊位或进深`,
    detail: { rowId, overflow },
  };
}

/** 摊位有效进深 = 进深 + 朝通道挑出量(挑出越大,占用的后排服务预算越多)。 */
export function effectiveDepth(stall: StallState, catalog: ProjectState['catalog']): number {
  return stall.dims.depth + getModule(catalog, stall.frameSku).frontOverhang;
}

/** 总装流水线:只读输入,所有派生结果放进 ReflowResult。 */
export function reflowProject(state: ProjectState): ReflowResult {
  const { venue, rows, rowOrder, stalls, catalog } = state;

  // 1. 各排推位
  const initialLayouts = rowOrder.map((rid) => placeRow(rows[rid], stalls, catalog));

  // 2. 主通道净宽约束
  const { layouts, aisle, boundaryErrors } = enforceAisleClearance(state, initialLayouts);
  const layoutById: Record<string, RowLayout> = {};
  const placements: Record<string, StallPlacement> = {};
  for (const l of layouts) {
    layoutById[l.rowId] = l;
    for (const it of l.items) placements[it.stallId] = it.placement;
  }

  // 3. 接缝连接件
  const seams: SeamConnector[] = [];
  for (const row of rowOrder.map((rid) => rows[rid])) {
    for (let i = 0; i < row.stallIds.length - 1; i++) {
      const left = stalls[row.stallIds[i]];
      const right = stalls[row.stallIds[i + 1]];
      const x = placements[right.id].x0;
      seams.push(evaluateSeam(left, right, row.id, i, x, catalog));
    }
  }

  // 4. 立柱落点(派生,不回写输入)
  const stallList = rowOrder.flatMap((rid) => rows[rid].stallIds.map((sid) => stalls[sid]));
  const gridReports = buildSnapReport(stallList, placements, catalog, venue.grid);
  const legsByStall = new Map(gridReports.map((r) => [r.stallId, r.legs]));

  // 5. 冲突
  const conflicts: Conflict[] = [];
  for (const seam of seams) if (seam.status === 'MISMATCH') conflicts.push(seamToConflict(seam));
  conflicts.push(...detectSeamDepthConflicts(state));
  conflicts.push(...boundaryErrors);
  if (aisle.after < aisle.required - 1e-9) {
    conflicts.push({
      id: 'conflict:aisle',
      kind: 'AISLE_CLEARANCE',
      severity: 'ERROR',
      stallIds: [],
      message: `主通道净宽 ${aisle.after.toFixed(2)}m 小于要求 ${aisle.required.toFixed(2)}m`,
      detail: { before: aisle.before, after: aisle.after, required: aisle.required },
    });
  }
  for (const report of gridReports) {
    if (report.maxDeviation > catalog.snapTolerance) {
      conflicts.push({
        id: `conflict:snap:${report.stallId}`,
        kind: 'GRID_SNAP_WARNING',
        severity: 'WARNING',
        stallIds: [report.stallId],
        message: `摊位立柱最大落点偏差 ${report.maxDeviation.toFixed(2)}m 超过容差`,
        detail: { stallId: report.stallId, maxDeviation: report.maxDeviation },
      });
    }
  }

  const conflictIdsByStall = new Map<string, string[]>();
  for (const c of conflicts) {
    for (const sid of c.stallIds) {
      const arr = conflictIdsByStall.get(sid) ?? [];
      arr.push(c.id);
      conflictIdsByStall.set(sid, arr);
    }
  }

  // 6. 组装派生摊位视图(背板/陈列台/立柱/冲突)
  const derivedStalls: ReflowResult['derivedStalls'] = {};
  for (const stall of stallList) {
    const p = placements[stall.id];
    derivedStalls[stall.id] = {
      source: stall,
      placement: p,
      backboard: buildBackboard(stall, p, catalog),
      displayCounter: computeDisplayCounter(stall, p, catalog),
      legs: legsByStall.get(stall.id) ?? [],
      conflictIds: conflictIdsByStall.get(stall.id) ?? [],
    };
  }

  return {
    rowLayouts: layoutById,
    seams,
    conflicts,
    aisle,
    gridReports,
    derivedStalls,
    tick: computeTick(state),
  };
}
