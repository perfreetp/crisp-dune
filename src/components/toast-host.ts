import { studio } from '../core/studio';
import type { Toast } from '../core/types';

class PsToastHost extends HTMLElement {
  private unsub: (() => void) | null = null;
  connectedCallback() {
    this.className = 'ps-toast-host';
    this.unsub = studio.subscribe(() => this.render());
    this.render();
  }
  disconnectedCallback() { this.unsub?.(); }
  private render() {
    this.innerHTML = studio.toasts.map((t: Toast) =>
      `<div class="ps-toast ps-toast-${t.kind}" role="status">
        <span class="ps-toast-dot"></span><span>${escapeHtml(t.text)}</span>
      </div>`).join('');
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

customElements.define('ps-toast-host', PsToastHost);
export { PsToastHost };
