// 厂商目录解析与摊位构件几何(场景 3、6、8)。
import {
  DEFAULT_BACKBOARD_THICKNESS,
  DEFAULT_COUNTER_MAX_DEPTH,
  DEFAULT_COUNTER_MIN_DEPTH,
  DEFAULT_COUNTER_SIDE_MARGIN,
} from './constants';
import { clamp, makeRect } from './geometry';
import type {
  BackboardState,
  DisplayCounterState,
  LegPlacement,
  ModuleCatalog,
  ModuleSku,
  StallDims,
  StallPlacement,
  StallState,
  Vec3,
  ConnectorDir,
} from './types';

export function getModule(catalog: ModuleCatalog, sku: string): ModuleSku {
  const m = catalog.skus[sku];
  if (!m) throw new Error(`厂商目录中不存在 SKU: ${sku}`);
  return m;
}

/** 框架的标准宽度 = bay 数 × 标准 bay 宽。 */
export function canonicalFrameWidth(catalog: ModuleCatalog, frame: ModuleSku): number {
  return frame.bays * catalog.bayWidth;
}

/**
 * 摊位当前几何尺寸。width 以 stall.dims.width 为准(允许手工覆盖),
 * 但覆盖只改变几何,不影响连接件端口(端口只来自框架 SKU)。
 */
export function resolveStallDims(stall: StallState, catalog: ModuleCatalog): StallDims {
  const frame = getModule(catalog, stall.frameSku);
  const width = stall.dims.width > 0 ? stall.dims.width : canonicalFrameWidth(catalog, frame);
  return { width, depth: stall.dims.depth, height: stall.dims.height };
}

export interface StallPorts {
  left: ConnectorDir;
  right: ConnectorDir;
}

/**
 * 双开间只有一个扩展口:expandablePort 指明端口落在哪一侧,另一侧必为 NONE。
 * 单开间两侧均 NONE。兼容性只信目录,不信摊位本地缓存。
 */
export function resolvePorts(stall: StallState, catalog: ModuleCatalog): StallPorts {
  const frame = getModule(catalog, stall.frameSku);
  if (frame.bays === 1 || frame.expandablePort === 'NONE') {
    return { left: 'NONE', right: 'NONE' };
  }
  return frame.expandablePort === 'RIGHT'
    ? { left: 'NONE', right: 'RIGHT' }
    : { left: 'LEFT', right: 'NONE' };
}

function outwardSignOf(p: StallPlacement): 1 | -1 {
  return p.zBack >= p.zFront ? 1 : -1;
}

/** 背板:高度随摊位高度,贴外侧 zBack。无背板 SKU 或框架无背板槽时返回 undefined。 */
export function buildBackboard(
  stall: StallState,
  p: StallPlacement,
  catalog: ModuleCatalog,
): BackboardState | undefined {
  if (!stall.backboardSku) return undefined;
  const frame = getModule(catalog, stall.frameSku);
  if (!frame.hasBackboardSlot) return undefined;
  const board = getModule(catalog, stall.backboardSku);
  const thickness = board.depth > 0 ? board.depth : DEFAULT_BACKBOARD_THICKNESS;
  const width = p.x1 - p.x0;
  const height = stall.dims.height;
  const outward = outwardSignOf(p);
  const position: Vec3 = {
    x: (p.x0 + p.x1) / 2,
    y: height / 2,
    z: p.zBack - outward * (thickness / 2),
  };
  return { sku: board.sku, width, height, thickness, position };
}

/**
 * 陈列台占位:进深变化后按比例重算(场景 8)。
 * counterDepth = clamp(摊位进深 × 比例, 下限, 上限),贴通道侧 zFront 布置。
 */
export function computeDisplayCounter(
  stall: StallState,
  p: StallPlacement,
  catalog: ModuleCatalog,
): DisplayCounterState {
  const frame = getModule(catalog, stall.frameSku);
  const ratio = frame.defaultCounterRatio ?? 0.5;
  const stallDepth = Math.abs(p.zBack - p.zFront);
  const counterDepth = clamp(
    stallDepth * ratio,
    DEFAULT_COUNTER_MIN_DEPTH,
    DEFAULT_COUNTER_MAX_DEPTH,
  );
  const width = p.x1 - p.x0;
  const counterWidth = Math.max(0.1, width - 2 * DEFAULT_COUNTER_SIDE_MARGIN);
  const minX = p.x0 + DEFAULT_COUNTER_SIDE_MARGIN;
  const maxX = minX + counterWidth;
  const dir = outwardSignOf(p);
  const farZ = p.zFront + dir * counterDepth;
  const footprint = makeRect(minX, Math.min(p.zFront, farZ), maxX, Math.max(p.zFront, farZ));
  const counterSku = `${frame.sku}-COUNTER`;
  return { sku: counterSku, footprint, height: 0.9 };
}

/**
 * 立柱锚点(地面 y=0):单开间 4 根角柱;双开间 6 根(角柱 + bay 分界处 2 根中柱)。
 */
export function legAnchors(
  stall: StallState,
  p: StallPlacement,
  catalog: ModuleCatalog,
): Vec3[] {
  const frame = getModule(catalog, stall.frameSku);
  const xs = [p.x0, p.x1];
  if (frame.bays === 2) xs.splice(1, 0, (p.x0 + p.x1) / 2);
  const zs = [p.zFront, p.zBack];
  const anchors: Vec3[] = [];
  for (const x of xs) {
    for (const z of zs) anchors.push({ x, y: 0, z });
  }
  return anchors;
}

/** 由锚点生成带柱网偏差信息的立柱落点(具体最近柱点计算在 grid.ts)。 */
export function emptyLegs(): LegPlacement[] {
  return [];
}
