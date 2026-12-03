// 用户操作:每个变更 action 走 withHistory,只改 project,reflow memo 自动重算。
import { applyRowTemplate } from '@/domain/factory';
import { solveDepthConflicts } from '@/domain/conflict';
import { getModule } from '@/domain/catalog';
import {
  Coalescer,
  pushSnapshot,
  redo as historyRedo,
  undo as historyUndo,
  canRedo,
  canUndo,
} from './history';
import { clearProject, saveProject } from './persistence';
import { cloneProject } from './clone';
import { appStore, reflowResult, setStore } from './store';
import type { UiState } from './store';
import type { ProjectState, SolveResult, StallDims } from '@/domain/types';

const coalescer = new Coalescer(300);

function commit(next: ProjectState, label: string, coalesce = false): void {
  const now = Date.now();
  const merge = coalesce && coalescer.shouldCoalesce(label, now);
  const history = merge ? appStore.history : pushSnapshot(appStore.history, appStore.project);
  setStore({ project: next, history });
}

export const actions = {
  selectStall(id: string | null): void {
    setStore('selection', id ? { kind: 'stall', id } : { kind: 'none', id: null });
  },

  selectRow(id: string | null): void {
    setStore('selection', id ? { kind: 'row', id } : { kind: 'none', id: null });
  },

  setSidebarTab(tab: UiState['sidebarTab']): void {
    setStore('ui', 'sidebarTab', tab);
  },

  setShowConflictOnly(value: boolean): void {
    setStore('ui', 'showConflictOnly', value);
  },

  /** 场景 6:改尺寸。连续拖拽传 coalesce=true,合并为一个历史快照。 */
  updateStallDims(stallId: string, patch: Partial<StallDims>, coalesce = false): void {
    const next = cloneProject(appStore.project);
    next.stalls[stallId].dims = { ...next.stalls[stallId].dims, ...patch };
    commit(next, `dims:${stallId}`, coalesce);
  },

  /** 尺寸连续输入结束(失焦/回车):断开 coalesce 窗,下一次输入另起快照。 */
  endStallDimsEdit(): void {
    coalescer.reset();
  },

  /** 场景 3/10:更换框架(单↔双),宽度按新框架 bay 数重置,高度取框架默认。 */
  setFrame(stallId: string, frameSku: string): void {
    const next = cloneProject(appStore.project);
    const stall = next.stalls[stallId];
    const frame = getModule(next.catalog, frameSku);
    stall.frameSku = frameSku;
    stall.dims = {
      ...stall.dims,
      width: frame.bays * next.catalog.bayWidth,
      height: frame.height,
    };
    commit(next, `frame:${stallId}`);
  },

  setBackboard(stallId: string, backboardSku: string | undefined): void {
    const next = cloneProject(appStore.project);
    if (backboardSku === undefined) delete next.stalls[stallId].backboardSku;
    else next.stalls[stallId].backboardSku = backboardSku;
    commit(next, `backboard:${stallId}`);
  },

  /** 场景 5:一整排替换为带背板(或任意)框架模板。 */
  applyRowTemplate(
    rowId: string,
    tpl: { frameSku: string; backboardSku?: string },
    label = `row-template:${rowId}`,
  ): void {
    commit(applyRowTemplate(appStore.project, rowId, tpl), label);
  },

  /** 场景 10:收隔壁进深再顺排,吃进求解结果并返回(供 UI 展示 adjustments)。 */
  resolveByDepthShrink(editedStallId: string): SolveResult {
    const result = solveDepthConflicts(appStore.project, editedStallId);
    commit(result.next, `solve-depth:${editedStallId}`);
    return result;
  },

  undo(): void {
    const r = historyUndo(appStore.history, appStore.project);
    if (!r) return;
    coalescer.reset();
    setStore({ project: r.project, history: r.history });
  },

  redo(): void {
    const r = historyRedo(appStore.history, appStore.project);
    if (!r) return;
    coalescer.reset();
    setStore({ project: r.project, history: r.history });
  },

  canUndo(): boolean {
    return canUndo(appStore.history);
  },

  canRedo(): boolean {
    return canRedo(appStore.history);
  },

  persist(): void {
    saveProject(appStore.project);
    setStore('meta', 'lastSavedAt', Date.now());
  },

  resetToSample(): void {
    clearProject();
    location.reload();
  },
};

// 便捷只读访问,组件里直接 import。
export { reflowResult };
