// localStorage 持久化。只存 project + meta,派生数据加载后由 reflow memo 重算。
import type { ProjectState } from '@/domain/types';

const STORAGE_KEY = 'market-stall:v1';
const SCHEMA_VERSION = 1;

export interface PersistedEnvelope {
  schemaVersion: number;
  savedAt: number;
  project: ProjectState;
}

export function saveProject(project: ProjectState, key: string = STORAGE_KEY): void {
  const envelope: PersistedEnvelope = {
    schemaVersion: SCHEMA_VERSION,
    savedAt: Date.now(),
    project,
  };
  localStorage.setItem(key, JSON.stringify(envelope));
}

export function loadProject(key: string = STORAGE_KEY): ProjectState | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    const envelope = JSON.parse(raw) as PersistedEnvelope;
    return migrate(envelope).project;
  } catch (err) {
    // 存档损坏时不白屏,落回样例项目。
    console.warn(`无法读取本地存档 ${key},已回退到样例数据:`, err);
    return null;
  }
}

export function clearProject(key: string = STORAGE_KEY): void {
  localStorage.removeItem(key);
}

/** 存档迁移钩子:后续 schema 演进时按版本号逐级升级。 */
function migrate(envelope: PersistedEnvelope): PersistedEnvelope {
  let current = envelope;
  while (current.schemaVersion < SCHEMA_VERSION) {
    // 目前只有 v1,未来在此按 current.schemaVersion 分支升级。
    current = { ...current, schemaVersion: current.schemaVersion + 1 };
  }
  return current;
}

export { STORAGE_KEY, SCHEMA_VERSION };
