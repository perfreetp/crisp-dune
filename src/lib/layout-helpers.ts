/** 供外壳/校验复用的版面计算辅助（避免组件间循环依赖） */
import type { CoinRecord } from '../types.ts';
import { computeLayout, type PlateLayout } from './layout.ts';

export function layoutForRecord(record: CoinRecord): PlateLayout {
  return computeLayout(record.slotOffset);
}
