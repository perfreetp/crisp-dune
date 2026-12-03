// 样例与引擎使用的固定数值与枚举常量。
import type { ConflictKind, ModuleKind, StallCategory } from './types';

export const DEFAULT_SNAP_TOLERANCE = 0.3;
export const DEFAULT_MIN_GAP = 0.15;
/** 相邻两摊共用后排服务区的进深预算(米);标准摊 1.2+1.2=2.4 恰好不超 */
export const DEFAULT_SEAM_DEPTH_BUDGET = 2.4;
/** 进深求解器允许的最小进深(米) */
export const DEFAULT_MIN_DEPTH = 0.7;
export const DEFAULT_COUNTER_SIDE_MARGIN = 0.05;
export const DEFAULT_COUNTER_MIN_DEPTH = 0.3;
export const DEFAULT_COUNTER_MAX_DEPTH = 0.8;
export const DEFAULT_BACKBOARD_THICKNESS = 0.05;

/** 进深求解器默认参数(场景 10) */
export const SOLVE_MAX_ITERATIONS = 20;
export const SOLVE_DEPTH_STEP = 0.05;

export const CATEGORY_LABEL: Record<StallCategory, string> = {
  FRESH: '生鲜',
  COOKED: '熟食',
  GROCERY: '杂货',
};

export const MODULE_KIND_LABEL: Record<ModuleKind, string> = {
  FRAME_SINGLE: '单开间框架',
  FRAME_DOUBLE: '双开间框架',
  BACKBOARD: '背板',
  DISPLAY_COUNTER: '陈列台',
  CONNECTOR: '连接件',
  LEG: '立柱',
};

export const CONFLICT_KIND_LABEL: Record<ConflictKind, string> = {
  CONNECTOR_MISMATCH: '连接件错位',
  FOOTPRINT_OVERLAP: '占位重叠',
  INSUFFICIENT_GAP: '间距不足',
  AISLE_CLEARANCE: '通道净宽不足',
  GRID_SNAP_WARNING: '柱网落点偏差',
  VENUE_BOUNDARY: '超出场地边界',
};

/** three 层与 UI 共用的三类摊位配色(十六进制) */
export const CATEGORY_COLOR: Record<StallCategory, number> = {
  FRESH: 0x4caf50,
  COOKED: 0xff7043,
  GROCERY: 0x42a5f5,
};
