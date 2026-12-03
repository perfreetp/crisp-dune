// 极简 Toast：命令式调用 + <ToastHost/> 挂载
import { useEffect, useReducer } from 'react';

export type ToastType = 'success' | 'error' | 'info';
export interface ToastItem { id: number; type: ToastType; text: string }

let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();

function emit() { listeners.forEach((l) => l()); }

function push(type: ToastType, text: string, ttl = 3800) {
  const id = ++seq;
  items = [...items, { id, type, text }];
  emit();
  setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    emit();
  }, ttl);
}

export const toast = {
  success: (text: string) => push('success', text),
  error: (text: string) => push('error', text, 5200),
  info: (text: string) => push('info', text),
};

export function ToastHost() {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    listeners.add(force);
    return () => { listeners.delete(force); };
  }, []);
  return (
    <div className="toast-host" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`} role="status">
          <span className="toast-icon">{t.type === 'success' ? '✓' : t.type === 'error' ? '!' : 'i'}</span>
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
