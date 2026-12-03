import type { CellStat, DangerLevel, SweepParams, WorkPoint, WorkPointEval } from './types.js';
import { DEFAULT_PARAMS } from './types.js';
import type { ProgressMsg, ResultMsg } from './worker/sweep.worker.js';

/**
 * 全局状态:参数、扫掠结果、作业点、选中项。
 * 通过 EventTarget 广播变化,各 Web Component 订阅。
 */
export type StoreEvent =
  | 'params-changed'   // 参数被修改(尚未重算)
  | 'compute-started'
  | 'compute-progress'
  | 'cells-changed'    // 扫掠结果更新
  | 'points-changed'   // 作业点清单变化
  | 'selection-changed'
  | 'slice-changed';   // 高度切片变化

export class Store extends EventTarget {
  params: SweepParams = { ...DEFAULT_PARAMS };

  /** worker 返回的原始栅格(key: "ix,iy,iz") */
  cells = new Map<string, CellStat>();
  computing = false;
  progress = 0;
  lastStats: { sampleCount: number; elapsedMs: number } | null = null;

  /** 高度切片(米,世界坐标) */
  sliceMin = -Infinity;
  sliceMax = Infinity;

  points: WorkPoint[] = [];
  selectedPointId: string | null = null;

  private worker: Worker;
  private jobId = 0;
  private recomputeTimer: number | null = null;

  constructor() {
    super();
    this.worker = new Worker(new URL('./worker/sweep.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<ProgressMsg | ResultMsg>) => {
      const msg = ev.data;
      if (msg.jobId !== this.jobId) return; // 过期任务
      if (msg.type === 'progress') {
        this.progress = msg.ratio;
        this.emit('compute-progress');
      } else if (msg.type === 'result') {
        this.computing = false;
        this.progress = 1;
        this.cells = new Map(msg.cells.map((c) => [`${c.ix},${c.iy},${c.iz}`, c]));
        this.lastStats = { sampleCount: msg.sampleCount, elapsedMs: msg.elapsedMs };
        this.emit('cells-changed');
      }
    };
  }

  private emit(type: StoreEvent) {
    this.dispatchEvent(new Event(type));
  }

  on(type: StoreEvent, cb: () => void) {
    this.addEventListener(type, cb);
  }

  /** 修改参数并调度重算(防抖) */
  updateParams(patch: Partial<SweepParams>) {
    Object.assign(this.params, patch);
    this.emit('params-changed');
    if (this.recomputeTimer !== null) window.clearTimeout(this.recomputeTimer);
    this.recomputeTimer = window.setTimeout(() => this.recompute(), 350);
  }

  recompute() {
    this.jobId++;
    this.computing = true;
    this.progress = 0;
    this.emit('compute-started');
    this.worker.postMessage({ type: 'compute', jobId: this.jobId, params: this.params });
  }

  setSlice(min: number, max: number) {
    this.sliceMin = min;
    this.sliceMax = max;
    this.emit('slice-changed');
  }

  // ---- 作业点 ----

  setPoints(points: WorkPoint[]) {
    this.points = points;
    if (this.selectedPointId && !points.some((p) => p.id === this.selectedPointId)) {
      this.selectedPointId = null;
    }
    this.emit('points-changed');
    this.emit('selection-changed');
  }

  addPoint(p: WorkPoint) {
    this.points = [...this.points, p];
    this.emit('points-changed');
  }

  removePoint(id: string) {
    this.points = this.points.filter((p) => p.id !== id);
    if (this.selectedPointId === id) this.selectedPointId = null;
    this.emit('points-changed');
    this.emit('selection-changed');
  }

  selectPoint(id: string | null) {
    this.selectedPointId = id;
    this.emit('selection-changed');
  }

  // ---- 查询 ----

  cellKey(ix: number, iy: number, iz: number) {
    return `${ix},${iy},${iz}`;
  }

  /** 评估单个作业点落在哪个栅格、危险等级如何 */
  evalPoint(p: WorkPoint): WorkPointEval {
    const { cellSize, zBinSize } = this.params;
    const ix = Math.floor(p.x / cellSize);
    const iy = Math.floor(p.y / cellSize);
    const iz = Math.floor(p.z / zBinSize);
    const cell = this.cells.get(this.cellKey(ix, iy, iz));
    if (!cell) {
      return { point: p, reachable: false, level: null, cell: null, singularConfig: null, minManip: null };
    }
    return {
      point: p,
      reachable: true,
      level: cell.level,
      cell: { ix, iy, iz },
      singularConfig: cell.singularConfig,
      minManip: cell.minManip,
    };
  }

  evalAllPoints(): WorkPointEval[] {
    return this.points.map((p) => this.evalPoint(p));
  }

  /** 当前切片内、(可选)某平面单元的聚合视图 */
  aggregatedCells(): Map<string, { ix: number; iy: number; level: DangerLevel; minManip: number; count: number; zLo: number; zHi: number }> {
    const out = new Map<string, { ix: number; iy: number; level: DangerLevel; minManip: number; count: number; zLo: number; zHi: number }>();
    const { zBinSize } = this.params;
    for (const c of this.cells.values()) {
      const zLo = c.iz * zBinSize;
      const zHi = zLo + zBinSize;
      if (zHi < this.sliceMin || zLo > this.sliceMax) continue;
      const key = `${c.ix},${c.iy}`;
      const agg = out.get(key);
      if (!agg) {
        out.set(key, { ix: c.ix, iy: c.iy, level: c.level, minManip: c.minManip, count: c.count, zLo, zHi });
      } else {
        agg.count += c.count;
        if (c.level > agg.level) agg.level = c.level;
        if (c.minManip < agg.minManip) agg.minManip = c.minManip;
        if (zLo < agg.zLo) agg.zLo = zLo;
        if (zHi > agg.zHi) agg.zHi = zHi;
      }
    }
    return out;
  }
}

export const store = new Store();
