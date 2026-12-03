// 样例招商名单:三类摊位数量与进深。N-xx 北排(临街)、S-xx 南排。
import type { TenantRosterEntry } from '@/domain/types';

export const sampleRoster: TenantRosterEntry[] = [
  // 北排(临街),初始多为单开间,后续可整体换带背板双开间
  { stallNo: 'N-01', category: 'FRESH', requiredDepth: 1.2, frameSku: 'FR-S-STD' },
  { stallNo: 'N-02', category: 'FRESH', requiredDepth: 1.2, frameSku: 'FR-S-STD' },
  { stallNo: 'N-03', category: 'COOKED', requiredDepth: 1.2, frameSku: 'FR-S-STD' },
  { stallNo: 'N-04', category: 'GROCERY', requiredDepth: 0.9, frameSku: 'FR-S-STD' },
  { stallNo: 'N-05', category: 'GROCERY', requiredDepth: 0.9, frameSku: 'FR-S-STD' },
  { stallNo: 'N-06', category: 'FRESH', requiredDepth: 1.2, frameSku: 'FR-S-DEEP' },
  // 南排(内侧)
  { stallNo: 'S-01', category: 'GROCERY', requiredDepth: 0.9, frameSku: 'FR-S-STD' },
  { stallNo: 'S-02', category: 'FRESH', requiredDepth: 1.2, frameSku: 'FR-S-STD' },
  { stallNo: 'S-03', category: 'COOKED', requiredDepth: 1.2, frameSku: 'FR-S-STD' },
  { stallNo: 'S-04', category: 'COOKED', requiredDepth: 1.2, frameSku: 'FR-S-STD' },
  { stallNo: 'S-05', category: 'FRESH', requiredDepth: 1.2, frameSku: 'FR-S-DEEP' },
  { stallNo: 'S-06', category: 'GROCERY', requiredDepth: 0.9, frameSku: 'FR-S-STD' },
];
