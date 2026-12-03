// 当前演示身份（技术员 / 农户 / 主管），随请求头 X-Operator-Id 发给后端
import { useSyncExternalStore } from 'react';

const KEY = 'orchard-operator-id';
const DEFAULT_ID = 'u-tech-01';
const listeners = new Set<() => void>();

export function getOperatorId(): string {
  try {
    return localStorage.getItem(KEY) || DEFAULT_ID;
  } catch {
    return DEFAULT_ID;
  }
}

export function setOperatorId(id: string) {
  try { localStorage.setItem(KEY, id); } catch { /* 隐私模式等 */ }
  listeners.forEach((l) => l());
}

export function subscribeIdentity(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useOperatorId(): string {
  return useSyncExternalStore(subscribeIdentity, getOperatorId, getOperatorId);
}
