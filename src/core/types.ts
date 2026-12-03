// 像素场景拼搭工坊 —— 核心数据模型
// 设计坐标系：COLS x ROWS 个"美术像素格"，16:9 横版相机视口
export const COLS = 480;
export const ROWS = 270;
export const FRAME_COUNT = 40; // 第 1..40 格（帧）
export const BUG_FRAME = 37; // 复盘故事中的故障格
export const MAX_DECORATIONS = 1200; // 同屏像素装饰上限
export const MAX_PARTICLE_LAYERS = 8; // 同屏粒子层上限
export const MAX_PARTICLES_PER_LAYER = 260; // 单层粒子密度滑杆上限

/** 色板同色系分组（主美标注的色板范围） */
export type FamilyId =
  | 'moss' // 苔绿植被
  | 'earth' // 土褐木石
  | 'water' // 水蓝
  | 'night' // 夜幕紫
  | 'glow' // 暖光黄
  | 'skin' // 角色肤色/红衣
  | 'neutral'; // 轮廓/纸色中性

export interface PaletteColor {
  hex: string;
  name: string;
  family: FamilyId;
  /** 主美标注：该色在参考图中的建议使用占比区间 */
  usage: string;
}

export interface PixelSprite {
  id: string;
  name: string;
  category: 'tile' | 'nature' | 'prop' | 'character';
  family: FamilyId; // 主色系（合并分组依据）
  /** 像素图：等长字符串数组，'.' 或空格为透明，其余字符查 colors */
  map: string[];
  colors: Record<string, string>;
  /** 角色部件锚点：相对 sprite 左上角的"脚底/中心"挂点（格） */
  pivot?: { x: number; y: number };
  /** 库中缩略图放大提示 */
  tags?: string[];
}

/** 一个被放进画布的像素装饰实例 */
export interface Decoration {
  id: string;
  blockId: string; // PixelSprite.id
  name: string;
  family: FamilyId;
  /** 左上角在设计坐标系中的格坐标 */
  x: number;
  y: number;
  scale: number; // 整数倍像素放大（默认 1）
  /** 来源色板 hex（色板拖入的纯色块） */
  tint?: string;
}

export type ParticleShape = 'square' | 'circle' | 'spark';

export interface ParticleLayer {
  id: string;
  name: string;
  kind: 'particle';
  preset: 'firefly' | 'ember' | 'snow' | 'dust' | 'leaf' | 'petal' | 'rain' | 'sparkle';
  density: number; // 粒子数量 0..MAX_PARTICLES_PER_LAYER
  spread: number; // 扩散半径（格）
  speed: number; // 运动速度倍率
  colors: string[];
  shape: ParticleShape;
  /** 粒子活动中心（格坐标），默认图层锚点 */
  cx: number;
  cy: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
}

export interface CharacterLayer {
  id: string;
  name: string;
  kind: 'character';
  spriteId: string; // PixelSprite id（ch_xiaoou_*）
  /** 角色整体锚点（脚底中心）在设计坐标系的位置 */
  anchorX: number;
  anchorY: number;
  /** 部件相对角色锚点的偏移（格，基础姿势） */
  offsetX: number;
  offsetY: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
  /** 命名规范导出段名，如 char_xiaoou_leftarm */
  exportName: string;
}

export interface DecoLayerEntry {
  id: string; // 图层 id = `lyr_<decoId>`
  name: string;
  kind: 'deco';
  decorationId: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
}

export interface BackgroundLayer {
  id: string;
  name: string;
  kind: 'background';
  /** 由场景工厂生成的程序化像素层类型 */
  bg: 'sky' | 'dither' | 'mountains' | 'hills' | 'ground' | 'path' | 'guide';
  visible: boolean;
  locked: boolean;
  opacity: number;
  exportName: string;
}

/** 同色系合并组：一个绘制批次包含若干装饰图层成员 */
export interface MergeGroup {
  id: string;
  name: string;
  kind: 'group';
  family: FamilyId;
  memberLayerIds: string[]; // DecoLayerEntry id
  visible: boolean;
  locked: boolean;
  opacity: number;
  /** 合并时逐像素颜色快照审计用：成员 decorationId -> 像素色计数 */
  colorAudit: Record<string, Record<string, number>>;
}

/** 绘制顺序列表中的一行（面板自上而下 = 从前到后 / 先看到） */
export type LayerEntry =
  | BackgroundLayer
  | CharacterLayer
  | DecoLayerEntry
  | ParticleLayer
  | MergeGroup;

export type LayerKind = LayerEntry['kind'];

export interface CameraSpec {
  title: string;
  viewW: number;
  viewH: number;
  designW: number;
  designH: number;
  safeMargin: number;
  follow: string;
  zoomRange: [number, number];
  notes: string[];
}

export interface ProjectState {
  projectName: string;
  /** 绘制顺序：数组下标 0 = 最前景（最后渲染），末尾 = 最背景（最先渲染） */
  order: string[];
  layers: Record<string, LayerEntry>;
  decorations: Record<string, Decoration>;
  groups: Record<string, MergeGroup>;
  currentFrame: number; // 1..FRAME_COUNT
  playing: boolean;
  overlayPrev: boolean; // 叠上一格对比
  showGuide: boolean; // 灰模构图
  activeColor: string; // 色板当前选中色
  selectedLayerId: string | null;
  selectedDecoId: string | null;
  camera: CameraSpec;
  /** 第37格故障复盘模式：注入左臂层级错误 */
  bugScenario: boolean;
  /** 最近一次操作提示 */
  lastAction: string;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'ok' | 'warn' | 'error';
}

/** 自动化 / 自查 API 挂在 window.__PS__ 上 */
export interface PixelStudioAPI {
  version: string;
  getState(): ProjectState;
  addBlock(blockId: string, x?: number, y?: number): string | null;
  addColorTile(hex: string, x?: number, y?: number): string | null;
  addParticleLayer(preset?: ParticleLayer['preset']): string | null;
  removeLayer(id: string): void;
  reorderLayer(id: string, beforeId: string | null): void;
  moveLayer(id: string, delta: number): void;
  mergeSelected(): { groupId: string; batchesSaved: number } | null;
  mergeAllSameFamily(): { groups: number; batchesSaved: number };
  splitGroup(groupId: string): void;
  setParticleDensity(id: string, density: number): void;
  setParticleSpread(id: string, spread: number): void;
  setFrame(f: number): void;
  setOverlay(on: boolean): void;
  setGuide(on: boolean): void;
  loadCuratedScene(): void;
  loadBugScenario(): void;
  fixArmOrder(): void;
  loadStressScene(): Promise<PerfResult>;
  runSelfCheck(): Promise<CheckReport>;
  buildExportFiles(): Promise<Record<string, string>>; // path -> text/dataURL
  getBatchCount(): number;
  getFps(): number;
  on(evt: string, cb: (payload?: unknown) => void): () => void;
}

export interface CheckItem {
  id: string;
  title: string;
  detail: string;
  pass: boolean;
  auto: boolean;
  metrics?: string;
}

export interface CheckReport {
  generatedAt: string;
  items: CheckItem[];
  perf?: PerfResult;
  allPass: boolean;
}

export interface PerfResult {
  decorations: number;
  particleLayers: number;
  particles: number;
  batchesBeforeMerge: number;
  batchesAfterMerge: number;
  fpsBeforeMerge: number;
  fpsAfterMerge: number;
  fpsDrag?: number;
  note: string;
}
