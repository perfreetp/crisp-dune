// 应用外壳：顶部工具条 + 双画布区 + 右侧控制面板（只挂载一次，切换面时局部更新，避免销毁 Fabric 实例）
import { BaseComponent } from './base';
import { store } from '../store';
import { ToolBar } from './tool-bar';
import { GeometryPanel } from './geometry-panel';
import { PresetPanel } from './preset-panel';
import { LayerPanel } from './layer-panel';
import { CinnabarPanel } from './cinnabar-panel';
import { StatsPanel } from './stats-panel';
import { EditorCanvas } from '../render/editor-canvas';
import type { SideId } from '../types';

class CanvasHost extends HTMLElement {
  editor: EditorCanvas | null = null;
  private ro: ResizeObserver | null = null;
  private unsub: (() => void) | null = null;
  private sideId: SideId;

  constructor(sideId: SideId) {
    super();
    this.sideId = sideId;
  }

  connectedCallback(): void {
    if (this.editor) return; // 防御重复挂载
    this.innerHTML = `
      <div class="canvas-wrap">
        <div class="canvas-stage"></div>
        <div class="side-badge">${this.sideId === 'obv' ? '正面 · obverse' : '背面 · reverse'}</div>
        <div class="empty-hint">
          <p>${this.sideId === 'obv' ? '正面' : '背面'}展开图未导入</p>
          <p class="sub">点击顶部「导入展开图」（自动导入到当前选中的面）</p>
        </div>
      </div>`;
    const stage = this.querySelector('.canvas-stage') as HTMLElement;
    this.editor = new EditorCanvas(this.sideId);
    stage.appendChild(this.editor.el);

    this.ro = new ResizeObserver(() => {
      if (this.editor && !this.editor.isDisposed()) this.editor.fitToContainer();
    });
    this.ro.observe(stage);
    requestAnimationFrame(() => this.editor?.fitToContainer());

    this.unsub = store.subscribe(() => this.syncEmpty());
    this.syncEmpty();
  }

  private syncEmpty(): void {
    if (!this.editor || this.editor.isDisposed()) return;
    const has = !!store.sides[this.sideId].image;
    this.querySelector('.empty-hint')?.classList.toggle('show', !has);
    this.querySelector<HTMLElement>('.canvas-stage')!.style.visibility = has ? 'visible' : 'hidden';
    requestAnimationFrame(() => {
      if (this.editor && !this.editor.isDisposed()) this.editor.fitToContainer();
    });
  }

  disconnectedCallback(): void {
    this.ro?.disconnect();
    this.ro = null;
    this.unsub?.();
    this.unsub = null;
    this.editor?.dispose();
    this.editor = null;
  }
}

export class AppShell extends BaseComponent {
  private hostsRoot!: HTMLElement;
  private flipBtn!: HTMLButtonElement;

  connectedCallback(): void {
    super.connectedCallback();
    this.syncView();
    window.addEventListener('keydown', this.onKey);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this.onKey);
  }

  /** 外壳不整体重渲染，面切换走 syncView 局部更新 */
  protected override onStoreChange(): void {
    this.syncView();
  }

  protected render(): void {
    this.html(
      `
      <div class="app">
        <tool-bar></tool-bar>
        <div class="main">
          <section class="stage-area">
            <div class="hosts show-obv">
              <div class="host-slot obv-slot"><canvas-host-obv></canvas-host-obv></div>
              <div class="host-slot rev-slot"><canvas-host-rev></canvas-host-rev></div>
            </div>
            <div class="stage-footer">
              <button data-action="flip">切换到背面</button>
              <span class="hint">滚轮缩放 · 笔刷/橡皮擦在当前层绘制 · 朱砂斑双击删除 · Ctrl+Z / Ctrl+Y 撤销重做 · B/E/S/C 快捷切换工具</span>
            </div>
          </section>
          <aside class="panel">
            <geometry-panel></geometry-panel>
            <preset-panel></preset-panel>
            <layer-panel-green></layer-panel-green>
            <layer-panel-earth></layer-panel-earth>
            <cinnabar-panel></cinnabar-panel>
            <stats-panel></stats-panel>
          </aside>
        </div>
      </div>`,
      `
      .app { display:flex; flex-direction:column; height:100vh; }
      .main { flex:1; display:flex; min-height:0; }
      .stage-area { flex:1; display:flex; flex-direction:column; min-width:0; }
      .hosts { flex:1; position:relative; min-height:0; background:#0f1115; }
      .host-slot { position:absolute; inset:0; }
      .host-slot canvas-host-obv, .host-slot canvas-host-rev { display:block; height:100%; }
      .rev-slot { display:none; }
      .hosts.show-rev .obv-slot { display:none; }
      .hosts.show-rev .rev-slot { display:block; }
      .panel { width:340px; min-width:340px; background:var(--panel); border-left:1px solid var(--border); overflow-y:auto; }
      .stage-footer {
        display:flex; align-items:center; gap:12px; padding:6px 14px;
        border-top:1px solid var(--border); background:var(--panel);
      }
      .stage-footer .hint { color:var(--fg-dim); font-size:11px; }
      .canvas-wrap { position:relative; width:100%; height:100%; }
      .canvas-stage { position:absolute; inset:0; }
      .canvas-stage .editor-canvas { width:100%; height:100%; display:block; }
      .side-badge {
        position:absolute; top:10px; left:12px; z-index:2;
        background:rgba(20,22,27,.8); border:1px solid var(--border);
        padding:3px 10px; border-radius:999px; font-size:11px; color:var(--fg-dim);
        pointer-events:none;
      }
      .empty-hint {
        position:absolute; inset:0; display:none; place-items:center; text-align:center;
        color:var(--fg-dim); z-index:1;
      }
      .empty-hint.show { display:grid; }
      .empty-hint p { margin:4px 0; font-size:14px; }
      .empty-hint .sub { font-size:11px; opacity:.7; }
      `,
    );
    this.hostsRoot = this.root.querySelector('.hosts') as HTMLElement;
    this.flipBtn = this.root.querySelector('[data-action="flip"]') as HTMLButtonElement;
    this.flipBtn.addEventListener('click', () =>
      store.setSide(store.activeSide === 'obv' ? 'rev' : 'obv'),
    );
  }

  /** 仅更新面切换相关的 class/文案，不重建画布 */
  private syncView(): void {
    const isObv = store.activeSide === 'obv';
    this.hostsRoot.classList.toggle('show-obv', isObv);
    this.hostsRoot.classList.toggle('show-rev', !isObv);
    this.flipBtn.textContent = `切换到${isObv ? '背面' : '正面'}`;
  }

  private onKey = (ev: KeyboardEvent): void => {
    const target = ev.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
    if (ev.ctrlKey || ev.metaKey) {
      if (ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        void store.undo();
      } else if (ev.key.toLowerCase() === 'y') {
        ev.preventDefault();
        void store.redo();
      }
      return;
    }
    const map: Record<string, () => void> = {
      b: () => store.setTool('brush'),
      e: () => store.setTool('eraser'),
      s: () => store.setTool('select'),
      c: () => store.setTool('addSpot'),
      '1': () => store.setSide('obv'),
      '2': () => store.setSide('rev'),
    };
    map[ev.key.toLowerCase()]?.();
  };
}

export function registerComponents(): void {
  customElements.define('tool-bar', ToolBar);
  customElements.define('geometry-panel', GeometryPanel);
  customElements.define('preset-panel', PresetPanel);
  customElements.define(
    'layer-panel-green',
    class extends LayerPanel {
      constructor() {
        super('green');
      }
    },
  );
  customElements.define(
    'layer-panel-earth',
    class extends LayerPanel {
      constructor() {
        super('earth');
      }
    },
  );
  customElements.define('cinnabar-panel', CinnabarPanel);
  customElements.define('stats-panel', StatsPanel);
  customElements.define('app-shell', AppShell);

  class CanvasHostObv extends CanvasHost {
    constructor() {
      super('obv');
    }
  }
  class CanvasHostRev extends CanvasHost {
    constructor() {
      super('rev');
    }
  }
  customElements.define('canvas-host-obv', CanvasHostObv);
  customElements.define('canvas-host-rev', CanvasHostRev);
}
