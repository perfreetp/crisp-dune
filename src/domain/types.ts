// 领域模型类型。引擎层纯函数的输入/输出契约,不依赖 three.js 或 Solid。

// ---------- 基础几何 ----------
export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** XZ 平面轴对齐矩形 */
export interface Rect {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

// ---------- 场地与柱网(场景 1) ----------
export interface VenueBounds {
  minX: number;
  minZ: number;
  width: number;
  depth: number;
}

export interface AisleSpec {
  id: string;
  /** 通道中心线 z,样例固定 0 */
  centerZ: number;
  startX: number;
  endX: number;
  /** 两排基线之间的名义间距 */
  nominalWidth: number;
  /** 最小净宽约束(场景 7) */
  minClearWidth: number;
}

export interface GridColumn {
  id: string;
  index: { i: number; j: number };
  /** y=0 的地面点 */
  position: Vec2;
}

export interface ColumnGrid {
  origin: Vec2;
  spacingX: number;
  spacingZ: number;
  countX: number;
  countZ: number;
  columns: GridColumn[];
}

export interface Venue {
  id: string;
  name: string;
  bounds: VenueBounds;
  aisle: AisleSpec;
  grid: ColumnGrid;
}

// ---------- 厂商目录与 SKU(场景 3、8) ----------
export type ConnectorDir = 'LEFT' | 'RIGHT' | 'NONE';
export type StallCategory = 'FRESH' | 'COOKED' | 'GROCERY';
export type ModuleKind =
  | 'FRAME_SINGLE'
  | 'FRAME_DOUBLE'
  | 'BACKBOARD'
  | 'DISPLAY_COUNTER'
  | 'CONNECTOR'
  | 'LEG';

export interface ModuleSku {
  sku: string;
  name: string;
  kind: ModuleKind;
  /** 沿 X */
  width: number;
  /** 沿 Z */
  depth: number;
  /** 沿 Y */
  height: number;
  /** 占用 bay 数 */
  bays: 1 | 2;
  hasBackboardSlot: boolean;
  /** 双开间唯一扩展口;单开间/其余为 NONE */
  expandablePort: ConnectorDir;
  /** 朝通道侧越过基线的挑出量(熟食操作台可 >0) */
  frontOverhang: number;
  /** 陈列台进深占摊位进深比例 */
  defaultCounterRatio?: number;
  compatibleCategories?: StallCategory[];
}

export interface ModuleCatalog {
  version: string;
  /** 标准 bay 宽;单=1×bayWidth,双=2×bayWidth */
  bayWidth: number;
  depthOptions: number[];
  heightOptions: number[];
  /** 柱网软吸附容差 */
  snapTolerance: number;
  /** 相邻构件最小间距(场景 10) */
  minGap: number;
  skus: Record<string, ModuleSku>;
}

// ---------- 招商名单(场景 2) ----------
export interface TenantRosterEntry {
  stallNo: string;
  category: StallCategory;
  requiredDepth: number;
  frameSku: string;
  backboardSku?: string;
}

export interface TenantRoster {
  venueId: string;
  entries: TenantRosterEntry[];
}

// ---------- 排与摊位 ----------
export type RowSide = 'NORTH' | 'SOUTH';
export type RowRole = 'STREET' | 'INNER';

export interface RowAxis {
  startX: number;
  /** 名义基线 z(通道侧边) */
  nominalBaselineZ: number;
  /** 当前基线 z(引擎可能整体外移,场景 7) */
  baselineZ: number;
  outwardDir: 1 | -1;
  facingDir: 1 | -1;
}

export interface RowState {
  id: string;
  venueId: string;
  side: RowSide;
  role: RowRole;
  axis: RowAxis;
  /** 沿 +X 有序 */
  stallIds: string[];
}

export interface StallDims {
  width: number;
  depth: number;
  height: number;
}

export interface StallState {
  id: string;
  rowId: string;
  stallNo: string;
  category: StallCategory;
  frameSku: string;
  backboardSku?: string;
  /** 可编辑尺寸(场景 6) */
  dims: StallDims;
  /** —— 以下全部为引擎输出,action 不直接写 —— */
  placement?: StallPlacement;
  backboard?: BackboardState;
  displayCounter?: DisplayCounterState;
  legs: LegPlacement[];
  conflictIds: string[];
}

// ---------- 引擎输出实体 ----------
export interface StallPlacement {
  x0: number;
  x1: number;
  /** zFront 靠通道,zBack 靠外侧 */
  zFront: number;
  zBack: number;
  center: Vec3;
  footprint: Rect;
}

export interface BackboardState {
  sku: string;
  width: number;
  height: number;
  thickness: number;
  position: Vec3;
}

export interface DisplayCounterState {
  sku: string;
  footprint: Rect;
  height: number;
}

export interface LegPlacement {
  id: string;
  position: Vec3;
  nearestGridColumnId: string | null;
  /** 到最近柱点的平面距离 */
  deviation: number;
  withinSnapTolerance: boolean;
}

export interface SeamConnector {
  id: string;
  rowId: string;
  seamIndex: number;
  x: number;
  leftStallId: string;
  rightStallId: string;
  leftPort: ConnectorDir;
  rightPort: ConnectorDir;
  status: 'OK' | 'MISMATCH';
  connectorSku?: string;
}

// ---------- 冲突与重排结果 ----------
export type ConflictKind =
  | 'CONNECTOR_MISMATCH'
  | 'FOOTPRINT_OVERLAP'
  | 'INSUFFICIENT_GAP'
  | 'AISLE_CLEARANCE'
  | 'GRID_SNAP_WARNING'
  | 'VENUE_BOUNDARY';

export interface Conflict {
  id: string;
  kind: ConflictKind;
  severity: 'ERROR' | 'WARNING';
  rowId?: string;
  stallIds: string[];
  message: string;
  detail: Record<string, unknown>;
}

export interface RowLayoutItem {
  stallId: string;
  placement: StallPlacement;
}

export interface RowLayout {
  rowId: string;
  totalWidth: number;
  baselineZ: number;
  /** 本次外移量(带方向) */
  shiftZ: number;
  items: RowLayoutItem[];
}

export interface AisleClearanceResult {
  before: number;
  after: number;
  required: number;
  shiftedRowIds: string[];
}

export interface GridSnapReport {
  stallId: string;
  maxDeviation: number;
  legs: LegPlacement[];
}

/**
 * 引擎产出的只读摊位派生视图:在输入 StallState 上补齐 placement、
 * 背板、陈列台、立柱与冲突 id。输入 store 不被修改。
 */
export interface DerivedStall {
  source: StallState;
  placement: StallPlacement;
  backboard?: BackboardState;
  displayCounter: DisplayCounterState;
  legs: LegPlacement[];
  conflictIds: string[];
}

export interface ReflowResult {
  rowLayouts: Record<string, RowLayout>;
  seams: SeamConnector[];
  conflicts: Conflict[];
  aisle: AisleClearanceResult;
  gridReports: GridSnapReport[];
  /** 按 stallId 索引的派生视图 */
  derivedStalls: Record<string, DerivedStall>;
  tick: number;
}

// ---------- 引擎输入聚合 ----------
export interface ProjectSettings {
  snapTolerance: number;
  minGap: number;
  /**
   * 相邻两摊共用的后排服务区进深预算(米)。两摊有效进深
   * (= 进深 + 朝通道挑出)之和超过该预算即判定接缝进深冲突(场景 10)。
   */
  seamDepthBudget: number;
  /** 进深求解器允许收缩到的最小进深 */
  minDepth: number;
}

export interface ProjectState {
  venue: Venue;
  catalog: ModuleCatalog;
  rows: Record<string, RowState>;
  rowOrder: string[];
  stalls: Record<string, StallState>;
  settings: ProjectSettings;
}

// ---------- 进深冲突求解(场景 10) ----------
export interface SolveOptions {
  maxIterations?: number;
  depthStep?: number;
  minDepth?: number;
}

export interface DepthAdjustment {
  stallId: string;
  fromDepth: number;
  toDepth: number;
}

export interface SolveResult {
  next: ProjectState;
  reflow: ReflowResult;
  iterations: number;
  resolved: boolean;
  adjustments: DepthAdjustment[];
  remaining: Conflict[];
}
