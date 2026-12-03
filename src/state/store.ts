// 全局 Solid store。project 是唯一可写数据源;reflow 由 memo 派生,引擎输出不回写。
import { createMemo } from 'solid-js';
import { createStore } from 'solid-js/store';
import { reflowProject } from '@/domain/reflow';
import { buildProject } from '@/domain/factory';
import { sampleCatalog } from '@/data/sampleCatalog';
import { sampleVenue } from '@/data/sampleVenue';
import { sampleRoster } from '@/data/sampleRoster';
import { createHistory, type HistoryState } from './history';
import { loadProject } from './persistence';
import type { ProjectState, ReflowResult } from '@/domain/types';

export type SelectionKind = 'stall' | 'row' | 'none';

export interface Selection {
  kind: SelectionKind;
  id: string | null;
}

export interface UiState {
  sidebarTab: 'stall' | 'row' | 'conflict';
  showConflictOnly: boolean;
}

export interface AppState {
  project: ProjectState;
  selection: Selection;
  history: HistoryState;
  ui: UiState;
  meta: { schemaVersion: number; lastSavedAt: number | null };
}

function initialProject(): ProjectState {
  const stored = loadProject();
  if (stored) return stored;
  return buildProject(
    sampleVenue,
    structuredClone(sampleCatalog),
    structuredClone(sampleRoster),
  );
}

const [appStore, setStore] = createStore<AppState>({
  project: initialProject(),
  selection: { kind: 'none', id: null },
  history: createHistory(),
  ui: { sidebarTab: 'stall', showConflictOnly: false },
  meta: { schemaVersion: 1, lastSavedAt: null },
});

/** 重排结果 memo:project 一变就重算,3D/UI 只读消费。 */
const reflowResult = createMemo<ReflowResult>(() => reflowProject(appStore.project));

export { appStore, setStore, reflowResult };
