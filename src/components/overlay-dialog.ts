/** 拓片/照片叠合对齐对话框：半透明底图挪动对齐后锁定 */
import { BaseComponent, sharedCss } from './base.ts';
import { store } from '../state/store.ts';
import type { CoinImage, OverlayState } from '../types.ts';

const CSS = `
${sharedCss}
:host {
  position: fixed; inset: 0; background: rgba(15,23,42,.45);
  display: flex; align-items: center; justify-content: center; z-index: 50;
}
.dialog {
  width: min(880px, 92vw); max-height: 90vh; background: #fff; border-radius: 12px;
  display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 24px 60px rgba(0,0,0,.3);
}
header { padding: 14px 18px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 10px; }
header h2 { font-size: 15px; flex: 1; }
.body { padding: 16px 18px; overflow: auto; display: grid; grid-template-columns: 1fr 260px; gap: 16px; }
.stage {
  position: relative; background:
    repeating-conic-gradient(#f0f1f3 0% 25%, #fff 0% 50%) 50% / 18px 18px;
  border: 1px solid var(--line); border-radius: 8px; min-height: 380px;
  display: flex; align-items: center; justify-content: center; overflow: hidden;
}
.stage canvas { max-width: 100%; max-height: 60vh; touch-action: none; cursor: grab; }
.stage canvas:active { cursor: grabbing; }
.controls { display: flex; flex-direction: column; gap: 12px; }
.btn-row { display: flex; gap: 8px; flex-wrap: wrap; }
footer { padding: 12px 18px; border-top: 1px solid var(--line); display: flex; justify-content: flex-end; gap: 10px; }
.small { font-size: 11.5px; color: #6b7280; line-height: 1.5; }
.pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #fef3e2; color: var(--warn); border: 1px solid #ecd3ac; }
.pill.locked { background: #e9f7ee; color: var(--ok); border-color: #bfe2cc; }
input[type=range] { width: 100%; }
`;

export class OverlayDialog extends BaseComponent {
  private kind: 'obverse' | 'reverse' = 'obverse';
  private recId = '';
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private dragging = false;
  private last = { x: 0, y: 0 };

  open(recordId: string, kind: 'obverse' | 'reverse'): void {
    this.recId = recordId;
    this.kind = kind;
    this.ensureState();
    this.render();
    document.body.appendChild(this);
    requestAnimationFrame(() => this.draw());
  }

  private ensureState(): void {
    const rec = store.state.records.find(r => r.id === this.recId);
    if (!rec) return;
    if (!rec.overlays[this.kind]) {
      // 默认把同枚钱的另一张正/背面（多为拓片）作为底图候选
      const otherKind = this.kind === 'obverse' ? 'reverse' : 'obverse';
      const other = rec.images.find(i => i.kind === otherKind);
      const ov: OverlayState = { baseImageId: other?.id ?? null, dx: 0, dy: 0, opacity: 0.5, locked: false };
      store.updateRecord(this.recId, r => { r.overlays[this.kind] = ov; });
    }
  }

  private state(): OverlayState | undefined {
    return store.state.records.find(r => r.id === this.recId)?.overlays[this.kind];
  }

  render(): void {
    this.adoptCss(CSS);
    const rec = store.state.records.find(r => r.id === this.recId);
    const ov = this.state();
    const top = rec?.images.find(i => i.kind === this.kind);
    const candidates = rec?.images.filter(i => i.kind === 'obverse' || i.kind === 'reverse') ?? [];
    const label = this.kind === 'obverse' ? '正面' : '背面';

    this.shadow.innerHTML = `
      <div class="dialog" role="dialog" aria-modal="true">
        <header>
          <h2>拓片/照片叠合对齐 · ${label}</h2>
          <span class="pill ${ov?.locked ? 'locked' : ''}">${ov?.locked ? '位置已锁定' : '可拖动对齐'}</span>
        </header>
        <div class="body">
          <div class="stage"><canvas width="420" height="420"></canvas></div>
          <div class="controls">
            <div class="field">
              <label>半透明底图（翻回上一张叠看）</label>
              <select data-f="base">
                <option value="">— 不使用底图 —</option>
                ${candidates.map((i: CoinImage) => `<option value="${i.id}" ${ov?.baseImageId === i.id ? 'selected' : ''}>${i.kind === 'obverse' ? '正面' : '背面'} · ${i.name}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>底图不透明度 <span id="opVal">${Math.round((ov?.opacity ?? 0.5) * 100)}%</span></label>
              <input type="range" min="0.1" max="0.9" step="0.05" data-f="opacity" value="${ov?.opacity ?? 0.5}">
            </div>
            <div class="field">
              <label>微调偏移（px，原图坐标系）</label>
              <div class="btn-row">
                <button data-nudge="dx,-10">←10</button><button data-nudge="dx,10">→10</button>
                <button data-nudge="dy,-10">↑10</button><button data-nudge="dy,10">↓10</button>
                <button data-nudge="reset">归零</button>
              </div>
              <p class="small">当前偏移：dx=${ov?.dx ?? 0}，dy=${ov?.dy ?? 0}</p>
            </div>
            <div class="field btn-row">
              <button class="primary" data-act="lock" ${ov?.locked ? 'disabled' : ''}>🔒 锁住位置</button>
              <button data-act="unlock" ${!ov?.locked ? 'disabled' : ''}>解锁重调</button>
            </div>
            <p class="small">上层：${top ? top.name : '（未导入' + label + '图）'}。拖动画布即可挪动半透明底图与上层轮廓对齐；锁定后版面视图禁止拖动该槽位。</p>
          </div>
        </div>
        <footer>
          <button data-act="close" class="primary">完成</button>
        </footer>
      </div>
    `;
    this.canvas = this.shadow.querySelector('canvas');
    this.ctx = this.canvas!.getContext('2d');
    this.bind();
  }

  private bind(): void {
    this.shadow.querySelector('[data-act="close"]')!.addEventListener('click', () => this.remove());
    this.shadow.querySelector<HTMLSelectElement>('[data-f="base"]')!.addEventListener('change', e => {
      const v = (e.target as HTMLSelectElement).value || null;
      this.mutate(ov => { ov.baseImageId = v; ov.dx = 0; ov.dy = 0; });
    });
    this.shadow.querySelector<HTMLInputElement>('[data-f="opacity"]')!.addEventListener('input', e => {
      const v = Number((e.target as HTMLInputElement).value);
      this.shadow.getElementById('opVal')!.textContent = `${Math.round(v * 100)}%`;
      this.mutate(ov => { ov.opacity = v; });
    });
    this.shadow.querySelectorAll<HTMLButtonElement>('[data-nudge]').forEach(b => b.addEventListener('click', () => {
      const [a, bv] = b.dataset.nudge!.split(',');
      this.mutate(ov => {
        if (a === 'reset') { ov.dx = 0; ov.dy = 0; return; }
        (ov as unknown as Record<string, number>)[a] += Number(bv);
      });
    }));
    this.shadow.querySelector('[data-act="lock"]')!.addEventListener('click', () => this.mutate(ov => { ov.locked = true; }));
    this.shadow.querySelector('[data-act="unlock"]')!.addEventListener('click', () => this.mutate(ov => { ov.locked = false; }));

    const c = this.canvas!;
    c.addEventListener('pointerdown', e => {
      if (this.state()?.locked) return;
      this.dragging = true; this.last = { x: e.clientX, y: e.clientY };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      if (!this.dragging || this.state()?.locked) return;
      const dx = e.clientX - this.last.x, dy = e.clientY - this.last.y;
      this.last = { x: e.clientX, y: e.clientY };
      this.mutate(ov => { ov.dx += dx; ov.dy += dy; });
    });
    const end = (): void => { this.dragging = false; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  private mutate(fn: (ov: OverlayState) => void): void {
    store.updateRecord(this.recId, r => {
      const ov = r.overlays[this.kind];
      if (ov) fn(ov);
    });
    this.render();
    requestAnimationFrame(() => this.draw());
  }

  private load(src: string): Promise<HTMLImageElement> {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  }

  private async draw(): Promise<void> {
    const rec = store.state.records.find(r => r.id === this.recId);
    const ov = this.state();
    const ctx = this.ctx, c = this.canvas;
    if (!ctx || !c || !rec) return;
    ctx.clearRect(0, 0, c.width, c.height);
    const top = rec.images.find(i => i.kind === this.kind);
    const base = rec.images.find(i => i.id === ov?.baseImageId);
    const fit = (img: HTMLImageElement) => {
      const s = Math.min(c.width / img.naturalWidth, c.height / img.naturalHeight);
      return { w: img.naturalWidth * s, h: img.naturalHeight * s, s };
    };
    if (base && ov) {
      const img = await this.load(base.src);
      const f = fit(img);
      ctx.globalAlpha = ov.opacity;
      ctx.drawImage(img, (c.width - f.w) / 2 + ov.dx, (c.height - f.h) / 2 + ov.dy, f.w, f.h);
      ctx.globalAlpha = 1;
    }
    if (top) {
      const img = await this.load(top.src);
      const f = fit(img);
      ctx.globalAlpha = base ? 0.85 : 1;
      ctx.drawImage(img, (c.width - f.w) / 2, (c.height - f.h) / 2, f.w, f.h);
      ctx.globalAlpha = 1;
    }
  }
}

declare global {
  interface HTMLElementTagNameMap { 'overlay-dialog': OverlayDialog }
}
