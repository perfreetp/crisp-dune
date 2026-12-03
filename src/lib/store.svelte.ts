/**
 * 全局状态仓库（Svelte 5 runes）。
 * 纯数据与业务操作；PlayCanvas 场景每帧把计算结果写回这里，
 * 组件通过响应式状态自动刷新。
 */
import type {
  BasketConfig,
  BladeModel,
  CollisionResult,
  CraneConfig,
  LiftPoint,
  PickResult,
  PointType,
  Scheme,
  Vec3,
} from './types';
import { createSampleBlade } from './sampleBlade';
import { isAngleInvalid } from './crane';
import { uid } from './id';

/**
 * 深拷贝方案。Svelte 5 的 $state 返回 Proxy，structuredClone 无法克隆，
 * 而 Scheme 只含可序列化数据（数字/字符串/布尔/数组/普通对象），用 JSON 最稳妥，
 * 同时保证切换方案时与响应式代理完全隔离。
 */
function cloneScheme(s: Scheme): Scheme {
  return JSON.parse(JSON.stringify(s)) as Scheme;
}

export const DEFAULT_CRANE: CraneConfig = {
  baseX: 18,
  baseY: -14,
  mastHeight: 14,
  jibLength: 26,
  jibAngle: 45,
  minSlingAngle: 20,
  maxSlingAngle: 60,
};

export const DEFAULT_BASKET: BasketConfig = {
  station: 30,
  height: -3.2,
  reach: 3.4,
  length: 6,
  width: 1.6,
  guardHeight: 1.1,
};

function defaultScheme(): Scheme {
  return {
    id: uid('scheme'),
    name: '方案 A（初始）',
    rotorLocked: true,
    rotorAzimuth: 0,
    crane: { ...DEFAULT_CRANE },
    basket: { ...DEFAULT_BASKET },
    points: [],
    updatedAt: Date.now(),
  };
}

class AppStore {
  blade = $state<BladeModel>(createSampleBlade());
  scheme = $state<Scheme>(defaultScheme());
  /** 已保存的方案库（用于对比切换） */
  schemes = $state<Scheme[]>([]);
  activeSchemeId = $state<string | null>(null);
  selectedPointId = $state<string | null>(null);
  hoverPick = $state<PickResult | null>(null);
  collision = $state<CollisionResult>({ contacts: [], equipmentBoxes: [] });
  /** 吊篮与叶片实时间隙（米） */
  basketGap = $state<number>(0);
  /** 操作日志 */
  log = $state<string[]>([]);
  /** 场景请求视角跳转的分段 id（引擎监听） */
  focusRequest = $state<{ segmentId: string; nonce: number } | null>(null);

  pushLog(msg: string): void {
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    this.log = [`[${time}] ${msg}`, ...this.log].slice(0, 50);
  }

  loadBlade(model: BladeModel): void {
    this.blade = model;
    this.scheme.points = [];
    this.selectedPointId = null;
    this.collision = { contacts: [], equipmentBoxes: [] };
    this.pushLog(`已导入叶片模型「${model.name}」，${model.segments.length} 个分段`);
  }

  addPoint(type: PointType, pick: PickResult): LiftPoint {
    const seq = this.scheme.points.length + 1;
    const nameMap: Record<PointType, string> = { main: '主吊点', aux: '辅吊点', guide: '导向点' };
    const point: LiftPoint = {
      id: uid('pt'),
      name: `${nameMap[type]} ${seq}`,
      type,
      position: [...pick.point] as Vec3,
      station: pick.station,
      surface: pick.surface,
    };
    this.scheme.points = [...this.scheme.points, point];
    this.selectedPointId = point.id;
    this.pushLog(
      `添加${nameMap[type]}：r=${pick.station.toFixed(2)} m，吸附到${pick.surface === 'spar' ? '主梁' : '蒙皮'}`,
    );
    return point;
  }

  updatePoint(id: string, pick: PickResult): void {
    const p = this.scheme.points.find((x) => x.id === id);
    if (!p) return;
    p.position = [...pick.point] as Vec3;
    p.station = pick.station;
    p.surface = pick.surface;
  }

  removePoint(id: string): void {
    this.scheme.points = this.scheme.points.filter((p) => p.id !== id);
    if (this.selectedPointId === id) this.selectedPointId = null;
    this.pushLog('删除吊点');
  }

  selectPoint(id: string | null): void {
    this.selectedPointId = id;
  }

  setCrane(patch: Partial<CraneConfig>): void {
    Object.assign(this.scheme.crane, patch);
  }

  setBasket(patch: Partial<BasketConfig>): void {
    Object.assign(this.scheme.basket, patch);
  }

  toggleLock(): void {
    this.scheme.rotorLocked = !this.scheme.rotorLocked;
    if (this.scheme.rotorLocked) {
      this.pushLog('叶轮已锁定：吊点与平台相对叶片固定');
    } else {
      this.pushLog('叶轮已解锁：可整体转动查看');
    }
  }

  setAzimuth(deg: number): void {
    if (!this.scheme.rotorLocked) this.scheme.rotorAzimuth = deg;
  }

  /** 引擎每帧回写吊索角度与超限标志 */
  writeSlingAngles(angles: Map<string, number>): void {
    for (const p of this.scheme.points) {
      const a = angles.get(p.id);
      if (a === undefined) continue;
      p.slingAngle = a;
      p.angleInvalid = isAngleInvalid(this.scheme.crane, a);
    }
  }

  writeCollision(result: CollisionResult, gap: number): void {
    this.collision = result;
    this.basketGap = gap;
  }

  /** 保存当前方案（已存在则覆盖） */
  saveScheme(): void {
    const snapshot = cloneScheme(this.scheme);
    snapshot.updatedAt = Date.now();
    const idx = this.schemes.findIndex((s) => s.id === snapshot.id);
    if (idx >= 0) this.schemes[idx] = snapshot;
    else this.schemes = [...this.schemes, snapshot];
    this.activeSchemeId = snapshot.id;
    this.pushLog(`已保存方案「${snapshot.name}」`);
  }

  /** 另存为对比方案 */
  saveAsScheme(name: string): void {
    const snapshot = cloneScheme(this.scheme);
    snapshot.id = uid('scheme');
    snapshot.name = name || `对比方案 ${this.schemes.length + 1}`;
    snapshot.updatedAt = Date.now();
    this.schemes = [...this.schemes, snapshot];
    this.scheme = snapshot;
    this.activeSchemeId = snapshot.id;
    this.selectedPointId = null;
    this.pushLog(`已另存对比方案「${snapshot.name}」并切换`);
  }

  switchScheme(id: string): void {
    const target = this.schemes.find((s) => s.id === id);
    if (!target) return;
    this.scheme = cloneScheme(target);
    this.activeSchemeId = id;
    this.selectedPointId = null;
    this.pushLog(`切换到方案「${this.scheme.name}」，吊点与平台位置已整体更换`);
  }

  deleteScheme(id: string): void {
    this.schemes = this.schemes.filter((s) => s.id !== id);
    if (this.activeSchemeId === id) this.activeSchemeId = null;
  }

  renameCurrentScheme(name: string): void {
    if (name.trim()) this.scheme.name = name.trim();
  }

  requestFocus(segmentId: string): void {
    this.focusRequest = { segmentId, nonce: Date.now() };
  }
}

export const store = new AppStore();
