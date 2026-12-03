/** 版面画布组件：承载 Paper.js PlateView，转发交互事件 */
import { BaseComponent, sharedCss } from './base.ts';
import { PlateView } from '../lib/plate-view.ts';
import { store } from '../state/store.ts';
import { fontService } from '../lib/font-service.ts';
import type { ViewKind } from '../types.ts';

const CSS = `
${sharedCss}
:host { display: flex; flex-direction: column; height: 100%; background: #e9ecf0; }
.canvas-wrap { flex: 1; position: relative; overflow: hidden; }
canvas { width: 100%; height: 100%; display: block; cursor: grab; }
canvas:active { cursor: grabbing; }
.toolbar {
  display: flex; gap: 8px; align-items: center; padding: 8px 12px;
  background: var(--panel); border-bottom: 1px solid var(--line); flex-wrap: wrap;
}
.toolbar .spacer { flex: 1; }
.hint { font-size: 12px; color: #6b7280; }
.zoom-btns button { padding: 4px 10px; }
`;

export class PlateCanvas extends BaseComponent {
  private view: PlateView | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private hintEl: HTMLElement | null = null;

  connectedCallback(): void {
    this.adoptCss(CSS);
    this.shadow.innerHTML = `
      <div class="toolbar">
        <span class="tag">A4 竖版</span>
        <span class="hint">拖动图片，尺寸线与注记自动跟随；双击槽位可导入/替换图片</span>
        <span class="spacer"></span>
        <div class="row zoom-btns">
          <button data-act="zoomout" title="缩小">−</button>
          <button data-act="fit" title="适合窗口">适合页面</button>
          <button data-act="zoomin" title="放大">＋</button>
        </div>
      </div>
      <div class="canvas-wrap">
        <canvas></canvas>
      </div>
    `;
    this.canvasEl = this.shadow.querySelector('canvas');
    this.hintEl = this.shadow.querySelector('.hint');
    this.initView();
    this.shadow.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!this.view) return;
        const act = btn.dataset.act;
        const v = this.view.paper.view;
        if (act === 'zoomin') v.zoom *= 1.2;
        if (act === 'zoomout') v.zoom /= 1.2;
        if (act === 'fit') this.view.fitView();
      });
    });

    const ro = new ResizeObserver(() => this.view?.fitView());
    ro.observe(this.shadow.querySelector('.canvas-wrap')!);
    window.addEventListener('resize', this.onResize);
  }

  private initView(): void {
    if (!this.canvasEl) return;
    this.view = new PlateView(this.canvasEl, {
      onDragEnd: (kind, x, y) => {
        const rec = store.active;
        if (rec) store.setSlotOffset(rec.id, kind, x, y);
        this.dispatchEvent(new CustomEvent('plate-drag', { detail: { kind, x, y } }));
      },
      onSlotDoubleClick: (kind) => {
        this.dispatchEvent(new CustomEvent('slot-dblclick', { detail: { kind }, bubbles: true, composed: true }));
      },
      onSelect: (kind) => {
        this.dispatchEvent(new CustomEvent('slot-select', { detail: { kind }, bubbles: true, composed: true }));
      },
    });
    this.dispatchEvent(new CustomEvent('view-ready', { detail: { view: this.view } }));
    // 字体异步加载完成后用真实度量重绘一次（注记避让/折行更准）
    void fontService.load().then(() => {
      if (store.active) void this.refresh();
    });
  }

  get plateView(): PlateView | null { return this.view; }

  async refresh(): Promise<void> {
    const rec = store.active;
    if (!this.view) return;
    if (!rec) {
      this.view.paper.project.clear();
      if (this.hintEl) this.hintEl.textContent = '请先在左侧新建一枚钱的记录';
      return;
    }
    if (this.hintEl) this.hintEl.textContent = `当前记录：${rec.catalogNo || '未编号'} · 拖动图片，尺寸线与注记自动跟随`;
    await this.view.render(rec);
    this.view.fitView();
    this.dispatchEvent(new CustomEvent('plate-rendered', { detail: { record: rec } }));
  }

  private onResize = (): void => this.view?.fitView();

  disconnectedCallback(): void {
    window.removeEventListener('resize', this.onResize);
    this.view?.destroy();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'plate-canvas': PlateCanvas;
  }
  interface ViewKindEventMap { 'plate-canvas': CustomEvent<{ kind: ViewKind }> }
}
