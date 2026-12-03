// 画布编辑器：Fabric.js 承载底图 + 自定义锈层对象 + 几何参考线 + 笔刷/朱砂交互
import { FabricObject, StaticCanvas } from 'fabric';
import type { CinnabarSpot, SideId, ToolId } from '../types';
import { store } from '../store';
import { renderEngine } from './renderer';
import { drawGeometryOverlay } from '../util/geometry';
import { createCanvas } from '../util/canvas';

/** 自定义 Fabric 对象：每帧把最新锈层合成结果绘制到画布 */
class RustOverlay extends FabricObject {
  private source: HTMLCanvasElement | null = null;
  private mode: 'color' | 'thickness' = 'color';

  override get type(): string {
    return 'rustOverlay';
  }

  setSource(cv: HTMLCanvasElement | null, mode: 'color' | 'thickness'): void {
    this.source = cv;
    this.mode = mode;
    this.dirty = true;
    this.canvas?.requestRenderAll();
  }

  override render(ctx: CanvasRenderingContext2D): void {
    if (!this.source || !this.canvas) return;
    const v = this.canvas.viewportTransform;
    ctx.save();
    ctx.setTransform(v[0], v[1], v[2], v[3], v[4], v[5]);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.source, 0, 0);
    ctx.restore();
  }

  override toObject(): Record<string, unknown> {
    return { ...super.toObject(), type: this.type };
  }
}

/** 几何参考线对象 */
class GeometryOverlay extends FabricObject {
  sideId: SideId = 'obv';

  override get type(): string {
    return 'geometryOverlay';
  }

  override render(ctx: CanvasRenderingContext2D): void {
    if (!this.canvas) return;
    const st = store.sides[this.sideId];
    if (!st.geometry || !store.showGeometry) return;
    const v = this.canvas.viewportTransform;
    ctx.save();
    ctx.setTransform(v[0], v[1], v[2], v[3], v[4], v[5]);
    drawGeometryOverlay(ctx, st.geometry, 1);
    ctx.restore();
  }

  override toObject(): Record<string, unknown> {
    return { ...super.toObject(), type: this.type };
  }
}

/** 朱砂斑选中框 / 笔刷圈反馈对象 */
class FeedbackOverlay extends FabricObject {
  sideId: SideId = 'obv';
  brushPos: { x: number; y: number; r: number } | null = null;
  spotHover: string | null = null;

  override get type(): string {
    return 'feedbackOverlay';
  }

  override render(ctx: CanvasRenderingContext2D): void {
    if (!this.canvas) return;
    const v = this.canvas.viewportTransform;
    ctx.save();
    ctx.setTransform(v[0], v[1], v[2], v[3], v[4], v[5]);
    const st = store.sides[this.sideId];

    if (this.brushPos && (store.activeTool === 'brush' || store.activeTool === 'eraser')) {
      const p = this.brushPos;
      ctx.strokeStyle = store.activeTool === 'eraser' ? 'rgba(255,120,120,0.95)' : 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 1.5 / (v[0] || 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 朱砂斑轮廓
    if (st.geometry) {
      for (const spot of st.spots) {
        const selected = spot.id === this.spotHover;
        ctx.strokeStyle = selected ? 'rgba(255,210,90,0.95)' : 'rgba(255,170,120,0.5)';
        ctx.lineWidth = (selected ? 2 : 1) / (v[0] || 1);
        ctx.setLineDash([6 / (v[0] || 1), 4 / (v[0] || 1)]);
        ctx.beginPath();
        ctx.arc(spot.x, spot.y, spot.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        if (selected) {
          ctx.fillStyle = 'rgba(255,210,90,0.95)';
          ctx.beginPath();
          ctx.arc(spot.x, spot.y, 3 / (v[0] || 1), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  override toObject(): Record<string, unknown> {
    return { ...super.toObject(), type: this.type };
  }
}

export class EditorCanvas {
  readonly el: HTMLCanvasElement;
  private fabric: StaticCanvas;
  private rustOverlay: RustOverlay;
  private geoOverlay: GeometryOverlay;
  private feedback: FeedbackOverlay;
  private sideId: SideId;
  private painting = false;
  private lastPoint: { x: number; y: number } | null = null;
  private dragSpot: { id: string; dx: number; dy: number } | null = null;
  private compositeBuf: HTMLCanvasElement;
  private unsubscribe: () => void;
  private disposed = false;

  constructor(sideId: SideId) {
    this.sideId = sideId;
    this.el = document.createElement('canvas');
    this.el.className = 'editor-canvas';
    this.fabric = new StaticCanvas(this.el, {
      backgroundColor: '#1b1d22',
      renderOnAddRemove: false,
      enableRetinaScaling: true,
    });
    this.compositeBuf = createCanvas(800, 800);
    this.rustOverlay = new RustOverlay({ selectable: false, evented: false, excludeFromExport: true });
    this.geoOverlay = new GeometryOverlay({ selectable: false, evented: false, excludeFromExport: true });
    this.geoOverlay.sideId = sideId;
    this.feedback = new FeedbackOverlay({ selectable: false, evented: false, excludeFromExport: true });
    this.feedback.sideId = sideId;
    this.fabric.add(this.rustOverlay, this.geoOverlay, this.feedback);

    this.bindEvents();
    this.unsubscribe = store.subscribe(() => this.onStoreChange());
    this.onStoreChange();
  }

  // ---------- 坐标换算 ----------

  private toImageCoords(ev: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.el.getBoundingClientRect();
    const v = this.fabric.viewportTransform!;
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    return {
      x: (px - v[4]) / v[0],
      y: (py - v[5]) / v[3],
    };
  }

  private findSpot(x: number, y: number): CinnabarSpot | null {
    const st = store.sides[this.sideId];
    for (let i = st.spots.length - 1; i >= 0; i--) {
      const s = st.spots[i];
      if (Math.hypot(x - s.x, y - s.y) <= Math.max(s.radius, 14)) return s;
    }
    return null;
  }

  // ---------- 事件 ----------

  private bindEvents(): void {
    const el = this.el;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('dblclick', this.onDblClick);
  }

  private onPointerDown = (ev: PointerEvent): void => {
    if (store.activeSide !== this.sideId) store.setSide(this.sideId);
    el_focus(this.el);
    const p = this.toImageCoords(ev);
    const tool: ToolId = store.activeTool;

    if (tool === 'addSpot') {
      const spot = store.addSpot(p.x, p.y);
      this.feedback.spotHover = spot.id;
      return;
    }

    const spot = this.findSpot(p.x, p.y);
    if (spot && (tool === 'select' || ev.button === 2)) {
      this.dragSpot = { id: spot.id, dx: p.x - spot.x, dy: p.y - spot.y };
      this.feedback.spotHover = spot.id;
      this.fabric.requestRenderAll();
      return;
    }

    if (tool === 'brush' || tool === 'eraser') {
      this.painting = true;
      this.lastPoint = p;
      store.paintStroke([p], tool === 'eraser');
      try {
        this.el.setPointerCapture?.(ev.pointerId);
      } catch {
        /* 元素脱离文档时捕获可能失败，忽略 */
      }
    }
  };

  private onPointerMove = (ev: PointerEvent): void => {
    const p = this.toImageCoords(ev);

    if (this.dragSpot) {
      store.updateSpot(this.dragSpot.id, {
        x: p.x - this.dragSpot.dx,
        y: p.y - this.dragSpot.dy,
      });
      return;
    }

    if (this.painting && (store.activeTool === 'brush' || store.activeTool === 'eraser') && this.lastPoint) {
      store.paintStroke([this.lastPoint, p], store.activeTool === 'eraser');
      this.lastPoint = p;
      return;
    }

    const st = store.sides[this.sideId];
    const params = st[store.activeLayer];
    this.feedback.brushPos = { x: p.x, y: p.y, r: params.brushSize / 2 };
    const spot = this.findSpot(p.x, p.y);
    this.feedback.spotHover = spot?.id ?? null;
    this.el.style.cursor = spot ? 'move' : store.activeTool === 'addSpot' ? 'crosshair' : store.activeTool === 'eraser' ? 'cell' : 'crosshair';
    this.fabric.requestRenderAll();
  };

  private onPointerUp = (): void => {
    this.painting = false;
    this.dragSpot = null;
    this.lastPoint = null;
  };

  private onPointerLeave = (): void => {
    this.feedback.brushPos = null;
    this.fabric.requestRenderAll();
  };

  private onWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    const rect = this.el.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    const factor = ev.deltaY < 0 ? 1.12 : 1 / 1.12;
    const v = this.fabric.viewportTransform!;
    // 以鼠标为锚点缩放
    const newScale = Math.min(8, Math.max(0.1, v[0] * factor));
    const real = newScale / v[0];
    v[4] = px - (px - v[4]) * real;
    v[5] = py - (py - v[5]) * real;
    v[0] = v[3] = newScale;
    this.fabric.setViewportTransform(v);
    this.fabric.requestRenderAll();
  };

  private onDblClick = (ev: MouseEvent): void => {
    const p = this.toImageCoords(ev as unknown as WheelEvent);
    const spot = this.findSpot(p.x, p.y);
    if (spot) store.removeSpot(spot.id);
  };

  /** 适配容器 */
  fitToContainer(): void {
    if (this.disposed) return;
    const st = store.sides[this.sideId];
    const parent = this.el.parentElement;
    if (!parent) return;
    const cw = parent.clientWidth;
    const ch = parent.clientHeight;
    this.fabric.setDimensions({ width: cw, height: ch });
    if (st.image) {
      const scale = Math.min(cw / st.image.naturalWidth, ch / st.image.naturalHeight) * 0.96;
      const tx = (cw - st.image.naturalWidth * scale) / 2;
      const ty = (ch - st.image.naturalHeight * scale) / 2;
      this.fabric.setViewportTransform([scale, 0, 0, scale, tx, ty]);
    } else {
      this.fabric.setViewportTransform([1, 0, 0, 1, 0, 0]);
    }
    this.fabric.requestRenderAll();
  }

  // ---------- 状态 -> 重绘 ----------

  private onStoreChange(): void {
    if (this.disposed) return;    const st = store.sides[this.sideId];
    if (st.image && (this.compositeBuf.width !== st.image.naturalWidth || this.compositeBuf.height !== st.image.naturalHeight)) {
      this.compositeBuf = createCanvas(st.image.naturalWidth, st.image.naturalHeight);
      this.fitToContainer();
    }

    const cv = this.buildComposite();
    this.rustOverlay.setSource(cv, store.thicknessView ? 'thickness' : 'color');
    this.fabric.requestRenderAll();
  }

  /** 全分辨率合成底图 + 锈层（或厚度灰度） */
  private buildComposite(): HTMLCanvasElement | null {
    const st = store.sides[this.sideId];
    if (!st.image) return null;
    const buf = this.compositeBuf;
    const ctx = buf.getContext('2d')!;
    ctx.clearRect(0, 0, buf.width, buf.height);
    ctx.drawImage(st.image, 0, 0);

    const guard = store.getCinnabarGuardMap(this.sideId);
    if (store.thicknessView) {
      const t = renderEngine.getLayerCanvas(st, this.sideId, 'thickness', guard, store.revision);
      if (t) ctx.drawImage(t, 0, 0);
    } else {
      renderEngine.composite(ctx, st, this.sideId, 'color', guard, store.revision);
    }
    return buf;
  }

  getStats() {
    const st = store.sides[this.sideId];
    if (!st.image) return [];
    return renderEngine.getStats(st, this.sideId, store.getCinnabarGuardMap(this.sideId), store.revision);
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
    this.el.removeEventListener('pointerdown', this.onPointerDown);
    this.el.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.el.removeEventListener('pointerleave', this.onPointerLeave);
    this.el.removeEventListener('wheel', this.onWheel);
    this.el.removeEventListener('dblclick', this.onDblClick);
    this.fabric.dispose();
  }
}

function el_focus(el: HTMLElement): void {
  el.tabIndex = el.tabIndex < 0 ? 0 : el.tabIndex;
  el.focus({ preventScroll: true });
}
