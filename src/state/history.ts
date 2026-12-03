// 快照式撤销/重做。重排联动面大,命令式逆操作成本高;本地规模克隆足够便宜。
import { cloneProject } from './clone';
import type { ProjectState } from '@/domain/types';

export interface HistoryState {
  past: ProjectState[];
  future: ProjectState[];
}

export function createHistory(): HistoryState {
  return { past: [], future: [] };
}

/** 进入一次可撤销编辑:把当前 project 压栈并清空 future。 */
export function pushSnapshot(history: HistoryState, current: ProjectState): HistoryState {
  return { past: [...history.past, cloneProject(current)], future: [] };
}

export function canUndo(history: HistoryState): boolean {
  return history.past.length > 0;
}

export function canRedo(history: HistoryState): boolean {
  return history.future.length > 0;
}

/**
 * 撤销:弹出上一个快照作为新当前值,把当前值压入 future。
 * 返回 null 表示无历史可撤销。
 */
export function undo(history: HistoryState, current: ProjectState): {
  history: HistoryState;
  project: ProjectState;
} | null {
  if (history.past.length === 0) return null;
  const previous = history.past[history.past.length - 1];
  return {
    history: {
      past: history.past.slice(0, -1),
      future: [cloneProject(current), ...history.future],
    },
    project: previous,
  };
}

export function redo(history: HistoryState, current: ProjectState): {
  history: HistoryState;
  project: ProjectState;
} | null {
  if (history.future.length === 0) return null;
  const [next, ...rest] = history.future;
  return {
    history: {
      past: [...history.past, cloneProject(current)],
      future: rest,
    },
    project: next,
  };
}

/**
 * 连续编辑合并:同一 label 在时间窗内的多次提交只保留一个快照。
 * 用于尺寸滑块拖拽(松手才落一个快照)。
 */
export class Coalescer {
  private lastLabel: string | null = null;
  private lastTime = 0;

  constructor(private readonly windowMs = 300) {}

  /** 返回本次是否应并入上一个快照(不新增历史条目)。 */
  shouldCoalesce(label: string, now: number): boolean {
    const same = this.lastLabel === label && now - this.lastTime < this.windowMs;
    this.lastLabel = label;
    this.lastTime = now;
    return same;
  }

  reset(): void {
    this.lastLabel = null;
    this.lastTime = 0;
  }
}
