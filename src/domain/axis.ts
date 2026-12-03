// 方向符号的唯一出处。组件与 three 层禁止出现裸 ±1 朝向判断。
import type { RowSide } from './types';

export interface RowSigns {
  outwardDir: 1 | -1;
  facingDir: 1 | -1;
}

/**
 * 主通道中心线固定 z=0。
 * 北排:基线在 +Z,向 +Z 外扩,摊面朝 -Z(面向通道)。
 * 南排:基线在 -Z,向 -Z 外扩,摊面朝 +Z。
 */
export function rowSigns(side: RowSide): RowSigns {
  return side === 'NORTH'
    ? { outwardDir: 1, facingDir: -1 }
    : { outwardDir: -1, facingDir: 1 };
}

export interface DepthExtent {
  /** 靠通道一侧的 z */
  zFront: number;
  /** 靠外侧的 z */
  zBack: number;
}

/** 由基线、进深、外扩方向求摊位前后沿 z。frontOverhang 为朝通道侧挑出量。 */
export function depthExtent(
  baselineZ: number,
  depth: number,
  outwardDir: 1 | -1,
  frontOverhang = 0,
): DepthExtent {
  // 挑出量朝通道(即外扩反方向),主体进深朝外扩方向。
  const zFront = baselineZ - outwardDir * frontOverhang;
  const zBack = baselineZ + outwardDir * depth;
  return { zFront, zBack };
}
