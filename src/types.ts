/** 全局类型定义 */

/** 机器人 DH 参数(标准 DH,角度单位:弧度,长度单位:米) */
export interface DHParam {
  a: number;
  alpha: number;
  d: number;
}

export interface RobotPreset {
  id: string;
  name: string;
  dh: DHParam[];
  /** 各关节限位 [min, max](弧度) */
  limits: [number, number][];
}

/** 扫掠与分区参数(用户可调) */
export interface SweepParams {
  robotId: string;
  /** 底座高度(m) */
  baseHeight: number;
  /** 安装姿态:绕 Z 偏航(度) */
  mountYawDeg: number;
  /** 安装姿态:绕 X 俯仰/侧装倾角(度) */
  mountTiltDeg: number;
  /** 关节角扫掠步长(度),用于 J1-J3 */
  stepDeg: number;
  /** 腕部 J4-J6 扫掠步长(度) */
  wristStepDeg: number;
  /** 关节限位余量阈值(0..1,归一化) */
  marginThreshold: number;
  /** 可操作度警示阈值(相对最大值,0..1) */
  warnManip: number;
  /** 可操作度危险阈值(相对最大值,0..1) */
  dangerManip: number;
  /** 平面栅格边长(m) */
  cellSize: number;
  /** 高度分层厚度(m) */
  zBinSize: number;
}

/** 危险等级:0 安全 / 1 注意 / 2 警示 / 3 危险 */
export type DangerLevel = 0 | 1 | 2 | 3;

export const LEVEL_NAMES = ['安全', '注意', '警示', '危险'] as const;
export const LEVEL_COLORS = ['#2ecc71', '#f1c40f', '#e67e22', '#e74c3c'] as const;

/** 单个 (ix,iy,iz) 栅格单元的统计结果(worker 返回) */
export interface CellStat {
  ix: number;
  iy: number;
  iz: number;
  count: number;
  /** 最小可操作度(相对最大值) */
  minManip: number;
  /** 最小关节限位余量 */
  minMargin: number;
  /** 该单元最差危险等级 */
  level: DangerLevel;
  /** 最接近奇异的位形关节角(度),即可操作度最小处 */
  singularConfig: number[];
}

/** 工艺作业点 */
export interface WorkPoint {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
}

/** 作业点落在分区中的评估结果 */
export interface WorkPointEval {
  point: WorkPoint;
  reachable: boolean;
  level: DangerLevel | null;
  cell: { ix: number; iy: number; iz: number } | null;
  singularConfig: number[] | null;
  minManip: number | null;
}

export const DEFAULT_PARAMS: SweepParams = {
  robotId: 'arm-10kg',
  baseHeight: 0.5,
  mountYawDeg: 0,
  mountTiltDeg: 0,
  stepDeg: 12,
  wristStepDeg: 60,
  marginThreshold: 0.1,
  warnManip: 0.15,
  dangerManip: 0.05,
  cellSize: 0.1,
  zBinSize: 0.1,
};
