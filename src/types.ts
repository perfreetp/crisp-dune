// 全局领域类型定义

export type SideId = 'obv' | 'rev';
export type BrushLayerId = 'green' | 'earth';
export type LayerId = 'green' | 'earth' | 'cinnabar';
export type ToolId = 'select' | 'brush' | 'eraser' | 'addSpot' | 'pan';

/** 与 CSS mix-blend-mode / Canvas globalCompositeOperation 对齐的混合模式 */
export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'overlay'
  | 'soft-light'
  | 'color-burn'
  | 'screen'
  | 'darken';

export const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: 'source-over', label: '正常' },
  { id: 'multiply', label: '正片叠底' },
  { id: 'overlay', label: '叠加' },
  { id: 'soft-light', label: '柔光' },
  { id: 'color-burn', label: '颜色加深' },
  { id: 'screen', label: '滤色' },
  { id: 'darken', label: '变暗' },
];

/** 钱币几何参数（图像像素坐标系） */
export interface CoinGeometry {
  cx: number;
  cy: number;
  diameter: number;
  /** 穿口方形边长 */
  holeSize: number;
  /** 穿口旋转角（弧度） */
  holeRotation: number;
  /** 外郭（外圈边道）宽度 */
  rimWidth: number;
  /** 穿郭（方孔围边）宽度 */
  innerRimWidth: number;
}

export interface RustColors {
  /** 主锈色 */
  base: string;
  /** 厚锈深处色 */
  deep: string;
  /** 薄锈/锈花亮色 */
  light: string;
}

/** 可刷遮罩层（贴骨绿锈 / 浮土锈）参数 */
export interface BrushLayerParams {
  visible: boolean;
  opacity: number; // 0..1
  blend: BlendMode;
  /** 厚度 0..1：颜色深浅 + 颗粒密度 */
  thickness: number;
  /** 遮罩羽化（图像像素） */
  feather: number;
  brushSize: number;
  /** 笔刷硬度 0..1 */
  brushHardness: number;
  colors: RustColors;
  /** 颗粒基准尺度（图像像素） */
  grainScale: number;
  /** 边界收束强度 0..1 */
  guardStrength: number;
  /** 边界收束带宽（图像像素） */
  guardWidth: number;
}

export interface CinnabarSpot {
  id: string;
  x: number;
  y: number;
  radius: number;
  opacity: number;
  /** 边缘散点程度 0..1 */
  scatter: number;
  seed: number;
}

export interface CinnabarParams {
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  guardStrength: number;
  guardWidth: number;
  /** 朱砂基色 */
  color: string;
}

export interface SideState {
  image: HTMLImageElement | null;
  imageName: string;
  geometry: CoinGeometry | null;
  /** 原生分辨率灰度遮罩：绿锈、土锈 */
  masks: Record<BrushLayerId, HTMLCanvasElement>;
  green: BrushLayerParams;
  earth: BrushLayerParams;
  cinnabar: CinnabarParams;
  spots: CinnabarSpot[];
}

export interface ThicknessStats {
  layer: LayerId;
  /** 覆盖面积占钱体比例 0..1 */
  coverage: number;
  /** 平均相对厚度 0..1（仅统计覆盖区） */
  meanThickness: number;
  /** 最大相对厚度 0..1 */
  maxThickness: number;
}

export interface ProjectSnapshot {
  version: 1;
  exportedAt: string;
  sides: Record<
    SideId,
    {
      imageName: string;
      imageWidth: number;
      imageHeight: number;
      geometry: CoinGeometry | null;
      green: BrushLayerParams;
      earth: BrushLayerParams;
      cinnabar: CinnabarParams;
      spots: CinnabarSpot[];
      stats: ThicknessStats[];
    }
  >;
  presetId: string | null;
}
