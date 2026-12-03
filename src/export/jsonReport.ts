// 摊位编号与柱网落点报告:回传主办方。
import { CATEGORY_LABEL } from '@/domain/constants';
import type { ProjectState, ReflowResult } from '@/domain/types';

export interface StallGridRecord {
  stallNo: string;
  category: string;
  rowId: string;
  frameSku: string;
  footprint: {
    x0: number;
    x1: number;
    zFront: number;
    zBack: number;
  };
  legs: Array<{
    id: string;
    x: number;
    z: number;
    nearestGridColumnId: string | null;
    deviation: number;
    withinSnapTolerance: boolean;
  }>;
  connectors: Array<{ seamIndex: number; status: string; with: string }>;
  conflictIds: string[];
}

export function buildStallGridJson(project: ProjectState, result: ReflowResult): object {
  const seamOfStall = new Map<string, Array<{ seamIndex: number; status: string; with: string }>>();
  for (const seam of result.seams) {
    const push = (a: string, b: string): void => {
      const arr = seamOfStall.get(a) ?? [];
      arr.push({ seamIndex: seam.seamIndex, status: seam.status, with: project.stalls[b].stallNo });
      seamOfStall.set(a, arr);
    };
    push(seam.leftStallId, seam.rightStallId);
    push(seam.rightStallId, seam.leftStallId);
  }

  const records: StallGridRecord[] = [];
  for (const rowId of project.rowOrder) {
    for (const sid of project.rows[rowId].stallIds) {
      const stall = project.stalls[sid];
      const derived = result.derivedStalls[sid];
      records.push({
        stallNo: stall.stallNo,
        category: CATEGORY_LABEL[stall.category],
        rowId,
        frameSku: stall.frameSku,
        footprint: {
          x0: round(derived.placement.x0),
          x1: round(derived.placement.x1),
          zFront: round(derived.placement.zFront),
          zBack: round(derived.placement.zBack),
        },
        legs: derived.legs.map((leg) => ({
          id: leg.id,
          x: round(leg.position.x),
          z: round(leg.position.z),
          nearestGridColumnId: leg.nearestGridColumnId,
          deviation: round(leg.deviation),
          withinSnapTolerance: leg.withinSnapTolerance,
        })),
        connectors: seamOfStall.get(sid) ?? [],
        conflictIds: derived.conflictIds,
      });
    }
  }

  return {
    venueId: project.venue.id,
    venueName: project.venue.name,
    exportedAt: new Date().toISOString(),
    aisle: {
      clearWidth: round(result.aisle.after),
      requiredClearWidth: result.aisle.required,
      shiftedRows: result.aisle.shiftedRowIds,
    },
    conflicts: result.conflicts.map((c) => ({
      id: c.id,
      kind: c.kind,
      severity: c.severity,
      message: c.message,
      stallIds: c.stallIds,
    })),
    stalls: records,
  };
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
