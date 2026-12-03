// 招商名单到南北两排的初始化(场景 2),以及临街排整体模板替换(场景 5)。
import { rowSigns } from './axis';
import { cloneState } from './clone';
import { getModule, resolveStallDims } from './catalog';
import type {
  ModuleCatalog,
  ProjectState,
  RowState,
  StallCategory,
  StallState,
  TenantRosterEntry,
  Venue,
} from './types';
import {
  DEFAULT_MIN_DEPTH,
  DEFAULT_SEAM_DEPTH_BUDGET,
} from './constants';

function baselineZFor(venue: Venue, side: 'NORTH' | 'SOUTH'): number {
  const half = venue.aisle.nominalWidth / 2;
  return side === 'NORTH' ? venue.aisle.centerZ + half : venue.aisle.centerZ - half;
}

function makeRow(
  venue: Venue,
  side: 'NORTH' | 'SOUTH',
  role: 'STREET' | 'INNER',
  stallIds: string[],
): RowState {
  const signs = rowSigns(side);
  const baselineZ = baselineZFor(venue, side);
  return {
    id: `row:${side}`,
    venueId: venue.id,
    side,
    role,
    axis: {
      startX: venue.aisle.startX,
      nominalBaselineZ: baselineZ,
      baselineZ,
      outwardDir: signs.outwardDir,
      facingDir: signs.facingDir,
    },
    stallIds,
  };
}

function makeStall(
  entry: TenantRosterEntry,
  rowId: string,
  catalog: ModuleCatalog,
): StallState {
  const frame = getModule(catalog, entry.frameSku);
  const dims = resolveStallDims(
    // 用一个临时摊位求标准宽,深度/高度取名单与框架默认。
    {
      id: entry.stallNo,
      rowId,
      stallNo: entry.stallNo,
      category: entry.category,
      frameSku: entry.frameSku,
      dims: { width: 0, depth: entry.requiredDepth, height: frame.height },
      legs: [],
      conflictIds: [],
    },
    catalog,
  );
  return {
    id: `stall:${entry.stallNo}`,
    rowId,
    stallNo: entry.stallNo,
    category: entry.category,
    frameSku: entry.frameSku,
    backboardSku: entry.backboardSku,
    dims: { width: dims.width, depth: entry.requiredDepth, height: frame.height },
    legs: [],
    conflictIds: [],
  };
}

/**
 * 由场地、目录、名单构建初始项目。
 * 编号 N-xx 归北排、S-xx 归南排;北排为临街排(STREET),南排为内侧排。
 * 两排 stallIds 均沿 +X 有序,摊面朝通道。
 */
export function buildProject(
  venue: Venue,
  catalog: ModuleCatalog,
  roster: TenantRosterEntry[],
): ProjectState {
  const northEntries = roster.filter((e) => e.stallNo.startsWith('N'));
  const southEntries = roster.filter((e) => e.stallNo.startsWith('S'));

  const stalls: Record<string, StallState> = {};
  const northIds: string[] = [];
  const southIds: string[] = [];

  for (const entry of northEntries) {
    const stall = makeStall(entry, 'row:NORTH', catalog);
    stalls[stall.id] = stall;
    northIds.push(stall.id);
  }
  for (const entry of southEntries) {
    const stall = makeStall(entry, 'row:SOUTH', catalog);
    stalls[stall.id] = stall;
    southIds.push(stall.id);
  }

  const rows: Record<string, RowState> = {
    'row:NORTH': makeRow(venue, 'NORTH', 'STREET', northIds),
    'row:SOUTH': makeRow(venue, 'SOUTH', 'INNER', southIds),
  };

  return {
    venue,
    catalog,
    rows,
    rowOrder: ['row:NORTH', 'row:SOUTH'],
    stalls,
    settings: {
      snapTolerance: catalog.snapTolerance,
      minGap: catalog.minGap,
      seamDepthBudget: DEFAULT_SEAM_DEPTH_BUDGET,
      minDepth: DEFAULT_MIN_DEPTH,
    },
  };
}

export interface RowTemplate {
  frameSku: string;
  backboardSku?: string;
}

/**
 * 场景 5:把一整排替换为指定框架 + 背板模板(临街排整体换带背板双开间)。
 * 不可变更新:返回新 ProjectState,宽度按新框架 bay 数重算,接缝随后由 reflow 重校验。
 */
export function applyRowTemplate(
  state: ProjectState,
  rowId: string,
  tpl: RowTemplate,
): ProjectState {
  const next: ProjectState = cloneState(state);
  const row = next.rows[rowId];
  if (!row) throw new Error(`排不存在: ${rowId}`);
  const frame = getModule(next.catalog, tpl.frameSku);
  for (const sid of row.stallIds) {
    const stall = next.stalls[sid];
    stall.frameSku = tpl.frameSku;
    if (tpl.backboardSku) stall.backboardSku = tpl.backboardSku;
    const width = frame.bays * next.catalog.bayWidth;
    stall.dims = { ...stall.dims, width, height: frame.height };
  }
  return next;
}

/** 统计各类摊位数量(供 UI 与测试)。 */
export function countByCategory(
  stalls: Record<string, StallState>,
): Record<StallCategory, number> {
  const result: Record<StallCategory, number> = { FRESH: 0, COOKED: 0, GROCERY: 0 };
  for (const s of Object.values(stalls)) result[s.category] += 1;
  return result;
}
