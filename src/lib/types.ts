/** 核心数据类型定义：叶片、吊点、吊机、吊篮、方案 */

export type Vec3 = [number, number, number];

export type PointType = 'main' | 'aux' | 'guide';

/** 主梁（spar）的两条帽缘沿展向的弦向位置（弦长比例） */
export interface SparCap {
  /** 主梁帽缘宽度（弦长比例，半宽） */
  halfWidthRatio: number;
  /** 主梁帽缘中心弦向位置（0 = 前缘，1 = 后缘） */
  centerChord: number;
}

/** 一个展向站位（剖面控制参数） */
export interface BladeStation {
  /** 展向位置（米，从叶根起） */
  r: number;
  /** 弦长（米） */
  chord: number;
  /** 扭转角（度），绕四分之一弦点 */
  twist: number;
  /** 预弯（米，挥舞方向 y 偏移） */
  prebend: number;
  /** 最大相对厚度（占弦长比例，0~1） */
  thickness: number;
}

/** 叶片分段（导入/显示单元，同时也是碰撞比对单元） */
export interface BladeSegmentSpec {
  id: string;
  name: string;
  rStart: number;
  rEnd: number;
}

/** 导入的叶片模型 */
export interface BladeModel {
  name: string;
  length: number;
  spar: SparCap;
  stations: BladeStation[];
  segments: BladeSegmentSpec[];
}

/** 吊点（坐标为叶片局部坐标系，单位米） */
export interface LiftPoint {
  id: string;
  name: string;
  type: PointType;
  /** 叶片局部坐标 */
  position: Vec3;
  /** 展向位置（米） */
  station: number;
  /** 吸附面类型 */
  surface: 'spar' | 'skin';
  /** 手动标记角度超限（由系统计算后写回） */
  angleInvalid?: boolean;
  /** 计算出的吊索与竖直方向夹角（度），由场景计算 */
  slingAngle?: number;
}

export interface CraneConfig {
  baseX: number;
  baseY: number;
  mastHeight: number;
  jibLength: number;
  /** 吊臂仰角（度，0 水平 … 90 竖直） */
  jibAngle: number;
  /** 允许吊索与竖直方向夹角范围（度） */
  minSlingAngle: number;
  maxSlingAngle: number;
}

export interface BasketConfig {
  /** 叶片局部 x（展向，米） */
  station: number;
  /** 平台离地高度（世界 y，米） */
  height: number;
  /** 相对叶片轴线的水平伸出距离（米），沿叶片局部 z 正向 */
  reach: number;
  length: number;
  width: number;
  guardHeight: number;
}

export interface Scheme {
  id: string;
  name: string;
  rotorLocked: boolean;
  /** 未锁定时叶轮方位角（度，绕世界 Z 轴） */
  rotorAzimuth: number;
  crane: CraneConfig;
  basket: BasketConfig;
  points: LiftPoint[];
  updatedAt: number;
}

/** 射线与叶片交点 */
export interface PickResult {
  point: Vec3;
  station: number;
  segmentId: string;
  surface: 'spar' | 'skin';
}

export interface AABB {
  min: Vec3;
  max: Vec3;
}

/** 一帧碰撞检测结果 */
export interface CollisionResult {
  contacts: ContactInfo[];
  /** 参与碰撞的设备包围盒（调试/显示用） */
  equipmentBoxes: { name: string; box: AABB }[];
}

export interface ContactInfo {
  segmentId: string;
  segmentName: string;
  equipment: string;
  /** 穿透深度（米，0 表示仅接触/包围盒相交的估算值） */
  penetration: number;
}
