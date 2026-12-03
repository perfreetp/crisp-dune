// 棚架备料清单:按模块 SKU 汇总数量(框架/背板/连接件/立柱/陈列台)。
import { getModule } from '@/domain/catalog';
import type { ProjectState, ReflowResult } from '@/domain/types';

interface BomRow {
  sku: string;
  name: string;
  kind: string;
  quantity: number;
  unit: string;
  remark: string;
}

function escapeCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildBomCsv(project: ProjectState, result: ReflowResult): string {
  const tally = new Map<string, BomRow>();
  const bump = (
    sku: string,
    qty: number,
    remark: string,
    virtual?: { name: string; kind: string },
  ): void => {
    const existing = tally.get(sku);
    if (existing) {
      existing.quantity += qty;
      return;
    }
    if (virtual) {
      tally.set(sku, { sku, quantity: qty, unit: '件', remark, ...virtual });
      return;
    }
    const mod = getModule(project.catalog, sku);
    tally.set(sku, { sku, name: mod.name, kind: mod.kind, quantity: qty, unit: '件', remark });
  };

  for (const stall of Object.values(project.stalls)) {
    // 框架按摊计数
    bump(stall.frameSku, 1, `${stall.stallNo} 框架`);
    // 背板按摊计数
    if (stall.backboardSku) bump(stall.backboardSku, 1, `${stall.stallNo} 背板`);
  }

  // 扩展连接件:仅 status=OK 且实际落了连接件 SKU 的接缝
  for (const seam of result.seams) {
    if (seam.status === 'OK' && seam.connectorSku) {
      bump(seam.connectorSku, 1, `接缝 ${seam.leftStallId}/${seam.rightStallId}`);
    }
  }

  // 立柱按派生落点汇总
  let legCount = 0;
  for (const derived of Object.values(result.derivedStalls)) legCount += derived.legs.length;
  const legSku = Object.values(project.catalog.skus).find((m) => m.kind === 'LEG')?.sku;
  if (legSku && legCount > 0) bump(legSku, legCount, '立柱落点');

  // 陈列台按摊(每个摊位一个陈列台占位),SKU 为随框架派生的虚拟料号
  const counterByFrame = new Map<string, number>();
  for (const stall of Object.values(project.stalls)) {
    counterByFrame.set(stall.frameSku, (counterByFrame.get(stall.frameSku) ?? 0) + 1);
  }
  for (const [frameSku, qty] of counterByFrame) {
    const frame = getModule(project.catalog, frameSku);
    const counterSku = `${frameSku}-COUNTER`;
    bump(counterSku, qty, '陈列台(随框架)', {
      name: `${frame.name}配套陈列台`,
      kind: 'DISPLAY_COUNTER',
    });
  }

  const header = ['SKU', '名称', '模块类型', '数量', '单位', '备注'];
  const lines = [header.join(',')];
  for (const row of tally.values()) {
    lines.push(
      [row.sku, row.name, row.kind, row.quantity, row.unit, row.remark]
        .map(escapeCell)
        .join(','),
    );
  }
  // UTF-8 BOM,便于 Windows Excel 正确识别中文
  return `﻿${lines.join('\r\n')}\r\n`;
}
