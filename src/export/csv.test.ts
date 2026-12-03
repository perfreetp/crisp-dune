import { describe, expect, it } from 'vitest';
import { buildBomCsv } from './csv';
import { reflowProject } from '@/domain/reflow';
import { makeProject, stallIdByNo, withBackboard, withFrame } from '@/domain/testHelpers';

describe('buildBomCsv 备料清单(场景 9)', () => {
  it('包含表头与 UTF-8 BOM', () => {
    const p = makeProject();
    const csv = buildBomCsv(p, reflowProject(p));
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.startsWith('﻿SKU,名称,模块类型,数量,单位,备注')).toBe(true);
  });

  it('按 SKU 聚合框架数量,且包含立柱/背板/连接件行', () => {
    let p = makeProject();
    const a = stallIdByNo(p, 'N-01');
    const b = stallIdByNo(p, 'N-02');
    // 一对可对接的双开间,落一个扩展连接件;再加背板
    p = withFrame(p, a, 'FR-D-R');
    p = withFrame(p, b, 'FR-D-L');
    p = withBackboard(p, a, 'BB-DOUBLE');
    const csv = buildBomCsv(p, reflowProject(p));

    // 背板行
    expect(csv).toContain('BB-DOUBLE');
    // 扩展连接件行
    expect(csv).toContain('CON-EXP');
    // 立柱 SKU 行
    expect(csv).toContain('LEG-STD');
    // 双开间框架聚合数量(南北两排用到该 SKU 的摊位)
    const frdLine = csv.split('\r\n').find((l) => l.startsWith('FR-D-R,'));
    expect(frdLine).toBeDefined();
    const qty = Number(frdLine!.split(',')[3]);
    expect(qty).toBeGreaterThanOrEqual(1);
  });

  it('字段含逗号时被引号转义', () => {
    const p = makeProject();
    // 备注里通过带逗号名称不易构造,这里验证转义函数对数据行整体生效:
    // 构造一个名称含逗号的临时 SKU。
    const clone = structuredClone(p);
    clone.catalog.skus['FR-S-STD'] = { ...clone.catalog.skus['FR-S-STD'], name: '单开间,标准' };
    const csv = buildBomCsv(clone, reflowProject(clone));
    expect(csv).toContain('"单开间,标准"');
  });
});
