// 全局网络/接口可用性状态：统一请求封装重试耗尽后置为 down，Layout 展示离线提示
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
let apiDown = false;
let browserOffline = typeof navigator !== 'undefined' && !navigator.onLine;

function emit() { listeners.forEach((l) => l()); }

export function isApiDown() { return apiDown; }
export function isBrowserOffline() { return browserOffline; }

export function setApiDown(down: boolean): boolean {
  const changed = apiDown !== down;
  apiDown = down;
  if (changed) emit();
  return changed;
}

export function subscribeNetwork(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { browserOffline = false; setApiDown(false); });
  window.addEventListener('offline', () => { browserOffline = true; emit(); });
}

export function useNetworkDown(): boolean {
  return useSyncExternalStore(
    subscribeNetwork,
    () => apiDown || browserOffline,
    () => false,
  );
}
