/**
 * 多页签状态同步
 * 主通道 BroadcastChannel（同源页签实时），storage 事件兜底（更老的环境/通道异常）。
 * 一个页签登录/退出，其他页签自动跟随；任一页签会话失效，全部页签统一回到登录态，
 * 不会出现每个页签各弹一个登录框。
 */
export type SyncMessage =
  | { kind: 'login'; user: unknown; at: number }
  | { kind: 'logout'; at: number }
  | { kind: 'session-expired'; message: string; at: number };

const CHANNEL_NAME = 'anesthesia-platform-sync';
const STORAGE_FLAG = 'ap.sync.last';

type Handler = (msg: SyncMessage) => void;

let channel: BroadcastChannel | null = null;
const handlers = new Set<Handler>();

export function initSync(onMessage: Handler): () => void {
  handlers.add(onMessage);

  if ('BroadcastChannel' in window) {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (e: MessageEvent<SyncMessage>) => dispatch(e.data);
  }

  // storage 兜底：BroadcastChannel 不可用时仍可跨页签
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_FLAG && e.newValue) {
      try { dispatch(JSON.parse(e.newValue) as SyncMessage); } catch { /* ignore */ }
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    handlers.delete(onMessage);
    window.removeEventListener('storage', onStorage);
    channel?.close();
    channel = null;
  };
}

function dispatch(msg: SyncMessage) {
  handlers.forEach((h) => h(msg));
}

export function broadcast(msg: SyncMessage) {
  channel?.postMessage(msg);
  // storage 事件只在“其他”页签触发，本页签由调用方自行处理本地逻辑
  localStorage.setItem(STORAGE_FLAG, JSON.stringify(msg));
}
