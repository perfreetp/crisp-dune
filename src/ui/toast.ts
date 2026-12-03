/** 轻量 Toast（原生 DOM，无依赖） */

let host: HTMLDivElement | null = null;

function ensureHost(): HTMLDivElement {
  if (host && document.body.contains(host)) return host;
  host = document.createElement('div');
  host.className = 'toast-host';
  document.body.appendChild(host);
  return host;
}

export function showToast(message: string, kind: 'ok' | 'err' | 'info' = 'info', timeout = 2200): void {
  const h = ensureHost();
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  const icon = kind === 'ok' ? '✓' : kind === 'err' ? '✕' : '•';
  el.innerHTML = `<span style="font-weight:800">${icon}</span><span></span>`;
  (el.lastElementChild as HTMLElement).textContent = message;
  h.appendChild(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 280);
  }, timeout);
}
