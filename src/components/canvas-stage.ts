import { studio } from '../core/studio';
import { CanvasRenderStack } from '../core/renderer';
import { COLS, ROWS } from '../core/types';
import { SPRITE_MAP } from '../core/sprites';
import { getDragPayload, clearDragPayload } from '../core/dnd';

class PsCanvasStage extends HTMLElement {
  private host!: HTMLDivElement;
  private echartsMain!: HTMLDivElement;
  private fxHost!: HTMLDivElement;
  private area!: HTMLDivElement;
  private selectBox!: HTMLDivElement;
  private ghost!: HTMLDivElement;
  private guide!: HTMLDivElement;
  private coordTag!: HTMLSpanElement;
  private renderer: CanvasRenderStack | null = null;
  private unsub: (() => void) | null = null;
  private ro: ResizeObserver | null = null;
  private drag: {
    decoId?: string; layerId: string;
    grabDx: number; grabDy: number; moved: boolean;
  } | null = null;

  connectedCallback() {
    this.className = 'ps-center ps-canvas-stage';
    this.innerHTML = `
      <div class="ps-stage-area" data-role="stage-area">
        <div class="ps-canvas-host" data-role="host">
          <div class="ps-echarts-main" data-role="echarts-main"></div>
          <div class="ps-fx-host" data-role="fx-host"></div>
          <div class="ps-guide-layer" data-role="guide" aria-hidden="true"></div>
          <div class="ps-select-box" data-role="select-box" hidden><span class="ps-select-label" data-role="select-label"></span></div>
          <div class="ps-drop-ghost" data-role="ghost" hidden></div>
          <div class="ps-stage-tag" data-role="coord">480×270 格 · 1 格 = 1 美术像素</div>
        </div>
      </div>`;
    this.area = this.querySelector('[data-role="stage-area"]')!;
    this.host = this.querySelector('[data-role="host"]')!;
    this.echartsMain = this.querySelector('[data-role="echarts-main"]')!;
    this.fxHost = this.querySelector('[data-role="fx-host"]')!;
    this.selectBox = this.querySelector('[data-role="select-box"]')!;
    this.ghost = this.querySelector('[data-role="ghost"]')!;
    this.guide = this.querySelector('[data-role="guide"]')!;
    this.coordTag = this.querySelector('[data-role="coord"]')!;

    // 先按 16:9 确定宿主像素尺寸，再初始化 ECharts（避免 0 尺寸初始化）
    this.fitHost();
    this.guide.innerHTML = this.buildGuide();
    this.renderer = new CanvasRenderStack(
      this.echartsMain,
      this.fxHost,
      studio.particleSys,
      () => studio.particleLayers(),
      (fps, batches, particles) => studio.handleStats(fps, batches, particles),
    );
    studio.attachRenderer(this.renderer);

    this.ro = new ResizeObserver(() => this.fitHost());
    this.ro.observe(this.area);

    this.host.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.host.addEventListener('dragover', this.onDragOver);
    this.host.addEventListener('dragleave', this.onDragLeave);
    this.host.addEventListener('drop', this.onDrop);

    this.unsub = studio.subscribe(() => this.syncOverlays());
    this.syncOverlays();
  }

  disconnectedCallback() {
    this.unsub?.();
    this.ro?.disconnect();
    this.host.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.host.removeEventListener('dragover', this.onDragOver);
    this.host.removeEventListener('dragleave', this.onDragLeave);
    this.host.removeEventListener('drop', this.onDrop);
    this.renderer?.dispose();
  }

  /** 让 16:9 宿主在可用内容区（扣除 padding）内最大化，保证像素格等方 */
  private fitHost() {
    const cs = getComputedStyle(this.area);
    const aw = this.area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const ah = this.area.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (!aw || !ah) return;
    const cw = Math.floor(Math.min(aw, (ah * COLS) / ROWS));
    const ch = Math.floor((cw * ROWS) / COLS);
    this.host.style.width = `${cw}px`;
    this.host.style.height = `${ch}px`;
  }

  private pctX(x: number) { return `${(x / COLS) * 100}%`; }
  private pctY(y: number) { return `${(y / ROWS) * 100}%`; }

  private buildGuide(): string {
    const mx = (20 / COLS) * 100;
    const my = (20 / ROWS) * 100;
    return `
      <div class="guide-safe" style="left:${mx}%;top:${my}%;right:${mx}%;bottom:${my}%"></div>
      <div class="guide-line guide-h" style="top:${(158 / ROWS) * 100}%"></div>
      <div class="guide-line guide-v" style="left:${(160 / COLS) * 100}%"></div>
      <div class="guide-line guide-v" style="left:${(320 / COLS) * 100}%"></div>
      <div class="guide-line guide-h faint" style="top:${(90 / ROWS) * 100}%"></div>
      <div class="guide-line guide-h faint" style="top:${(180 / ROWS) * 100}%"></div>
      <div class="guide-char-box" style="left:${(222 / COLS) * 100}%;top:${(204 / ROWS) * 100}%;width:${(36 / COLS) * 100}%;height:${(36 / ROWS) * 100}%">
        <span>灰模·阿偶站位 (240,238)</span>
      </div>
      <div class="guide-label" style="left:${(6 / COLS) * 100}%;top:${(150 / ROWS) * 100}%">地平线 y=158</div>
      <div class="guide-label" style="left:${(6 / COLS) * 100}%;top:${(20 / ROWS) * 100}%">远景层 天/山</div>
      <div class="guide-label" style="left:${(6 / COLS) * 100}%;top:${(196 / ROWS) * 100}%">近景层 花草/路径</div>`;
  }

  private syncOverlays() {
    this.guide.hidden = !studio.state.showGuide;
    const b = studio.getSelectionBounds();
    if (!b) { this.selectBox.hidden = true; return; }
    this.selectBox.hidden = false;
    this.selectBox.style.left = this.pctX(b.x);
    this.selectBox.style.top = this.pctY(b.y);
    this.selectBox.style.width = this.pctX(b.w);
    this.selectBox.style.height = this.pctY(b.h);
    const label = this.selectBox.querySelector('[data-role="select-label"]') as HTMLElement;
    if (label) label.textContent = `${b.label} (${Math.round(b.x)},${Math.round(b.y)})`;
  }

  // ---------------- 指针：点选 + 拖动装饰 ----------------
  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.renderer) return;
    const hit = this.renderer.pick(e.clientX, e.clientY, studio.state);
    if (!hit) { studio.selectLayer(null); return; }
    studio.selectLayer(hit.layerId, hit.decoId ?? null);
    const [cx, cy] = this.renderer.clientToCell(e.clientX, e.clientY);
    let grabDx = 0, grabDy = 0;
    if (hit.decoId) {
      const d = studio.state.decorations[hit.decoId];
      if (d) { grabDx = cx - d.x; grabDy = cy - d.y; }
    }
    this.drag = { layerId: hit.layerId, decoId: hit.decoId, grabDx, grabDy, moved: false };
    try { this.host.setPointerCapture(e.pointerId); } catch { /* noop */ }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.renderer) {
      const [cx, cy] = this.renderer.clientToCell(e.clientX, e.clientY);
      this.coordTag.textContent = `设计坐标 (${Math.round(cx)}, ${Math.round(cy)}) · 480×270`;
    }
    if (!this.drag || !this.renderer) return;
    if (!this.drag.moved) {
      // 阈值由位移判定（pointermove 自带坐标差近似）
      this.drag.moved = true;
    }
    if (this.drag.decoId) {
      const [cx, cy] = this.renderer.clientToCell(e.clientX, e.clientY);
      studio.moveDecorationTo(this.drag.decoId, cx - this.drag.grabDx, cy - this.drag.grabDy);
      this.syncOverlays();
    }
  };

  private onPointerUp = () => {
    if (this.drag?.moved) studio.emit();
    this.drag = null;
  };

  // ---------------- HTML5 拖入 ----------------
  private payloadSize(payload: ReturnType<typeof getDragPayload>): { w: number; h: number } {
    if (!payload) return { w: 16, h: 16 };
    if (payload.kind === 'color') return { w: 8, h: 8 };
    const sp = SPRITE_MAP[payload.id];
    return sp ? { w: Math.max(...sp.map.map((r) => r.length)), h: sp.map.length } : { w: 16, h: 16 };
  }

  private cellFromEvent(e: DragEvent): [number, number] {
    return this.renderer ? this.renderer.clientToCell(e.clientX, e.clientY) : [0, 0];
  }

  private onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer) return;
    const types = [...e.dataTransfer.types];
    if (!types.includes('application/x-ps-scene') && !types.includes('text/plain')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!this.renderer) return;
    const payload = getDragPayload();
    const { w, h } = this.payloadSize(payload);
    const [cx, cy] = this.cellFromEvent(e);
    const gx = Math.round(cx - w / 2);
    const gy = Math.round(cy - h / 2);
    this.ghost.hidden = false;
    this.ghost.style.left = this.pctX(gx);
    this.ghost.style.top = this.pctY(gy);
    this.ghost.style.width = this.pctX(w);
    this.ghost.style.height = this.pctY(h);
    this.ghost.dataset.kind = payload?.kind ?? 'block';
  };

  private onDragLeave = (e: DragEvent) => {
    if (e.target === this.host || !this.host.contains(e.relatedTarget as Node)) this.ghost.hidden = true;
  };

  private onDrop = (e: DragEvent) => {
    e.preventDefault();
    this.ghost.hidden = true;
    if (!this.renderer) return;
    let payload = getDragPayload();
    if (!payload) {
      const raw = e.dataTransfer?.getData('application/x-ps-scene');
      if (raw) { try { payload = JSON.parse(raw); } catch { /* ignore */ } }
    }
    if (!payload) {
      const text = e.dataTransfer?.getData('text/plain') ?? '';
      if (text.startsWith('block:')) payload = { kind: 'block', id: text.slice(6) };
      else if (text.startsWith('color:')) payload = { kind: 'color', hex: text.slice(6) };
    }
    if (!payload) return;
    const { w, h } = this.payloadSize(payload);
    const [cx, cy] = this.cellFromEvent(e);
    const gx = Math.round(cx - w / 2);
    const gy = Math.round(cy - h / 2);
    if (payload.kind === 'block') studio.addBlock(payload.id, gx, gy);
    else studio.addColorTile(payload.hex, gx, gy);
    clearDragPayload();
  };
}

customElements.define('ps-canvas-stage', PsCanvasStage);
export { PsCanvasStage };
