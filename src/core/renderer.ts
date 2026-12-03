// ECharts 渲染层（双实例架构）：
//  - SceneRenderer（主图）：背景 / 角色部件 / 装饰 / 合并组 / 叠图 ghost。
//    每个顶层图层 = 一个 custom series = 一个绘制批次；series.z 按 state.order 赋值，
//    全局绘制顺序与图层面板一致。静态内容仅在结构变化 / 换帧 / 拖拽时重绘。
//  - FxRenderer（粒子叠加图）：8 个粒子层各一个 custom series，rAF 每帧只更新粒子，
//    独立画布只重绘粒子图元，避免 1200 个静态精灵每帧参与重绘。
//  - CanvasRenderStack 对外暴露与单渲染器相同的接口，供 Studio / 舞台组件使用。
import * as echarts from 'echarts';
import { COLS, ROWS } from './types';
import type { ProjectState, LayerEntry, ParticleLayer, CharacterLayer, Decoration, MergeGroup } from './types';
import { SPRITE_MAP, makeColorTileSprite, rasterizeSprite } from './sprites';
import { buildBackgroundOps, type BgOp } from './backgrounds';
import { poseForFrame, prevFrame } from './frames';
import type { ParticleSystem } from './particles';

type RItem =
  | { t: 'img'; canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number; opacity: number }
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill: string; opacity: number; gradient?: boolean; stops?: { offset: number; color: string }[] }
  | { t: 'particle'; x: number; y: number; size: number; color: string; alpha: number; shape: ParticleLayer['shape'] };

interface Holder { items: RItem[] }

function baseOption(): any {
  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: { left: 0, right: 0, top: 0, bottom: 0 },
    xAxis: { type: 'value', min: 0, max: COLS, show: false },
    yAxis: { type: 'value', min: 0, max: ROWS, inverse: true, show: false },
    series: [],
  };
}

/** 通用 custom renderItem 分发（几何/样式按 ECharts + zrender 约定） */
function renderOpItem(seriesId: string, dataIndex: number, api: any, holders: Map<string, Holder>): any {
  const holder = holders.get(seriesId);
  const item = holder?.items[dataIndex];
  if (!item) return;
  if (item.t === 'img') {
    const p0 = api.coord([item.x, item.y]);
    const p1 = api.coord([item.x + item.w, item.y + item.h]);
    return {
      type: 'image',
      // zrender Image 的几何参数在 style 上（不是 shape）；canvas 是 isImageLike 接受的图源
      style: {
        image: item.canvas,
        x: p0[0], y: p0[1],
        width: Math.max(1, p1[0] - p0[0]),
        height: Math.max(1, p1[1] - p0[1]),
        opacity: item.opacity,
      },
    };
  }
  if (item.t === 'rect') {
    const p0 = api.coord([item.x, item.y]);
    const p1 = api.coord([item.x + item.w, item.y + item.h]);
    let fill: any = item.fill;
    if (item.gradient && item.stops) {
      fill = new echarts.graphic.LinearGradient(0, 0, 0, 1, item.stops.map((s) => ({ offset: s.offset, color: s.color })));
    }
    return {
      type: 'rect',
      shape: { x: p0[0], y: p0[1], width: Math.max(0.5, p1[0] - p0[0]), height: Math.max(0.5, p1[1] - p0[1]) },
      style: { fill, opacity: item.opacity },
    };
  }
  // particle
  const c = api.coord([item.x, item.y]);
  const u0 = api.coord([0, 0]);
  const u1 = api.coord([1, 0]);
  const unit = Math.abs(u1[0] - u0[0]);
  const r = Math.max(0.8, (item.size * unit) / 2);
  if (item.shape === 'circle') {
    return { type: 'circle', shape: { cx: c[0], cy: c[1], r }, style: { fill: item.color, opacity: item.alpha } };
  }
  const side = item.shape === 'spark' ? r * 2.4 : r * 2;
  return {
    type: 'rect',
    shape: { x: c[0] - side / 2, y: c[1] - side / 2, width: side, height: side },
    style: { fill: item.color, opacity: item.alpha },
  };
}

// ================= 主场景图 =================
export class SceneRenderer {
  readonly chart: echarts.ECharts;
  private el: HTMLElement;
  private holders = new Map<string, Holder>();
  private spriteCache = new Map<string, HTMLCanvasElement>();
  private ghostCache = new Map<string, HTMLCanvasElement>();
  private resizeObs: ResizeObserver;
  private frameIds: string[] = [];
  batchCount = 0;

  constructor(el: HTMLElement) {
    this.el = el;
    this.chart = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    });
    this.chart.setOption(baseOption());
    this.applyCrisp();
    this.resizeObs = new ResizeObserver(() => { this.chart.resize(); this.applyCrisp(); });
    this.resizeObs.observe(el);
    // 主画布置于粒子叠加层之下
    const canvas = el.querySelector('canvas');
    if (canvas) { canvas.style.position = 'absolute'; canvas.style.left = '0'; canvas.style.top = '0'; canvas.style.zIndex = '1'; }
  }

  private applyCrisp() {
    const canvas = this.el.querySelector('canvas');
    const ctx = canvas?.getContext('2d');
    if (ctx) ctx.imageSmoothingEnabled = false;
  }

  spriteCanvasFor(blockId: string, tint?: string): HTMLCanvasElement {
    const key = blockId.startsWith('tile_') ? `tile:${tint ?? blockId}` : blockId;
    let cv = this.spriteCache.get(key);
    if (!cv) {
      const sprite = blockId.startsWith('tile_') && tint ? makeColorTileSprite(tint) : SPRITE_MAP[blockId];
      if (!sprite) return document.createElement('canvas');
      cv = rasterizeSprite(sprite, 1);
      this.spriteCache.set(key, cv);
    }
    return cv;
  }

  private ghostCanvasFor(spriteId: string): HTMLCanvasElement {
    let cv = this.ghostCache.get(spriteId);
    if (cv) return cv;
    const sp = SPRITE_MAP[spriteId];
    const w = Math.max(...sp.map.map((r) => r.length));
    const h = sp.map.length;
    cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d')!;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < sp.map[y].length; x++) {
        const ch = sp.map[y][x];
        if (ch === '.' || ch === ' ') continue;
        if (!sp.colors[ch]) continue;
        ctx.fillStyle = '#8ff0e0';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    this.ghostCache.set(spriteId, cv);
    return cv;
  }

  private zFor(index: number): number { return 20000 - index; }

  private decoItem(d: Decoration, opacity = 1): RItem {
    const sp = d.blockId.startsWith('tile_') && d.tint ? makeColorTileSprite(d.tint) : SPRITE_MAP[d.blockId];
    const w = sp ? Math.max(...sp.map.map((r) => r.length)) : 8;
    const h = sp ? sp.map.length : 8;
    return { t: 'img', canvas: this.spriteCanvasFor(d.blockId, d.tint), x: d.x, y: d.y, w, h, opacity };
  }

  private charItem(c: CharacterLayer, frame: number, ghost = false): RItem {
    const pose = poseForFrame(frame)[c.id as keyof ReturnType<typeof poseForFrame>] ?? { dx: 0, dy: 0 };
    const sp = SPRITE_MAP[c.spriteId];
    const w = sp ? Math.max(...sp.map.map((r) => r.length)) : 10;
    const h = sp ? sp.map.length : 10;
    return {
      t: 'img',
      canvas: ghost ? this.ghostCanvasFor(c.spriteId) : this.spriteCanvasFor(c.spriteId),
      x: c.offsetX + pose.dx,
      y: c.offsetY + pose.dy,
      w, h,
      opacity: ghost ? 0.55 : c.opacity,
    };
  }

  private bgItems(layer: Extract<LayerEntry, { kind: 'background' }>): RItem[] {
    return buildBackgroundOps(layer.bg).map((op: BgOp): RItem => op.kind === 'gradient'
      ? { t: 'rect', x: op.x, y: op.y, w: op.w, h: op.h, fill: '#000', opacity: op.opacity ?? 1, gradient: true, stops: op.stops }
      : { t: 'rect', x: op.x, y: op.y, w: op.w, h: op.h, fill: op.fill ?? '#fff', opacity: op.opacity ?? 1 });
  }

  private makeSeries(id: string, z: number, items: RItem[]): any {
    this.holders.set(id, { items });
    return {
      id, type: 'custom', coordinateSystem: 'cartesian2d', xAxisIndex: 0, yAxisIndex: 0,
      z, animation: false, silent: true,
      data: items.map(() => [0, 0]),
      renderItem: (params: any, api: any) => renderOpItem(id, params.dataIndex, api, this.holders),
    };
  }

  /** 全量重建（结构变化：增删/排序/合并/切换场景）；粒子层不在主图渲染 */
  renderAll(state: ProjectState) {
    const series: any[] = [];
    this.frameIds = [];
    let count = 0;
    state.order.forEach((id, index) => {
      const entry = state.layers[id];
      if (!entry || !entry.visible || entry.kind === 'particle') return;
      const z = this.zFor(index);
      count++;
      if (entry.kind === 'background') series.push(this.makeSeries(id, z, this.bgItems(entry)));
      else if (entry.kind === 'character') {
        this.frameIds.push(id);
        series.push(this.makeSeries(id, z, [this.charItem(entry, state.currentFrame)]));
      } else if (entry.kind === 'deco') {
        const d = state.decorations[entry.decorationId];
        if (d) series.push(this.makeSeries(id, z, [this.decoItem(d, entry.opacity)]));
      } else if (entry.kind === 'group') {
        const g = state.groups[entry.id] as MergeGroup | undefined;
        const items: RItem[] = [];
        if (g) for (const mid of g.memberLayerIds) {
          const ml = state.layers[mid] as Extract<LayerEntry, { kind: 'deco' }> | undefined;
          const d = ml && state.decorations[ml.decorationId];
          if (d) items.push(this.decoItem(d, entry.opacity));
        }
        series.push(this.makeSeries(id, z, items));
      }
    });

    // 叠上一格：角色部件青色洋葱皮 ghost（z 略低于对应部件）
    if (state.overlayPrev) {
      const pf = prevFrame(state.currentFrame);
      for (const id of state.order) {
        const entry = state.layers[id];
        if (entry?.kind !== 'character' || !entry.visible) continue;
        const idx = state.order.indexOf(id);
        const gid = `ghost_${id}`;
        this.frameIds.push(gid);
        series.push(this.makeSeries(gid, this.zFor(idx) - 0.5, [this.charItem(entry, pf, true)]));
      }
    }

    this.batchCount = count;
    this.chart.setOption({ ...baseOption(), series } as any, { notMerge: true });
    this.applyCrisp();
  }

  refreshFrame(state: ProjectState) {
    const updates: any[] = [];
    for (const id of this.frameIds) {
      if (id.startsWith('ghost_')) {
        const cid = id.replace('ghost_', '');
        const entry = state.layers[cid] as CharacterLayer | undefined;
        if (entry) this.holders.set(id, { items: [this.charItem(entry, prevFrame(state.currentFrame), true)] });
      } else {
        const entry = state.layers[id] as CharacterLayer | undefined;
        if (entry) this.holders.set(id, { items: [this.charItem(entry, state.currentFrame)] });
      }
      updates.push({ id, data: [[0, 0]] });
    }
    if (updates.length) this.chart.setOption({ series: updates } as any);
  }

  refreshDeco(state: ProjectState, decoId: string) {
    const standaloneId = `lyr_${decoId}`;
    let seriesId: string | null = null;
    if (state.order.includes(standaloneId)) seriesId = standaloneId;
    else {
      for (const gid of Object.keys(state.groups)) {
        if (state.groups[gid].memberLayerIds.includes(standaloneId)) { seriesId = gid; break; }
      }
    }
    if (!seriesId) return;
    const entry = state.layers[seriesId];
    if (!entry) return;
    if (entry.kind === 'deco') {
      const d = state.decorations[entry.decorationId];
      if (d) this.holders.set(seriesId, { items: [this.decoItem(d, entry.opacity)] });
    } else if (entry.kind === 'group') {
      const g = state.groups[seriesId];
      const items: RItem[] = [];
      for (const mid of g.memberLayerIds) {
        const ml = state.layers[mid] as Extract<LayerEntry, { kind: 'deco' }> | undefined;
        const d = ml && state.decorations[ml.decorationId];
        if (d) items.push(this.decoItem(d, entry.opacity));
      }
      this.holders.set(seriesId, { items });
    }
    this.chart.setOption({ series: [{ id: seriesId, data: this.holders.get(seriesId)!.items.map(() => [0, 0]) }] } as any);
  }

  clientToCell(clientX: number, clientY: number): [number, number] {
    const rect = this.el.getBoundingClientRect();
    const out = this.chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [clientX - rect.left, clientY - rect.top]);
    if (!out) return [0, 0];
    return [out[0] as number, out[1] as number];
  }

  pick(clientX: number, clientY: number, state: ProjectState): { layerId: string; decoId?: string } | null {
    const [cx, cy] = this.clientToCell(clientX, clientY);
    for (const id of state.order) {
      const entry = state.layers[id];
      if (!entry || !entry.visible || entry.kind === 'particle') continue;
      const hit = this.hitEntry(entry, state, cx, cy);
      if (hit) return hit;
    }
    return null;
  }

  private hitEntry(entry: LayerEntry, state: ProjectState, x: number, y: number): { layerId: string; decoId?: string } | null {
    const pad = 1.5;
    const inRect = (rx: number, ry: number, rw: number, rh: number) =>
      x >= rx - pad && x <= rx + rw + pad && y >= ry - pad && y <= ry + rh + pad;
    if (entry.kind === 'deco') {
      const d = state.decorations[entry.decorationId];
      if (!d) return null;
      const sp = d.blockId.startsWith('tile_') && d.tint ? makeColorTileSprite(d.tint) : SPRITE_MAP[d.blockId];
      const w = sp ? Math.max(...sp.map.map((r) => r.length)) : 8;
      const h = sp ? sp.map.length : 8;
      return inRect(d.x, d.y, w, h) ? { layerId: entry.id, decoId: d.id } : null;
    }
    if (entry.kind === 'group') {
      const g = state.groups[entry.id];
      if (!g) return null;
      for (const mid of g.memberLayerIds) {
        const ml = state.layers[mid] as Extract<LayerEntry, { kind: 'deco' }> | undefined;
        const d = ml && state.decorations[ml.decorationId];
        if (!d) continue;
        const sp = SPRITE_MAP[d.blockId];
        const w = sp ? Math.max(...sp.map.map((r) => r.length)) : 8;
        const h = sp ? sp.map.length : 8;
        if (inRect(d.x, d.y, w, h)) return { layerId: entry.id, decoId: d.id };
      }
      return null;
    }
    if (entry.kind === 'character') {
      const pose = poseForFrame(state.currentFrame)[entry.id as keyof ReturnType<typeof poseForFrame>] ?? { dx: 0, dy: 0 };
      const sp = SPRITE_MAP[entry.spriteId];
      const w = sp ? Math.max(...sp.map.map((r) => r.length)) : 10;
      const h = sp ? sp.map.length : 10;
      return inRect(entry.offsetX + pose.dx, entry.offsetY + pose.dy, w, h) ? { layerId: entry.id } : null;
    }
    return null;
  }

  dispose() { this.resizeObs.disconnect(); this.chart.dispose(); }
}

// ================= 粒子叠加图 =================
export class FxRenderer {
  readonly chart: echarts.ECharts;
  private el: HTMLElement;
  private particleSys: ParticleSystem;
  private getParticleLayers: () => ParticleLayer[];
  private onStats?: (fps: number, particles: number) => void;
  private getLogicalBatches: () => number;
  private holders = new Map<string, Holder>();
  private resizeObs: ResizeObserver;
  private raf = 0;
  private lastTs = 0;
  private frames = 0;
  private statTs = 0;
  private fxIds: string[] = [];
  private disposed = false;
  fps = 0;

  constructor(
    el: HTMLElement,
    particleSys: ParticleSystem,
    getParticleLayers: () => ParticleLayer[],
    onStats?: (fps: number, particles: number) => void,
    getLogicalBatches: () => number = () => 0,
  ) {
    this.el = el;
    this.particleSys = particleSys;
    this.getParticleLayers = getParticleLayers;
    this.onStats = onStats;
    this.getLogicalBatches = getLogicalBatches;
    this.chart = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    });
    this.chart.setOption(baseOption());
    this.resizeObs = new ResizeObserver(() => this.chart.resize());
    this.resizeObs.observe(el);
  }

  private fxItems(layer: ParticleLayer): RItem[] {
    return this.particleSys.get(layer.id).map((p): RItem => ({
      t: 'particle', x: p.x, y: p.y, size: p.size, color: p.color, alpha: p.alpha * layer.opacity, shape: layer.shape,
    }));
  }

  private makeFxSeries(id: string, z: number, items: RItem[]): any {
    this.holders.set(id, { items });
    return {
      id, type: 'custom', coordinateSystem: 'cartesian2d', xAxisIndex: 0, yAxisIndex: 0,
      z, animation: false, silent: true,
      data: items.map(() => [0, 0]),
      renderItem: (params: any, api: any) => renderOpItem(id, params.dataIndex, api, this.holders),
    };
  }

  renderAll(state: ProjectState) {
    if (this.disposed) return;
    const series: any[] = [];
    this.fxIds = [];
    state.order.forEach((id, index) => {
      const entry = state.layers[id];
      if (!entry || !entry.visible || entry.kind !== 'particle') return;
      this.fxIds.push(id);
      series.push(this.makeFxSeries(id, 20000 - index, this.fxItems(entry)));
    });
    this.chart.setOption({ ...baseOption(), series } as any, { notMerge: true });
  }

  start() {
    this.lastTs = performance.now();
    this.statTs = this.lastTs;
    const loop = (now: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.lastTs) / 1000 || 0.016);
      this.lastTs = now;
      const layers = this.getParticleLayers().filter((l) => l.visible);
      this.particleSys.update(dt, layers);
      this.flushFx();
      this.frames++;
      if (now - this.statTs >= 500) {
        this.fps = Math.round((this.frames * 1000) / (now - this.statTs));
        this.frames = 0;
        this.statTs = now;
        this.onStats?.(this.fps, this.particleSys.totalParticles(this.getParticleLayers()));
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  private flushFx() {
    if (!this.fxIds.length) return;
    const updates: any[] = [];
    for (const id of this.fxIds) {
      const layer = this.getParticleLayers().find((l) => l.id === id);
      if (!layer) continue;
      const items = this.fxItems(layer);
      this.holders.set(id, { items });
      updates.push({ id, data: items.map(() => [0, 0]) });
    }
    if (updates.length) this.chart.setOption({ series: updates } as any);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.chart.dispose();
  }
}

// ================= 渲染栈（对 Studio/舞台暴露单一接口） =================
export class CanvasRenderStack {
  readonly main: SceneRenderer;
  readonly fx: FxRenderer;
  private logicalBatches = 0;
  constructor(
    host: HTMLElement,
    fxHost: HTMLElement,
    particleSys: ParticleSystem,
    getParticleLayers: () => ParticleLayer[],
    onStats?: (fps: number, batches: number, particles: number) => void,
  ) {
    this.main = new SceneRenderer(host);
    this.fx = new FxRenderer(
      fxHost, particleSys, getParticleLayers,
      (fps, particles) => onStats?.(fps, this.logicalBatches, particles),
      () => this.logicalBatches,
    );
  }
  renderAll(state: ProjectState) {
    this.logicalBatches = state.order.filter((id) => state.layers[id]?.visible).length;
    this.main.renderAll(state);
    this.fx.renderAll(state);
  }
  refreshFrame(state: ProjectState) { this.main.refreshFrame(state); }
  refreshDeco(state: ProjectState, decoId: string) { this.main.refreshDeco(state, decoId); }
  clientToCell(x: number, y: number): [number, number] { return this.main.clientToCell(x, y); }
  pick(x: number, y: number, state: ProjectState) { return this.main.pick(x, y, state); }
  start() { this.fx.start(); }
  get batchCount(): number { return this.logicalBatches; }
  get fps(): number { return this.fx.fps; }
  dispose() { this.main.dispose(); this.fx.dispose(); }
}
