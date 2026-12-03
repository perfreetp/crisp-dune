// 在线/离线状态 + 慢网判定，全局单例订阅
const listeners = new Set();
let state = {
  online: navigator.onLine,
  effectiveType: navigator.connection?.effectiveType || 'unknown',
  saveData: !!navigator.connection?.saveData,
};

function emit() {
  for (const fn of listeners) fn(state);
}

window.addEventListener('online', () => {
  state = { ...state, online: true };
  emit();
});
window.addEventListener('offline', () => {
  state = { ...state, online: false };
  emit();
});
if (navigator.connection) {
  navigator.connection.addEventListener('change', () => {
    state = {
      ...state,
      effectiveType: navigator.connection.effectiveType,
      saveData: !!navigator.connection.saveData,
    };
    emit();
  });
}

export function getNetwork() {
  return state;
}

export function isOnline() {
  return state.online;
}

export function subscribeNetwork(fn) {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}

// 以一次轻量请求探测真实可达性（online 事件在部分场景下不可靠）
export async function probeReachable() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch('/healthz', { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * 真实可达性看门狗：
 * navigator.onLine 在浏览器开发者工具/CDP 模拟断网时不会触发 online/offline 事件，
 * 这里周期性主动探测，状态翻转时广播，保证离线队列能被可靠唤醒补发。
 */
let watchdogStarted = false;
export function startNetworkWatchdog() {
  if (watchdogStarted) return;
  watchdogStarted = true;
  const tick = async () => {
    const reachable = await probeReachable();
    if (reachable !== state.online) {
      state = { ...state, online: reachable };
      emit();
    }
  };
  tick();
  setInterval(tick, 5000);
}
