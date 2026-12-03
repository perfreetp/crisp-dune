// 只读选择器:把 store 与 reflow 结果整理成组件好消费的形状。
import { appStore, reflowResult } from './store';
import { CATEGORY_LABEL } from '@/domain/constants';
import type { Conflict, StallState } from '@/domain/types';

export function useRows() {
  return () =>
    appStore.project.rowOrder.map((id: string) => ({
      row: appStore.project.rows[id],
      stalls: appStore.project.rows[id].stallIds.map((sid: string) => appStore.project.stalls[sid]),
    }));
}

export function useSelectedStall(): () => StallState | null {
  return () => {
    const sel = appStore.selection;
    if (sel.kind !== 'stall' || !sel.id) return null;
    return appStore.project.stalls[sel.id] ?? null;
  };
}

export function useConflicts(): () => Conflict[] {
  return () => reflowResult().conflicts;
}

export function categoryLabel(c: StallState['category']): string {
  return CATEGORY_LABEL[c];
}

export function useAisleStatus() {
  return () => {
    const r = reflowResult();
    return {
      before: r.aisle.before,
      after: r.aisle.after,
      required: r.aisle.required,
      ok: r.aisle.after >= r.aisle.required - 1e-9,
    };
  };
}
