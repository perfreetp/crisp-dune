/** 应用外壳：顶栏工具 + 侧栏 + 版面画布的整体编排 */
import { BaseComponent, sharedCss } from './base.ts';
import { store } from '../state/store.ts';
import {
  buildFaceDimensions, buildSideThickness, placeAnnotation,
  type DimensionLine, type PlacedAnnotation,
} from '../lib/layout.ts';
import { layoutForRecord } from '../lib/layout-helpers.ts';
import { validatePlate, type ValidationInput } from '../lib/validation.ts';
import { exportOutlinedSVG, downloadText, safeName } from '../lib/export.ts';
import { fontService } from '../lib/font-service.ts';
import { detectCoinGeometry } from '../lib/detect.ts';
import { buildSampleSet } from '../../tools/sample-generator.ts';
import { rect, uid } from '../lib/geometry.ts';
import type { CoinImage, CoinRecord, Rect, ViewKind, ValidationIssue } from '../types.ts';
import type { PlateView } from '../lib/plate-view.ts';
import './side-panel.ts';
import './plate-canvas.ts';
import './overlay-dialog.ts';
import './detail-loupe.ts';
import './validation-panel.ts';
import './geometry-editor.ts';

const CSS = `
${sharedCss}
:host { display: grid; grid-template-rows: 56px 1fr; height: 100vh; }
.topbar {
  display: flex; align-items: center; gap: 10px; padding: 0 16px;
  background: #16233b; color: #f4f6fa; border-bottom: 1px solid #0d1626; flex-wrap: wrap;
}
.topbar .brand { font-weight: 600; font-size: 15px; letter-spacing: .5px; }
.topbar .sub { font-size: 11px; color: #9fb0c8; }
.topbar .spacer { flex: 1; }
.topbar button { background: rgba(255,255,255,.08); color: #eef2f8; border-color: rgba(255,255,255,.18); padding: 5px 10px; }
.topbar button:hover { background: rgba(255,255,255,.18); }
.topbar button.primary { background: #2b6cb0; border-color: #2b6cb0; }
.main { display: grid; grid-template-columns: 320px 1fr; min-height: 0; }
side-panel { border-right: 1px solid var(--line); min-height: 0; }
plate-canvas { min-width: 0; min-height: 0; }
.status {
  position: fixed; bottom: 10px; left: 332px; background: rgba(22,35,59,.92); color: #e8edf5;
  font-size: 12px; padding: 6px 14px; border-radius: 999px; opacity: 0; transition: opacity .25s; z-index: 40;
  pointer-events: none;
}
.status.show { opacity: 1; }
`;

type PlateCanvasEl = HTMLElement & { plateView: PlateView | null; refresh(): Promise<void> };
type OverlayDialogEl = HTMLElement & { open(id: string, kind: 'obverse' | 'reverse'): void };
type LoupeEl = HTMLElement & { open(id: string): void };
type GeometryEl = HTMLElement & { open(id: string, img: CoinRecord['images'][number]): void };
type ValidationEl = HTMLElement & { open(issues: ValidationIssue[], onExport: () => void): void };

export class AppShell extends BaseComponent {
  private plate: PlateCanvasEl | null = null;
  private statusEl: HTMLElement | null = null;
  private toastTimer = 0;

  connectedCallback(): void {
    this.adoptCss(CSS);
    this.shadow.innerHTML = `
      <div class="topbar">
        <div>
          <div class="brand">钱体图录多视图排版台</div>
          <div class="sub">原生 TypeScript · Web Components · Paper.js · opentype.js</div>
        </div>
        <span class="spacer"></span>
        <button data-act="prev" title="上一枚">‹ 上一枚</button>
        <span class="sub" id="recPos">—</span>
        <button data-act="next" title="下一枚">下一枚 ›</button>
        <span style="width:1px;height:26px;background:rgba(255,255,255,.2)"></span>
        <button data-act="overlay">拓片叠合</button>
        <button data-act="loupe">字口放大镜</button>
        <button data-act="geometry">几何微调</button>
        <span style="width:1px;height:26px;background:rgba(255,255,255,.2)"></span>
        <button data-act="sample">载入样例钱</button>
        <button data-act="save-json">存项目</button>
        <button data-act="load-json">读项目</button>
        <button class="primary" data-act="validate-export">校验并导出 A4</button>
        <input type="file" hidden accept="application/json" data-json-input>
      </div>
      <div class="main">
        <side-panel></side-panel>
        <plate-canvas></plate-canvas>
      </div>
      <div class="status" id="status"></div>
    `;
    this.plate = this.shadow.querySelector<PlateCanvasEl>('plate-canvas');
    this.statusEl = this.shadow.getElementById('status');
    this.bindTopbar();
    this.plate?.addEventListener('view-ready', () => void this.refresh());
    this.plate?.addEventListener('slot-dblclick', e => this.onSlotDblClick((e as CustomEvent).detail.kind as ViewKind));
    store.subscribe(() => { void this.refresh(); this.updatePos(); });
    this.updatePos();
  }

  private toast(msg: string): void {
    if (!this.statusEl) return;
    this.statusEl.textContent = msg;
    this.statusEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.statusEl?.classList.remove('show'), 2600);
  }

  private updatePos(): void {
    const el = this.shadow.getElementById('recPos');
    if (!el) return;
    const doc = store.state;
    const idx = doc.records.findIndex(r => r.id === doc.activeRecordId);
    el.textContent = doc.records.length ? `${idx + 1} / ${doc.records.length}` : '—';
  }

  private bindTopbar(): void {
    this.shadow.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(b =>
      b.addEventListener('click', () => void this.action(b.dataset.act!)));
    this.shadow.querySelector<HTMLInputElement>('[data-json-input]')!.addEventListener('change', e => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) void this.loadProject(file);
    });
  }

  private async action(act: string): Promise<void> {
    const rec = store.active;
    switch (act) {
      case 'prev':
      case 'next': {
        const doc = store.state;
        if (!doc.records.length) return;
        const idx = doc.records.findIndex(r => r.id === doc.activeRecordId);
        const next = act === 'prev'
          ? (idx - 1 + doc.records.length) % doc.records.length
          : (idx + 1) % doc.records.length;
        store.selectRecord(doc.records[next].id);
        break;
      }
      case 'overlay': {
        if (!rec) return this.toast('请先新建记录并导入正/背面图');
        const dlg = document.createElement('overlay-dialog') as OverlayDialogEl;
        dlg.open(rec.id, 'obverse');
        break;
      }
      case 'loupe': {
        if (!rec) return this.toast('请先新建记录');
        const dlg = document.createElement('detail-loupe') as LoupeEl;
        dlg.open(rec.id);
        break;
      }
      case 'geometry': {
        if (!rec) return this.toast('请先新建记录');
        const face = rec.images.find(i => i.kind === 'obverse') ?? rec.images.find(i => i.kind === 'reverse');
        if (!face) return this.toast('请先导入正面或背面渲染图');
        const dlg = document.createElement('geometry-editor') as GeometryEl;
        dlg.open(rec.id, face);
        break;
      }
      case 'sample':
        await this.loadSample();
        break;
      case 'save-json':
        downloadText(`coin-project-${safeName(rec?.catalogNo ?? 'untitled')}.json`, store.exportJSON(), 'application/json');
        this.toast('项目 JSON 已导出（含图像 dataURL，可再读回）');
        break;
      case 'load-json':
        this.shadow.querySelector<HTMLInputElement>('[data-json-input]')!.click();
        break;
      case 'validate-export':
        await this.validateAndExport();
        break;
    }
  }

  private onSlotDblClick(kind: ViewKind): void {
    const rec = store.active;
    if (!rec) return;
    if (kind === 'obverse' || kind === 'reverse') {
      const img = rec.images.find(i => i.kind === kind);
      if (img) {
        const dlg = document.createElement('geometry-editor') as GeometryEl;
        dlg.open(rec.id, img);
        return;
      }
    }
    const side = this.shadow.querySelector('side-panel');
    const cell = side?.shadowRoot?.querySelector(`[data-view="${kind}"]`) as HTMLElement | null;
    cell?.click();
  }

  private async loadProject(file: File): Promise<void> {
    try {
      store.importJSON(await file.text());
      this.toast('项目已载入');
    } catch (err) {
      alert(`项目读取失败：${(err as Error).message}`);
    }
  }

  /** 载入程序化样例：与真实图片导入同一管线（自动识别外圆/方孔） */
  private async loadSample(): Promise<void> {
    const set = buildSampleSet();
    const rec = store.addRecord();
    store.updateRecord(rec.id, r => {
      r.catalogNo = set.catalogNo;
      r.provenance = set.provenance;
      r.measurements = { ...set.measurements };
      r.annotation = { patinaGrade: '翠绿', legibility: '字口清晰', note: '样例数据：东北坑口风格青绿锈，字口深峻' };
    });
    for (const item of set.images) {
      const img: CoinImage = {
        id: uid('img'), kind: item.kind, src: item.dataUrl, name: item.name,
        w: item.w, h: item.h, geom: null,
      };
      if (item.kind === 'obverse' || item.kind === 'reverse') {
        try {
          const detected = await detectCoinGeometry(item.dataUrl);
          if (detected) img.geom = detected.geom;
        } catch (err) {
          console.warn('样例外圆识别失败', err);
        }
      }
      store.addImage(rec.id, img);
    }
    this.toast('样例钱已载入，可直接拖图、量线与导出');
  }

  /** 与 PlateView 同参数复算注记框几何，保证校验对象与画面一致 */
  private collectAnnotations(rec: CoinRecord): PlacedAnnotation[] {
    const layout = layoutForRecord(rec);
    const a = rec.annotation;
    const text = [a.patinaGrade && `锈色：${a.patinaGrade}`, a.legibility && `字口：${a.legibility}`, a.note].filter(Boolean).join('　');
    if (!text) return [];
    const size = 9;
    const obstacles: Rect[] = [layout.specTable];
    for (const kind of ['obverse', 'reverse', 'side', 'detail'] as ViewKind[]) {
      const f = layout.slots[kind].frame;
      obstacles.push(rect(f.x, f.y, f.w, f.h + 16));
    }
    for (const kind of ['obverse', 'reverse', 'side'] as ViewKind[]) {
      const slot = layout.slots[kind];
      const img = rec.images.find(i => i.kind === kind);
      if ((kind === 'obverse' || kind === 'reverse') && img?.geom) {
        obstacles.push(...buildFaceDimensions(img.geom, img.w, img.h, slot.frame, rec.measurements).lines.map(l => l.envelope));
      } else if (kind === 'side' && img) {
        obstacles.push(buildSideThickness(slot.frame, rec.measurements).envelope);
      }
    }
    return [placeAnnotation(text, layout.annotationZone, obstacles, layout.annotationZone,
      (s: string) => fontService.measure(s, size), fontService.lineHeight(size), 6, true)];
  }

  private async validateAndExport(): Promise<void> {
    const rec = store.active;
    const pv = this.plate?.plateView;
    if (!rec || !pv) { this.toast('没有可导出的记录'); return; }
    const input: ValidationInput = {
      record: rec,
      layout: pv.getLayout(),
      dimensions: pv.getDimensionData() as Partial<Record<ViewKind, DimensionLine[]>>,
      annotations: this.collectAnnotations(rec),
    };
    const issues = validatePlate(input);
    const panel = document.createElement('validation-panel') as ValidationEl;
    panel.open(issues, async () => {
      await fontService.load();
      const svg = await exportOutlinedSVG(pv.paper);
      downloadText(`plate-${safeName(rec.catalogNo)}.svg`, svg, 'image/svg+xml');
      this.toast('A4 转曲 SVG 已导出，可交出版方图录排版');
    });
  }

  async refresh(): Promise<void> {
    await this.plate?.refresh();
  }
}

declare global {
  interface HTMLElementTagNameMap { 'app-shell': AppShell }
}
