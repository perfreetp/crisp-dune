/** 字口特写放大镜：放大查看地章与穿郭坡面，挂随缩放变化的比例尺 */
import { BaseComponent, sharedCss } from './base.ts';
import { store } from '../state/store.ts';

const CSS = `
${sharedCss}
:host {
  position: fixed; inset: 0; background: rgba(15,23,42,.45);
  display: flex; align-items: center; justify-content: center; z-index: 50;
}
.dialog { width: min(960px, 94vw); max-height: 92vh; background: #fff; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 24px 60px rgba(0,0,0,.3); }
header { padding: 14px 18px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 10px; }
header h2 { font-size: 15px; flex: 1; }
.stage { position: relative; overflow: hidden; background: #111418; min-height: 460px; }
canvas { display: block; width: 100%; height: 62vh; cursor: grab; touch-action: none; }
canvas:active { cursor: grabbing; }
.controls { padding: 10px 16px; border-top: 1px solid var(--line); display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.controls .spacer { flex: 1; }
.scale-read { font-size: 12px; color: #4b5563; }
.bar-scale-wrap { position: absolute; left: 14px; bottom: 14px; color: #fff; font-size: 11px; text-shadow: 0 1px 2px #000; pointer-events: none; }
.bar-scale-wrap .bar { height: 3px; background: #fff; box-shadow: 0 1px 2px #000; margin-top: 3px; }
`;

const ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6, 8];

export class DetailLoupe extends BaseComponent {
  private recId = '';
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private img: HTMLImageElement | null = null;
  private scale = 2;
  private pan = { x: 0, y: 0 };
  private dragging = false;
  private last = { x: 0, y: 0 };
  /** 每像素对应毫米（由正面外圆+直径推算，同 DPI 渲染假设） */
  private mmPerPx: number | null = null;

  open(recordId: string): void {
    this.recId = recordId;
    this.render();
    document.body.appendChild(this);
    void this.init();
  }

  render(): void {
    this.adoptCss(CSS);
    this.shadow.innerHTML = `
      <div class="dialog" role="dialog" aria-modal="true">
        <header>
          <h2>字口特写放大镜</h2>
          <span class="tag">查看地章与穿郭坡面</span>
        </header>
        <div class="stage">
          <canvas width="900" height="560"></canvas>
          <div class="bar-scale-wrap"><div id="scaleLabel">比例尺</div><div class="bar" id="scaleBar"></div></div>
        </div>
        <div class="controls">
          <button data-z="out">− 缩小</button>
          <span class="scale-read" id="zoomRead">2.0×</span>
          <button data-z="in">＋ 放大</button>
          <button data-z="reset">复位</button>
          <span class="spacer"></span>
          <span class="scale-read" id="mmRead"></span>
          <button class="primary" data-act="close">关闭</button>
        </div>
      </div>
    `;
    this.canvas = this.shadow.querySelector('canvas');
    this.ctx = this.canvas!.getContext('2d');
    this.bind();
  }

  private async init(): Promise<void> {
    const rec = store.state.records.find(r => r.id === this.recId);
    const detail = rec?.images.find(i => i.kind === 'detail');
    if (!detail) {
      this.drawMessage('未导入字口特写图');
      return;
    }
    this.img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i); i.onerror = rej; i.src = detail!.src;
    });
    const obverse = rec?.images.find(i => i.kind === 'obverse');
    const dia = rec?.measurements.diameter ?? null;
    this.mmPerPx = obverse?.geom && dia !== null ? dia / (obverse.geom.r * 2) : null;
    this.scale = rec?.detailZoom.scale ?? 2;
    this.pan = { x: rec?.detailZoom.cx ?? this.img.naturalWidth / 2, y: rec?.detailZoom.cy ?? this.img.naturalHeight / 2 };
    this.clampPan();
    this.draw();
  }

  private bind(): void {
    this.shadow.querySelector('[data-act="close"]')!.addEventListener('click', () => {
      this.persistZoom();
      this.remove();
    });
    this.shadow.querySelector('[data-z="in"]')!.addEventListener('click', () => this.stepZoom(1));
    this.shadow.querySelector('[data-z="out"]')!.addEventListener('click', () => this.stepZoom(-1));
    this.shadow.querySelector('[data-z="reset"]')!.addEventListener('click', () => {
      this.scale = 2;
      if (this.img) this.pan = { x: this.img.naturalWidth / 2, y: this.img.naturalHeight / 2 };
      this.draw();
    });
    const c = this.canvas!;
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.stepZoom(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    c.addEventListener('pointerdown', e => {
      this.dragging = true; this.last = { x: e.clientX, y: e.clientY };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      if (!this.dragging) return;
      this.pan.x -= (e.clientX - this.last.x) / this.scale;
      this.pan.y -= (e.clientY - this.last.y) / this.scale;
      this.last = { x: e.clientX, y: e.clientY };
      this.clampPan();
      this.draw();
    });
    c.addEventListener('pointerup', () => { this.dragging = false; this.persistZoom(); });
    c.addEventListener('pointercancel', () => { this.dragging = false; });
  }

  private stepZoom(dir: number): void {
    const idx = ZOOM_STEPS.findIndex(s => s >= this.scale);
    const next = ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, (idx < 0 ? 3 : idx) + dir))];
    this.scale = next;
    this.clampPan();
    this.draw();
    this.persistZoom();
  }

  private clampPan(): void {
    if (!this.img) return;
    this.pan.x = Math.max(0, Math.min(this.img.naturalWidth, this.pan.x));
    this.pan.y = Math.max(0, Math.min(this.img.naturalHeight, this.pan.y));
  }

  private persistZoom(): void {
    store.updateRecord(this.recId, r => {
      r.detailZoom = { scale: this.scale, cx: this.pan.x, cy: this.pan.y };
    });
  }

  private drawMessage(msg: string): void {
    const ctx = this.ctx, c = this.canvas;
    if (!ctx || !c) return;
    ctx.fillStyle = '#111418';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '15px "Noto Serif SC", serif';
    ctx.textAlign = 'center';
    ctx.fillText(msg, c.width / 2, c.height / 2);
  }

  private draw(): void {
    const ctx = this.ctx, c = this.canvas;
    if (!ctx || !c || !this.img) return;
    ctx.fillStyle = '#111418';
    ctx.fillRect(0, 0, c.width, c.height);
    const base = Math.min(c.width / this.img.naturalWidth, c.height / this.img.naturalHeight);
    const eff = base * this.scale;
    const vw = c.width / eff, vh = c.height / eff;
    const sx = Math.max(0, this.pan.x - vw / 2);
    const sy = Math.max(0, this.pan.y - vh / 2);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.img, sx, sy, vw, vh, 0, 0, c.width, c.height);

    this.shadow.getElementById('zoomRead')!.textContent = `${this.scale.toFixed(1)}×`;
    const mmRead = this.shadow.getElementById('mmRead')!;
    const bar = this.shadow.getElementById('scaleBar') as HTMLElement;
    const label = this.shadow.getElementById('scaleLabel')!;
    if (this.mmPerPx !== null) {
      // 选取 1/2/5 系列中合适的标称长度，使条长在 40–120px
      const candidates = [1, 2, 5, 10, 20];
      let target = candidates[0];
      for (const mm of candidates) {
        target = mm;
        const px = mm / this.mmPerPx * eff;
        if (px >= 40 && px <= 140) break;
      }
      const px = target / this.mmPerPx * eff;
      bar.style.width = `${px}px`;
      label.textContent = `比例尺 ${target} mm（${this.scale.toFixed(1)}×）`;
      mmRead.textContent = `分辨率 ≈ ${(1 / this.mmPerPx).toFixed(1)} px/mm`;
    } else {
      bar.style.width = '60px';
      label.textContent = '比例尺待校准（需正面图+直径）';
      mmRead.textContent = '';
    }
  }
}

declare global {
  interface HTMLElementTagNameMap { 'detail-loupe': DetailLoupe }
}
