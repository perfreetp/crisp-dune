/**
 * Paper.js 版面渲染器：
 * - A4 竖版页面 + 三栏槽位（正/背/侧/特写）
 * - 拖图时尺寸线、注记整体跟随
 * - 直径线跨外圆、穿径线卡方孔内壁、厚度线在侧视图
 * - 注记避让、比例尺、拓片半透明叠合
 */
import paper from 'paper';
import type { CoinRecord, ViewKind, Annotation, CoinImage } from '../types.ts';
import {
  PAGE, buildFaceDimensions, buildSideThickness, computeLayout, containRect, placeAnnotation,
  type DimensionLine, type PlateLayout, type Slot,
} from './layout.ts';
import { fontService } from './font-service.ts';
import { rect } from './geometry.ts';

const DIM_COLOR = '#1c4e8a';
const DIM_WEIGHT = 0.7;
const INK = '#1a1a1a';
const FRAME_STROKE = '#9aa3ad';
const ANNOT_BG = '#fbf8ef';
const ANNOT_STROKE = '#b7a878';

const VIEW_CAPTION: Record<ViewKind, string> = {
  obverse: '正面', reverse: '背面', side: '侧视', detail: '字口特写',
};

interface SlotGroup {
  slot: Slot;
  group: paper.Group;
  raster: paper.Raster | null;
}

export interface PlateViewCallbacks {
  onDragEnd?: (kind: ViewKind, x: number, y: number) => void;
  onSlotDoubleClick?: (kind: ViewKind) => void;
  onSelect?: (kind: ViewKind | null) => void;
}

export class PlateView {
  private scope: paper.PaperScope;
  private root: paper.Group;
  private slotGroups = new Map<ViewKind, SlotGroup>();
  private annotLayer: paper.Group;
  private headerLayer: paper.Group;
  private bgLayer: paper.Group;
  private layout: PlateLayout;
  private record: CoinRecord | null = null;
  private cbs: PlateViewCallbacks;
  private dragKind: ViewKind | null = null;
  private dragStart: paper.Point | null = null;
  private baseOffset = { x: 0, y: 0 };
  private selectedKind: ViewKind | null = null;
  private imageCache = new Map<string, HTMLImageElement>();
  private tool: paper.Tool;

  constructor(canvas: HTMLCanvasElement, cbs: PlateViewCallbacks = {}) {
    this.cbs = cbs;
    this.scope = new paper.PaperScope();
    this.scope.setup(canvas);
    this.layout = computeLayout();
    this.root = new this.scope.Group();
    this.bgLayer = new this.scope.Group();
    this.headerLayer = new this.scope.Group();
    this.annotLayer = new this.scope.Group();
    this.root.addChildren([this.bgLayer, this.headerLayer, this.annotLayer]);
    this.tool = new this.scope.Tool();
    this.bindPointer();
    this.scope.view.on('doubleclick', (e: paper.MouseEvent) => {
      const hit = this.hitSlot(e.point);
      if (hit) this.cbs.onSlotDoubleClick?.(hit);
    });
  }

  get paper(): paper.PaperScope { return this.scope; }
  getLayout(): PlateLayout { return this.layout; }
  getRecord(): CoinRecord | null { return this.record; }

  private bindPointer(): void {
    this.tool.on('mousedown', (e: paper.ToolEvent) => {
      const hit = this.hitSlot(e.point);
      this.selectedKind = hit;
      this.cbs.onSelect?.(hit);
      if (hit && this.record) {
        // 叠合锁定的视图禁止拖动
        const ov = this.record.overlays[hit as 'obverse' | 'reverse'];
        if (ov?.locked) return;
        this.dragKind = hit;
        this.dragStart = e.point.clone();
        this.baseOffset = { ...this.record.slotOffset[hit] };
      } else {
        this.dragKind = null;
      }
    });
    this.tool.on('mousedrag', (e: paper.ToolEvent) => {
      if (!this.dragKind || !this.dragStart || !this.record) return;
      const kind = this.dragKind;
      const x = this.baseOffset.x + (e.point.x - this.dragStart.x);
      const y = this.baseOffset.y + (e.point.y - this.dragStart.y);
      this.applyOffset(kind, x, y);
    });
    this.tool.on('mouseup', () => {
      if (this.dragKind && this.record) {
        const o = this.record.slotOffset[this.dragKind];
        this.cbs.onDragEnd?.(this.dragKind, o.x, o.y);
      }
      this.dragKind = null;
      this.dragStart = null;
    });
  }

  private hitSlot(p: paper.Point): ViewKind | null {
    for (const kind of ['detail', 'side', 'reverse', 'obverse'] as ViewKind[]) {
      const f = this.layout.slots[kind].frame;
      if (p.x >= f.x - 6 && p.x <= f.x + f.w + 6 && p.y >= f.y - 6 && p.y <= f.y + f.h + 6) {
        return kind;
      }
    }
    return null;
  }

  private applyOffset(kind: ViewKind, x: number, y: number): void {
    if (!this.record) return;
    this.record.slotOffset[kind] = { x, y };
    this.layout = computeLayout(this.record.slotOffset);
    void this.rebuildSlot(kind);
    this.refreshAnnotations();
    this.scope.view.update();
  }

  private loadImage(src: string): Promise<HTMLImageElement> {
    const cached = this.imageCache.get(src);
    if (cached) return Promise.resolve(cached);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => { this.imageCache.set(src, img); resolve(img); };
      img.onerror = () => reject(new Error('图像加载失败'));
      img.src = src;
    });
  }

  async render(record: CoinRecord): Promise<void> {
    this.record = record;
    this.layout = computeLayout(record.slotOffset);
    this.scope.project.clear();
    this.root = new this.scope.Group();
    this.bgLayer = new this.scope.Group();
    this.headerLayer = new this.scope.Group();
    this.annotLayer = new this.scope.Group();
    this.slotGroups.clear();
    this.root.addChildren([this.bgLayer, this.headerLayer, this.annotLayer]);
    this.drawPageChrome();
    this.drawHeader(record);

    for (const kind of ['obverse', 'reverse', 'side', 'detail'] as ViewKind[]) {
      const group = new this.scope.Group();
      this.root.addChild(group);
      this.slotGroups.set(kind, { slot: this.layout.slots[kind], group, raster: null });
      await this.rebuildSlot(kind);
    }
    this.drawSpecTable();
    this.refreshAnnotations();
    this.scope.view.update();
  }

  /** 重建单个槽位（拖图后调用，坐标全部取最新 layout） */
  async rebuildSlot(kind: ViewKind): Promise<void> {
    if (!this.record) return;
    const sg = this.slotGroups.get(kind);
    if (!sg) return;
    sg.slot = this.layout.slots[kind];
    sg.group.removeChildren();
    this.drawSlotFrame(sg, kind);

    const img = this.record.images.find(i => i.kind === kind);
    if (img) {
      const htmlImg = await this.loadImage(img.src);
      this.placeRaster(sg, htmlImg);
      sg.raster = htmlImg as unknown as paper.Raster;
      if (kind === 'obverse' || kind === 'reverse') await this.drawOverlay(sg, kind, img);
      if (kind === 'detail') this.drawScaleBar(sg, img);
    } else {
      this.drawEmptyHint(sg, kind);
    }
    this.drawCaption(sg, kind);
    this.drawDimensions(sg, kind);
  }

  private drawPageChrome(): void {
    new this.scope.Path.Rectangle({
      point: [0, 0], size: [PAGE.w, PAGE.h],
      fillColor: new this.scope.Color('#ffffff'), strokeColor: '#d7d7d7', strokeWidth: 0.6,
    }).addTo(this.bgLayer);
    new this.scope.Path.Line({
      from: [this.layout.header.x, this.layout.header.y + this.layout.header.h],
      to: [this.layout.header.x + this.layout.header.w, this.layout.header.y + this.layout.header.h],
      strokeColor: INK, strokeWidth: 0.8,
    }).addTo(this.bgLayer);
  }

  private drawHeader(record: CoinRecord): void {
    this.headerLayer.removeChildren();
    const h = this.layout.header;
    this.headerLayer.addChild(this.textItem(record.catalogNo || '藏品编号：____________', h.x, h.y + 12, 13, true));
    this.headerLayer.addChild(this.textItem(record.provenance ? `坑口：${record.provenance}` : '坑口：____________', h.x, h.y + 28, 9.5, false));
    this.headerLayer.addChild(this.textItem('A4 竖版 · 多视图图录稿', h.x + h.w, h.y + 12, 9.5, false, 'right'));
  }

  private drawSlotFrame(sg: SlotGroup, kind: ViewKind): void {
    const f = sg.slot.frame;
    new this.scope.Path.Rectangle({
      point: [f.x, f.y], size: [f.w, f.h],
      strokeColor: this.selectedKind === kind ? DIM_COLOR : FRAME_STROKE,
      strokeWidth: this.selectedKind === kind ? 1.3 : 0.6,
      dashArray: kind === 'detail' ? [3, 2] : [],
      fillColor: new this.scope.Color('#fcfcfd'),
    }).addTo(sg.group);
  }

  private drawEmptyHint(sg: SlotGroup, kind: ViewKind): void {
    const f = sg.slot.frame;
    const t = this.textItem(`导入${VIEW_CAPTION[kind]}渲染图`, f.x + f.w / 2, f.y + f.h / 2, 9, false, 'center');
    t.fillColor = new this.scope.Color('#8a929c');
    t.addTo(sg.group);
  }

  private placeRaster(sg: SlotGroup, img: HTMLImageElement): void {
    const f = sg.slot.frame;
    const draw = containRect(img.naturalWidth, img.naturalHeight, f);
    const raster = new this.scope.Raster(img);
    raster.position = new this.scope.Point(draw.x + draw.w / 2, draw.y + draw.h / 2);
    raster.scale(draw.w / img.naturalWidth, draw.h / img.naturalHeight);
    raster.addTo(sg.group);
  }

  /** 拓片/照片半透明叠合底图（对齐偏移、锁定标记） */
  private async drawOverlay(sg: SlotGroup, kind: 'obverse' | 'reverse', _top: CoinImage): Promise<void> {
    if (!this.record) return;
    const ov = this.record.overlays[kind];
    if (!ov?.baseImageId) return;
    const baseImg = this.record.images.find(i => i.id === ov.baseImageId);
    if (!baseImg) return;
    const htmlImg = await this.loadImage(baseImg.src);
    const f = sg.slot.frame;
    const draw = containRect(htmlImg.naturalWidth, htmlImg.naturalHeight, f);
    const raster = new this.scope.Raster(htmlImg);
    raster.position = new this.scope.Point(draw.x + draw.w / 2 + ov.dx, draw.y + draw.h / 2 + ov.dy);
    raster.scale(draw.w / htmlImg.naturalWidth, draw.h / htmlImg.naturalHeight);
    raster.opacity = ov.opacity;
    raster.addTo(sg.group);
    if (ov.locked) {
      new this.scope.Path.Star({
        center: [f.x + f.w - 12, f.y + 12], points: 6, radius1: 5, radius2: 2.2,
        fillColor: new this.scope.Color(DIM_COLOR),
      }).addTo(sg.group);
    }
  }

  private drawCaption(sg: SlotGroup, kind: ViewKind): void {
    const p = sg.slot.captionAt;
    this.textItem(VIEW_CAPTION[kind], p.x, p.y, 9.5, false).addTo(sg.group);
  }

  /**
   * 字口特写旁的比例尺：
   * 由正面拟合外圆与卡尺直径反推 mm/像素，同 DPI 渲染假设下换算 5mm 条长；
   * 缺数据时提示待校准。
   */
  private drawScaleBar(sg: SlotGroup, detailImg: CoinImage): void {
    if (!this.record) return;
    const f = sg.slot.frame;
    const obverse = this.record.images.find(i => i.kind === 'obverse');
    const dia = this.record.measurements.diameter;
    const g = new this.scope.Group();
    if (!obverse?.geom || dia === null) {
      this.textItem('比例尺待校准（需正面图与直径读数）', f.x + f.w / 2, f.y + f.h - 10, 7.5, false, 'center').addTo(g);
      g.addTo(sg.group);
      return;
    }
    const mmPerPx = dia / (obverse.geom.r * 2);
    const base = Math.min(f.w / detailImg.w, f.h / detailImg.h);
    const targetMM = 5;
    const barLenPt = targetMM / mmPerPx * base;
    const x0 = f.x + 8;
    const y0 = f.y + f.h - 12;
    new this.scope.Path.Line({ from: [x0, y0], to: [x0 + barLenPt, y0], strokeColor: INK, strokeWidth: 1.4 }).addTo(g);
    new this.scope.Path.Line({ from: [x0, y0 - 3], to: [x0, y0 + 3], strokeColor: INK, strokeWidth: 1.2 }).addTo(g);
    new this.scope.Path.Line({ from: [x0 + barLenPt, y0 - 3], to: [x0 + barLenPt, y0 + 3], strokeColor: INK, strokeWidth: 1.2 }).addTo(g);
    this.textItem(`${targetMM} mm`, x0 + barLenPt / 2, y0 - 5, 7.5, false, 'center').addTo(g);
    g.addTo(sg.group);
  }

  private drawDimensions(sg: SlotGroup, kind: ViewKind): void {
    if (!this.record) return;
    const slot = this.layout.slots[kind];
    const img = this.record.images.find(i => i.kind === kind);
    let lines: DimensionLine[] = [];
    if ((kind === 'obverse' || kind === 'reverse') && img?.geom) {
      lines = buildFaceDimensions(img.geom, img.w, img.h, slot.frame, this.record.measurements).lines;
    } else if (kind === 'side' && img) {
      lines = [buildSideThickness(slot.frame, this.record.measurements)];
    }
    for (const line of lines) this.drawDimension(sg, line, kind);
  }

  private drawDimension(sg: SlotGroup, line: DimensionLine, kind: ViewKind): void {
    const g = sg.group;
    new this.scope.Path.Line({
      from: [line.a.x, line.a.y], to: [line.b.x, line.b.y],
      strokeColor: DIM_COLOR, strokeWidth: DIM_WEIGHT,
    }).addTo(g);
    const dir = new this.scope.Point(line.b.x - line.a.x, line.b.y - line.a.y);
    const len = dir.length || 1;
    const unit = dir.divide(len);
    const normal = new this.scope.Point(-unit.y, unit.x);
    const tick = 3.2;
    for (const p of [line.a, line.b]) {
      const c = new this.scope.Point(p.x, p.y);
      new this.scope.Path.Line({
        from: c.subtract(unit.multiply(tick)).add(normal.multiply(tick)),
        to: c.add(unit.multiply(tick)).subtract(normal.multiply(tick)),
        strokeColor: DIM_COLOR, strokeWidth: DIM_WEIGHT,
      }).addTo(g);
    }
    if ((line.kind === 'diameter' || line.kind === 'hole') && (kind === 'obverse' || kind === 'reverse')) {
      const frame = this.layout.slots[kind].frame;
      const extY = line.kind === 'diameter' ? frame.y + frame.h : frame.y;
      for (const p of [line.a, line.b]) {
        new this.scope.Path.Line({
          from: [p.x, extY], to: [p.x, line.a.y],
          strokeColor: DIM_COLOR, strokeWidth: 0.4, opacity: 0.7,
        }).addTo(g);
      }
    }
    if (line.kind === 'thickness' && kind === 'side') {
      // 水平延长线：从侧视图上下缘向左引到厚度线
      const frame = this.layout.slots.side.frame;
      for (const p of [line.a, line.b]) {
        new this.scope.Path.Line({
          from: [frame.x, p.y], to: [p.x, p.y],
          strokeColor: DIM_COLOR, strokeWidth: 0.4, opacity: 0.7,
        }).addTo(g);
      }
    }
    const mid = new this.scope.Point((line.a.x + line.b.x) / 2, (line.a.y + line.b.y) / 2);
    if (line.kind === 'thickness') {
      // 竖线上方居中，避免标签超出 A4 右边界
      this.textItem(line.label, mid.x, line.a.y - 5, 8, false, 'center').addTo(g);
    } else {
      this.textItem(line.label, mid.x, mid.y - 4, 8, false, 'center').addTo(g);
    }
  }

  /** 规格表：通栏四列，卡尺/秤量读数 */
  private drawSpecTable(): void {
    if (!this.record) return;
    const r = this.layout.specTable;
    const rows = this.getSpecRows();
    const colW = r.w / rows.length;
    const table = new this.scope.Group();
    new this.scope.Path.Rectangle({
      point: [r.x, r.y], size: [r.w, r.h],
      fillColor: new this.scope.Color('#f7f5ee'), strokeColor: ANNOT_STROKE, strokeWidth: 0.7,
    }).addTo(table);
    rows.forEach(([label, value], i) => {
      const x = r.x + colW * i;
      if (i > 0) {
        new this.scope.Path.Line({
          from: [x, r.y], to: [x, r.y + r.h], strokeColor: ANNOT_STROKE, strokeWidth: 0.5,
        }).addTo(table);
      }
      this.textItem(label, x + colW / 2, r.y + 16, 8.5, true, 'center').addTo(table);
      this.textItem(value, x + colW / 2, r.y + 34, 10, false, 'center').addTo(table);
    });
    table.addTo(this.root);
  }

  /** 注记框：避让尺寸线包络与规格表，靠边自动折行 */
  refreshAnnotations(): void {
    if (!this.record) return;
    this.annotLayer.removeChildren();
    const a: Annotation = this.record.annotation;
    const text = [a.patinaGrade && `锈色：${a.patinaGrade}`, a.legibility && `字口：${a.legibility}`, a.note].filter(Boolean).join('　');
    if (!text) return;
    const obstacles: { x: number; y: number; w: number; h: number }[] = [this.layout.specTable];
    // 图框与图注带本身也是避让障碍，注记不得压图/压字口
    for (const kind of ['obverse', 'reverse', 'side', 'detail'] as ViewKind[]) {
      const f = this.layout.slots[kind].frame;
      obstacles.push(rect(f.x, f.y, f.w, f.h + 16));
    }
    for (const kind of ['obverse', 'reverse', 'side'] as ViewKind[]) {
      const slot = this.layout.slots[kind];
      const img = this.record.images.find(i => i.kind === kind);
      if ((kind === 'obverse' || kind === 'reverse') && img?.geom) {
        obstacles.push(...buildFaceDimensions(img.geom, img.w, img.h, slot.frame, this.record.measurements).lines.map(l => l.envelope));
      } else if (kind === 'side' && img) {
        obstacles.push(buildSideThickness(slot.frame, this.record.measurements).envelope);
      }
    }
    const size = 9;
    const lh = fontService.lineHeight(size);
    const measure = (s: string) => fontService.measure(s, size);
    // 注记锚定到左栏专属区，仅在该区内避让折行，不出页边、不压图
    const zone = this.layout.annotationZone;
    const placed = placeAnnotation(text, zone, obstacles, zone, measure, lh, 6, true);
    new this.scope.Path.Rectangle({
      point: [placed.box.x, placed.box.y], size: [placed.box.w, placed.box.h],
      fillColor: new this.scope.Color(ANNOT_BG), strokeColor: ANNOT_STROKE, strokeWidth: 0.7, radius: 3,
    }).addTo(this.annotLayer);
    placed.lines.forEach((ln, i) => {
      this.textItem(ln, placed.box.x + 6, placed.box.y + 8 + i * lh, size, false).addTo(this.annotLayer);
    });
  }

  private textItem(text: string, x: number, y: number, size: number, bold: boolean, align: 'left' | 'center' | 'right' = 'left'): paper.PointText {
    const t = new this.scope.PointText({
      point: [x, y],
      content: text,
      fontFamily: 'Noto Serif SC',
      fontWeight: bold ? '600' : '400',
      fontSize: size,
      fillColor: new this.scope.Color(INK),
      justification: align,
    });
    return t;
  }

  /** 供导出/校验使用的当前尺寸线数据 */
  getDimensionData(): Partial<Record<ViewKind, DimensionLine[]>> {
    if (!this.record) return {};
    const out: Partial<Record<ViewKind, DimensionLine[]>> = {};
    for (const kind of ['obverse', 'reverse', 'side'] as ViewKind[]) {
      const slot = this.layout.slots[kind];
      const img = this.record.images.find(i => i.kind === kind);
      if ((kind === 'obverse' || kind === 'reverse') && img?.geom) {
        out[kind] = buildFaceDimensions(img.geom, img.w, img.h, slot.frame, this.record.measurements).lines;
      } else if (kind === 'side' && img) {
        out[kind] = [buildSideThickness(slot.frame, this.record.measurements)];
      }
    }
    return out;
  }

  /** 规格表（通栏，供渲染与导出共用数据） */
  getSpecRows(): [string, string][] {
    if (!this.record) return [];
    const rows: [string, string][] = [];
    const m = this.record.measurements;
    const fmt = (v: number | null, unit: string, digits: number) =>
      v === null ? '—' : `${v.toFixed(digits)} ${unit}`;
    rows.push(['直径', fmt(m.diameter, 'mm', 1)]);
    rows.push(['穿径', fmt(m.hole, 'mm', 1)]);
    rows.push(['厚薄', fmt(m.thickness, 'mm', 1)]);
    rows.push(['重量', fmt(m.weight, 'g', 2)]);
    return rows;
  }

  /** 同步 canvas 物理像素与 CSS 尺寸（HiDPI），保证 Paper 视图变换基于真实视口 */
  syncCanvasSize(): void {
    const canvas = this.scope.view.element as HTMLCanvasElement;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (cw === 0 || ch === 0) return;
    const pw = Math.round(cw * dpr), ph = Math.round(ch * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
      this.scope.view.viewSize = new this.scope.Size(cw, ch);
    }
  }

  fitView(pad = 24): void {
    this.syncCanvasSize();
    const canvas = this.scope.view.element as HTMLCanvasElement;
    const scale = Math.min((canvas.clientWidth - pad * 2) / PAGE.w, (canvas.clientHeight - pad * 2) / PAGE.h);
    this.scope.view.zoom = Math.max(0.2, scale);
    this.scope.view.center = new this.scope.Point(PAGE.w / 2, PAGE.h / 2);
  }

  exportSVG(): string {
    return this.scope.project.exportSVG({ asString: true, bounds: 'content' }) as unknown as string;
  }

  destroy(): void {
    this.scope.project.clear();
  }
}
