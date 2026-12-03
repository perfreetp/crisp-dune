// 全局状态仓库：两侧面状态、工具、遮罩绘制、撤销重做
import type {
  BlendMode,
  BrushLayerId,
  BrushLayerParams,
  CinnabarParams,
  CinnabarSpot,
  CoinGeometry,
  SideId,
  SideState,
  ToolId,
} from './types';
import { BLEND_MODES } from './types';
import { clearCanvas, createCanvas, makeRng } from './util/canvas';
import { buildGuardMap } from './util/geometry';
import {
  applyPresetToBrushParams,
  applyPresetToCinnabar,
  getPreset,
  type PitPreset,
} from './util/presets';

type Listener = () => void;

function defaultBrushParams(kind: BrushLayerId): BrushLayerParams {
  const isGreen = kind === 'green';
  return {
    visible: true,
    opacity: isGreen ? 0.92 : 0.7,
    blend: (isGreen ? 'multiply' : 'soft-light') as BlendMode,
    thickness: isGreen ? 0.6 : 0.4,
    feather: isGreen ? 10 : 36,
    brushSize: 60,
    brushHardness: isGreen ? 0.55 : 0.35,
    colors: isGreen
      ? { base: '#3a8f5c', deep: '#1d5236', light: '#8fc9a0' }
      : { base: '#b8a074', deep: '#7d6643', light: '#e3d6b8' },
    grainScale: isGreen ? 2.2 : 3.4,
    guardStrength: 0.85,
    guardWidth: isGreen ? 26 : 34,
  };
}

function defaultCinnabarParams(): CinnabarParams {
  return {
    visible: true,
    opacity: 0.75,
    blend: 'source-over',
    guardStrength: 0.9,
    guardWidth: 22,
    color: '#b03a2e',
  };
}

function makeSideState(): SideState {
  return {
    image: null,
    imageName: '',
    geometry: null,
    masks: {
      green: createCanvas(800, 800),
      earth: createCanvas(800, 800),
    },
    green: defaultBrushParams('green'),
    earth: defaultBrushParams('earth'),
    cinnabar: defaultCinnabarParams(),
    spots: [],
  };
}

interface GuardCacheEntry {
  key: string;
  canvas: HTMLCanvasElement;
}

const UNDO_LIMIT = 20;

export class Store extends EventTarget {
  readonly sides: Record<SideId, SideState> = {
    obv: makeSideState(),
    rev: makeSideState(),
  };
  activeSide: SideId = 'obv';
  activeTool: ToolId = 'brush';
  activeLayer: BrushLayerId = 'green';
  showGeometry = true;
  /** 厚度灰度视图开关（需求 8） */
  thicknessView = false;
  presetId: string | null = null;
  /** 每次遮罩/斑块/几何变更自增，供渲染缓存判失效 */
  revision = 0;

  private guardCache: Record<SideId, { brush: GuardCacheEntry | null; cinnabar: GuardCacheEntry | null }> = {
    obv: { brush: null, cinnabar: null },
    rev: { brush: null, cinnabar: null },
  };
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private undoDepth = 0;

  private listeners = new Set<Listener>();

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(): void {
    this.revision++;
    this.listeners.forEach((fn) => fn());
    this.dispatchEvent(new CustomEvent('change'));
  }

  get side(): SideState {
    return this.sides[this.activeSide];
  }

  // ---------- 图像与几何 ----------

  async loadImage(side: SideId, file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('图像加载失败'));
        el.src = url;
      });
      const st = this.sides[side];
      st.image = img;
      st.imageName = file.name;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      st.masks.green = createCanvas(w, h);
      st.masks.earth = createCanvas(w, h);
      st.spots = [];
      this.guardCache[side] = { brush: null, cinnabar: null };
      // 默认按最小边 92% 作直径、22% 作穿径自动对齐
      const diameter = Math.min(w, h) * 0.92;
      st.geometry = {
        cx: w / 2,
        cy: h / 2,
        diameter,
        holeSize: diameter * 0.22,
        holeRotation: 0,
        rimWidth: diameter * 0.035,
        innerRimWidth: diameter * 0.022,
      };
      this.clearHistory();
      this.emit();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  updateGeometry(patch: Partial<CoinGeometry>): void {
    const g = this.side.geometry;
    if (!g) return;
    Object.assign(g, patch);
    this.guardCache[this.activeSide].brush = null;
    this.guardCache[this.activeSide].cinnabar = null;
    this.emit();
  }

  // ---------- 层参数 ----------

  updateBrushParams(layer: BrushLayerId, patch: Partial<BrushLayerParams>): void {
    Object.assign(this.side[layer], patch);
    if ('guardStrength' in patch || 'guardWidth' in patch) {
      this.guardCache[this.activeSide].brush = null;
    }
    this.emit();
  }

  updateCinnabar(patch: Partial<CinnabarParams>): void {
    Object.assign(this.side.cinnabar, patch);
    if ('guardStrength' in patch || 'guardWidth' in patch) {
      this.guardCache[this.activeSide].cinnabar = null;
    }
    this.emit();
  }

  setTool(tool: ToolId): void {
    this.activeTool = tool;
    if (tool === 'brush' || tool === 'eraser') {
      // 保持当前活动遮罩层
    }
    this.emit();
  }

  setActiveLayer(layer: BrushLayerId): void {
    this.activeLayer = layer;
    if (this.activeTool === 'addSpot') this.activeTool = 'brush';
    this.emit();
  }

  setSide(side: SideId): void {
    this.activeSide = side;
    this.emit();
  }

  toggleThicknessView(on: boolean): void {
    this.thicknessView = on;
    this.emit();
  }

  // ---------- 遮罩绘制 ----------

  /** 取（或按当前几何/收束参数重建）边界收束图，alpha 通道承载收束因子 */
  getGuardMap(side: SideId): HTMLCanvasElement | null {
    const st = this.sides[side];
    const g = st.geometry;
    if (!g || !st.image) return null;
    const layer = this.activeLayer === 'green' ? st.green : st.earth;
    const key = `${JSON.stringify(g)}|${layer.guardStrength}|${layer.guardWidth}|${st.image.naturalWidth}x${st.image.naturalHeight}`;
    const cached = this.guardCache[side].brush;
    if (cached && cached.key === key) return cached.canvas;
    const cv = buildGuardMap(
      st.image.naturalWidth,
      st.image.naturalHeight,
      g,
      layer.guardStrength,
      layer.guardWidth,
    );
    this.guardCache[side].brush = { key, canvas: cv };
    return cv;
  }

  /** 朱砂层使用自己的收束参数 */
  getCinnabarGuardMap(side: SideId): HTMLCanvasElement | null {
    const st = this.sides[side];
    const g = st.geometry;
    if (!g || !st.image) return null;
    const key = `cin|${JSON.stringify(g)}|${st.cinnabar.guardStrength}|${st.cinnabar.guardWidth}`;
    const cached = this.guardCache[side].cinnabar;
    if (cached && cached.key === key) return cached.canvas;
    const cv = buildGuardMap(
      st.image.naturalWidth,
      st.image.naturalHeight,
      g,
      st.cinnabar.guardStrength,
      st.cinnabar.guardWidth,
    );
    this.guardCache[side].cinnabar = { key, canvas: cv };
    return cv;
  }

  private stamp(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    hardness: number,
    erase: boolean,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    const grad = ctx.createRadialGradient(x, y, radius * hardness, x, y, radius);
    if (erase) {
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 笔刷触点（图像像素坐标），points 为本次拖拽的连续点列 */
  paintStroke(points: { x: number; y: number }[], erase = false): void {
    const st = this.side;
    if (!st.image || !st.geometry || points.length === 0) return;
    const layerId = this.activeLayer;
    const params = st[layerId];
    const mask = st.masks[layerId];
    const ctx = mask.getContext('2d')!;
    const r = params.brushSize / 2;

    this.pushUndo();
    if (points.length === 1) {
      this.stamp(ctx, points[0].x, points[0].y, r, params.brushHardness, erase);
    } else {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const steps = Math.max(1, Math.ceil(dist / (r * 0.28)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          this.stamp(
            ctx,
            a.x + (b.x - a.x) * t,
            a.y + (b.y - a.y) * t,
            r,
            params.brushHardness,
            erase,
          );
        }
      }
    }

    // 边界收束：遮罩 alpha *= 收束因子（需求 7）
    if (!erase) {
      const guard = this.getGuardMap(this.activeSide);
      if (guard) {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(guard, 0, 0);
        ctx.restore();
      }
    }
    this.emit();
  }

  clearMask(layer: BrushLayerId): void {
    this.pushUndo();
    clearCanvas(this.side.masks[layer]);
    this.emit();
  }

  // ---------- 朱砂斑（需求 4） ----------

  addSpot(x: number, y: number): CinnabarSpot {
    this.pushUndo();
    const g = this.side.geometry;
    const radius = g ? g.diameter * 0.05 : 40;
    const spot: CinnabarSpot = {
      id: `spot-${Date.now()}-${Math.floor(makeRng(Date.now() % 100000)() * 1e6)}`,
      x,
      y,
      radius,
      opacity: 0.75,
      scatter: 0.55,
      seed: Math.floor(makeRng((x * 131 + y * 17) % 100000)() * 1e9),
    };
    this.side.spots.push(spot);
    this.emit();
    return spot;
  }

  updateSpot(id: string, patch: Partial<CinnabarSpot>): void {
    const spot = this.side.spots.find((s) => s.id === id);
    if (!spot) return;
    Object.assign(spot, patch);
    this.emit();
  }

  removeSpot(id: string): void {
    const st = this.side;
    if (!st.spots.some((s) => s.id === id)) return;
    this.pushUndo();
    st.spots = st.spots.filter((s) => s.id !== id);
    this.emit();
  }

  // ---------- 坑口预设（需求 6） ----------

  applyPreset(presetId: string): void {
    const preset = getPreset(presetId);
    if (!preset) return;
    this.pushUndo();
    const st = this.side;
    st.green = applyPresetToBrushParams(st.green, preset.green);
    st.earth = applyPresetToBrushParams(st.earth, preset.earth);
    st.cinnabar = applyPresetToCinnabar(st.cinnabar, preset.cinnabar);
    this.presetId = presetId;
    this.guardCache[this.activeSide] = { brush: null, cinnabar: null };
    this.emit();
  }

  getActivePreset(): PitPreset | null {
    return this.presetId ? getPreset(this.presetId) ?? null : null;
  }

  // ---------- 撤销 / 重做 ----------

  private serialize(): string {
    const st = this.side;
    return JSON.stringify({
      masks: {
        green: st.masks.green.toDataURL(),
        earth: st.masks.earth.toDataURL(),
      },
      spots: st.spots,
      green: st.green,
      earth: st.earth,
      cinnabar: st.cinnabar,
    });
  }

  private async deserialize(json: string): Promise<void> {
    const st = this.side;
    const data = JSON.parse(json) as {
      masks: Record<BrushLayerId, string>;
      spots: CinnabarSpot[];
      green: BrushLayerParams;
      earth: BrushLayerParams;
      cinnabar: CinnabarParams;
    };
    for (const id of ['green', 'earth'] as BrushLayerId[]) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const cv = st.masks[id];
          cv.getContext('2d')!.clearRect(0, 0, cv.width, cv.height);
          cv.getContext('2d')!.drawImage(img, 0, 0);
          resolve();
        };
        img.src = data.masks[id];
      });
    }
    st.spots = data.spots;
    st.green = data.green;
    st.earth = data.earth;
    st.cinnabar = data.cinnabar;
    this.guardCache[this.activeSide] = { brush: null, cinnabar: null };
  }

  private pushUndo(): void {
    if (this.undoDepth > 0) return; // 重做过程中不写历史
    this.undoStack.push(this.serialize());
    if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift();
    this.redoStack = [];
  }

  private clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  async undo(): Promise<void> {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.serialize());
    this.undoDepth++;
    try {
      await this.deserialize(prev);
    } finally {
      this.undoDepth--;
      this.emit();
    }
  }

  async redo(): Promise<void> {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.serialize());
    this.undoDepth++;
    try {
      await this.deserialize(next);
    } finally {
      this.undoDepth--;
      this.emit();
    }
  }

  // ---------- 混合模式列表给 UI 用 ----------

  get blendModes() {
    return BLEND_MODES;
  }
}

export const store = new Store();
