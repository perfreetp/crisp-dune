// Web Component 基类：挂载 store 订阅与 shadow 内样式
import { store } from '../store';

export abstract class BaseComponent extends HTMLElement {
  protected root: ShadowRoot;
  private unsub: (() => void) | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this.render();
    this.unsub = store.subscribe(() => this.onStoreChange());
    this.afterMount();
  }

  disconnectedCallback(): void {
    this.unsub?.();
    this.unsub = null;
    this.onUnmount();
  }

  /** store 变更时刷新（默认整体 render，可重写为局部更新） */
  protected onStoreChange(): void {
    this.render();
  }

  protected afterMount(): void {}

  protected onUnmount(): void {}

  protected abstract render(): void;

  protected html(markup: string, css = ''): void {
    this.root.innerHTML = `<style>${css}</style>${markup}`;
  }

  /** 按 data-action 绑定事件 */
  protected bindActions(handlers: Record<string, (el: HTMLElement, ev: Event) => void>): void {
    this.root.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
      const action = el.dataset.action!;
      const handler = handlers[action];
      if (!handler) return;
      const evt = el.tagName === 'SELECT' || el.tagName === 'INPUT' ? 'input' : 'click';
      el.addEventListener(evt, (e) => handler(el, e));
    });
  }
}

export const PANEL_CSS = `
:host { display: block; }
.switch-row { display: flex; align-items: center; gap: 8px; }
.swatch { width: 14px; height: 14px; border-radius: 4px; display: inline-block; border: 1px solid rgba(255,255,255,.2); }
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.inline-num { display:flex; align-items:center; gap:6px; }
.inline-num input { width: 100%; }
`;
