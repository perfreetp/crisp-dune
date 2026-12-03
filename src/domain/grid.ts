// 立柱落点与柱网软吸附偏差(只报告,不硬吸、不改真实坐标)。
import { legAnchors } from './catalog';
import { nearestGridColumn } from './geometry';
import type {
  ColumnGrid,
  GridSnapReport,
  LegPlacement,
  ModuleCatalog,
  StallPlacement,
  StallState,
} from './types';

/** 由立柱锚点求每根立柱的最近柱点与偏差,标记是否在容差内。 */
export function placeLegs(
  stall: StallState,
  p: StallPlacement,
  catalog: ModuleCatalog,
  grid: ColumnGrid,
): LegPlacement[] {
  const tolerance = catalog.snapTolerance;
  return legAnchors(stall, p, catalog).map((anchor, idx) => {
    const { column, distance } = nearestGridColumn({ x: anchor.x, z: anchor.z }, grid);
    return {
      id: `${stall.id}:leg:${idx}`,
      position: anchor,
      nearestGridColumnId: column.id,
      deviation: distance,
      withinSnapTolerance: distance <= tolerance,
    };
  });
}

/** 汇总每摊最大偏差;超容差由 reflow 层据此产 GRID_SNAP_WARNING。 */
export function buildSnapReport(
  stalls: StallState[],
  placements: Record<string, StallPlacement>,
  catalog: ModuleCatalog,
  grid: ColumnGrid,
): GridSnapReport[] {
  const reports: GridSnapReport[] = [];
  for (const stall of stalls) {
    const p = placements[stall.id];
    if (!p) continue;
    const legs = placeLegs(stall, p, catalog, grid);
    const maxDeviation = legs.reduce((m, l) => Math.max(m, l.deviation), 0);
    reports.push({ stallId: stall.id, maxDeviation, legs });
  }
  return reports;
}
