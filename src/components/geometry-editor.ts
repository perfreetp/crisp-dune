/** 外圆/方孔几何微调对话框：自动识别不准时人工修正（图像像素坐标） */
import { BaseComponent, sharedCss } from './base.ts';
import { store } from '../state/store.ts';
import { detectCoinGeometry } from '../lib/detect.ts';
import type { CoinImage } from '../types.ts';

const CSS = `
${sharedCss}
:host { position: fixed; inset: 0; background: rgba(15,23,42,.45); display: flex; align-items: center; justify-content: center; z-index: 55; }
.dialog { width: min(760px, 92vw); max-height: 90vh; background: #fff; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 24px 60px rgba(0,0,0,.3); }
header { padding: 14px 18px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 10px; }
header h2 { font-size: 15px; flex: 1; }
.body { padding: 16px 18px; overflow: auto; display: grid; grid-template-columns: 1fr 240px; gap: 16px; }
.preview { position: relative; border: 1px solid var(--line); border-radius: 8px; background: #f6f7f9; min-height: 320px; display: flex; align-items: center; justify-content: center; }
.preview canvas { max-width: 100%; max-height: 56vh; }
.fields { display: flex; flex-direction: column; gap: 10px; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.small { font-size: 11.5px; color: #6b7280; line-height: 1.5; }
footer { padding: 12px 18px; border-top: 1px solid var(--line); display: flex; justify-content: flex-end; gap: 10px; }
`;

export class GeometryEditor extends BaseComponent {
  private recId = '';
  private image: CoinImage | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  open(recordId: string, image: CoinImage): void {
    this.recId = recordId;
    this.image = image;
    this.render();
    document.body.appendChild(this);
    requestAnimationFrame(() => this.drawPreview());
  }

  private vals() {
    const g = this.image!.geom ?? { cx: this.image!.w / 2, cy: this.image!.h / 2, r: Math.min(this.image!.w, this.image!.h) * 0.42, hole: null };
    return {
      cx: g.cx, cy: g.cy, r: g.r,
      hx: g.hole?.x ?? g.cx - g.r * 0.2,
      hy: g.hole?.y ?? g.cy - g.r * 0.2,
      hw: g.hole?.w ?? g.r * 0.4,
      hh: g.hole?.h ?? g.r * 0.4,
    };
  }

  render(): void {
    this.adoptCss(CSS);
    const v = this.vals();
    const num = (key: keyof typeof v, label: string) => `
      <div class="field"><label>${label}（px）</label>
        <input type="number" step="1" data-g="${key}" value="${Math.round(v[key])}"></div>`;
    this.shadow.innerHTML = `
      <div class="dialog" role="dialog" aria-modal="true">
        <header><h2>外圆与方孔几何微调</h2><span class="tag">${this.image!.kind === 'obverse' ? '正面' : '背面'}</span></header>
        <div class="body">
          <div class="preview"><canvas width="420" height="420"></canvas></div>
          <div class="fields">
            <button data-act="redetect">重新自动识别</button>
            <h3 style="font-size:12.5px">外圆（直径线跨过此圆）</h3>
            <div class="grid2">${num('cx', '圆心 X')}${num('cy', '圆心 Y')}</div>
            ${num('r', '半径 R')}
            <h3 style="font-size:12.5px">方孔内壁（穿径线卡此框）</h3>
            <div class="grid2">${num('hx', '孔左 X')}${num('hy', '孔上 Y')}</div>
            <div class="grid2">${num('hw', '孔宽')}${num('hh', '孔高')}</div>
            <label class="row" style="gap:6px"><input type="checkbox" data-g="nohole" style="width:auto" ${this.image!.geom?.hole ? '' : 'checked'}> 本图无方孔/不标穿径</label>
            <p class="small">坐标为原图像素。修改后直径线端点落在外圆两侧，穿径线端点落在方孔内壁。</p>
          </div>
        </div>
        <footer>
          <button data-act="cancel">取消</button>
          <button class="primary" data-act="save">应用并重绘尺寸线</button>
        </footer>
      </div>
    `;
    this.canvas = this.shadow.querySelector('canvas');
    this.ctx = this.canvas!.getContext('2d');
    this.bind();
  }

  private bind(): void {
    this.shadow.querySelectorAll<HTMLInputElement>('[data-g]').forEach(el =>
      el.addEventListener('input', () => this.drawPreview()));
    this.shadow.querySelector('[data-act="cancel"]')!.addEventListener('click', () => this.remove());
    this.shadow.querySelector('[data-act="redetect"]')!.addEventListener('click', async () => {
      try {
        const res = await detectCoinGeometry(this.image!.src);
        if (res) {
          store.updateRecord(this.recId, r => {
            const img = r.images.find(i => i.id === this.image!.id);
            if (img) img.geom = res.geom;
          });
          this.image = store.state.records.find(r => r.id === this.recId)!.images.find(i => i.id === this.image!.id)!;
          this.render();
          requestAnimationFrame(() => this.drawPreview());
        } else alert('未能识别出钱体外圆');
      } catch (err) {
        alert(`识别失败：${(err as Error).message}`);
      }
    });
    this.shadow.querySelector('[data-act="save"]')!.addEventListener('click', () => this.save());
  }

  private readInputs() {
    const get = (k: string) => Number(this.shadow.querySelector<HTMLInputElement>(`[data-g="${k}"]`)!.value);
    const noHole = this.shadow.querySelector<HTMLInputElement>('[data-g="nohole"]')!.checked;
    return {
      cx: get('cx'), cy: get('cy'), r: get('r'),
      hole: noHole ? null : { x: get('hx'), y: get('hy'), w: get('hw'), h: get('hh') },
    };
  }

  private save(): void {
    const geom = this.readInputs();
    if (!(geom.r > 0) || !Number.isFinite(geom.cx)) { alert('外圆半径必须为正数'); return; }
    store.updateRecord(this.recId, r => {
      const img = r.images.find(i => i.id === this.image!.id);
      if (img) img.geom = geom;
    });
    this.remove();
  }

  private async drawPreview(): Promise<void> {
    const ctx = this.ctx, c = this.canvas;
    if (!ctx || !c || !this.image) return;
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = this.image!.src;
    });
    const s = Math.min(c.width / img.naturalWidth, c.height / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    const ox = (c.width - w) / 2, oy = (c.height - h) / 2;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, ox, oy, w, h);
    const g = this.readInputs();
    ctx.strokeStyle = '#1c4e8a'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ox + g.cx * s, oy + g.cy * s, g.r * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ox + (g.cx - g.r) * s, oy + g.cy * s);
    ctx.lineTo(ox + (g.cx + g.r) * s, oy + g.cy * s);
    ctx.strokeStyle = 'rgba(28,78,138,.55)';
    ctx.stroke();
    if (g.hole) {
      ctx.strokeStyle = '#b91c1c';
      ctx.strokeRect(ox + g.hole.x * s, oy + g.hole.y * s, g.hole.w * s, g.hole.h * s);
    }
  }
}

declare global {
  interface HTMLElementTagNameMap { 'geometry-editor': GeometryEditor }
}
