// 样例场地:矩形平面 + 已标好编号的正交柱网 + 中央主通道。
import type { ColumnGrid, GridColumn, Venue } from '@/domain/types';

/** 由原点与柱距生成带编号柱网,编号形如 C-03-02(i-j)。 */
export function buildColumnGrid(
  origin: { x: number; z: number },
  spacingX: number,
  spacingZ: number,
  countX: number,
  countZ: number,
): ColumnGrid {
  const columns: GridColumn[] = [];
  for (let j = 0; j < countZ; j++) {
    for (let i = 0; i < countX; i++) {
      columns.push({
        id: `C-${String(i + 1).padStart(2, '0')}-${String(j + 1).padStart(2, '0')}`,
        index: { i, j },
        position: { x: origin.x + i * spacingX, z: origin.z + j * spacingZ },
      });
    }
  }
  return { origin, spacingX, spacingZ, countX, countZ, columns };
}

export const sampleVenue: Venue = (() => {
  const grid = buildColumnGrid({ x: 0, z: -9 }, 3, 3, 8, 7);
  return {
    id: 'venue-river-market',
    name: '河畔市集一号场地',
    bounds: { minX: -1, minZ: -10.5, width: 24, depth: 21 },
    aisle: {
      id: 'aisle-main',
      centerZ: 0,
      startX: 0.5,
      endX: 20.5,
      nominalWidth: 3.0,
      minClearWidth: 2.0,
    },
    grid,
  };
})();
