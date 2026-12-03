/** 全局类型定义：数据模型、视图状态与校验结果 */

export type ViewKind = 'obverse' | 'reverse' | 'side' | 'detail';

/** 卡尺/电子秤量数据，单位 mm / g，按仪器读数保留一位小数（重量两位） */
export interface Measurements {
  /** 直径，mm，一位小数 */
  diameter: number | null;
  /** 穿径（方孔对边），mm，一位小数 */
  hole: number | null;
  /** 厚薄，mm，一位小数 */
  thickness: number | null;
  /** 重量，g，两位小数 */
  weight: number | null;
}

/** 图像内自动/人工拟合的几何位置，坐标单位为图像像素，原点左上角 */
export interface CircleGeom {
  cx: number;
  cy: number;
  r: number;
  /** 方孔内壁矩形（像素），null 表示未识别 */
  hole: Rect | null;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 导入的单张渲染图 */
export interface CoinImage {
  id: string;
  kind: ViewKind;
  /** dataURL（本地工具，不发外部请求） */
  src: string;
  name: string;
  w: number;
  h: number;
  /** 正/背面拟合的外圆与方孔几何 */
  geom: CircleGeom | null;
}

/** 品相注记 */
export interface Annotation {
  /** 锈色分级 */
  patinaGrade: PatinaGrade;
  /** 字口完整度 */
  legibility: LegibilityGrade;
  /** 自由备注 */
  note: string;
}

export type PatinaGrade = '' | '翠绿' | '朱砂' | '水银古' | '青白' | '黑漆古' | '土黄' | '杂锈';
export type LegibilityGrade = '' | '字口深峻' | '字口清晰' | '字口一般' | '局部粘连' | '严重磨损';

export const PATINA_GRADES: PatinaGrade[] = ['', '翠绿', '朱砂', '水银古', '青白', '黑漆古', '土黄', '杂锈'];
export const LEGIBILITY_GRADES: LegibilityGrade[] = ['', '字口深峻', '字口清晰', '字口一般', '局部粘连', '严重磨损'];

/** 拓片/照片叠合对齐状态（针对正/背面） */
export interface OverlayState {
  /** 作为半透明底图的另一张图（如拓片）id；null 表示未开启叠合 */
  baseImageId: string | null;
  /** 底图相对上层的像素偏移 */
  dx: number;
  dy: number;
  /** 底图不透明度 0–1 */
  opacity: number;
  /** 对齐后锁定，禁止再拖动 */
  locked: boolean;
}

/** 一枚钱的完整记录 */
export interface CoinRecord {
  id: string;
  /** 藏品编号，写入页眉 */
  catalogNo: string;
  /** 坑口 */
  provenance: string;
  measurements: Measurements;
  images: CoinImage[];
  annotation: Annotation;
  /** 每个视图在版面上的位移（拖动图片时尺寸线跟随），单位版式点（1pt=1/72in） */
  slotOffset: Record<ViewKind, { x: number; y: number }>;
  /** 各视图的拓片叠合状态，按 view kind 索引 */
  overlays: Partial<Record<'obverse' | 'reverse', OverlayState>>;
  /** 字口特写缩放倍数与取景中心（图像像素坐标） */
  detailZoom: { scale: number; cx: number; cy: number };
  createdAt: number;
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  /** 关联视图（可空） */
  view?: ViewKind;
}

export interface ProjectDoc {
  version: 1;
  header: { catalogNo: string; provenance: string };
  records: CoinRecord[];
  activeRecordId: string | null;
}
