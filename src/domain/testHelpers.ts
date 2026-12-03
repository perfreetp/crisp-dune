// 测试辅助:基于样例快速构造项目,并提供不可变的摊位/框架修改工具。
import { sampleCatalog } from '@/data/sampleCatalog';
import { sampleVenue } from '@/data/sampleVenue';
import { sampleRoster } from '@/data/sampleRoster';
import { buildProject } from './factory';
import type { ModuleSku, ProjectState, StallDims } from './types';

export function makeProject(): ProjectState {
  return buildProject(sampleVenue, structuredClone(sampleCatalog), structuredClone(sampleRoster));
}

/** 不可变地修改某摊位尺寸,返回新项目。 */
export function withStallDims(
  state: ProjectState,
  stallId: string,
  patch: Partial<StallDims>,
): ProjectState {
  const next = structuredClone(state);
  next.stalls[stallId].dims = { ...next.stalls[stallId].dims, ...patch };
  return next;
}

/** 不可变地更换某摊位框架(单↔双),并按新框架 bay 数重置宽度。 */
export function withFrame(state: ProjectState, stallId: string, frameSku: string): ProjectState {
  const next = structuredClone(state);
  const stall = next.stalls[stallId];
  const frame = next.catalog.skus[frameSku];
  stall.frameSku = frameSku;
  stall.dims = {
    ...stall.dims,
    width: frame.bays * next.catalog.bayWidth,
    height: frame.height,
  };
  return next;
}

export function withBackboard(
  state: ProjectState,
  stallId: string,
  backboardSku: string | undefined,
): ProjectState {
  const next = structuredClone(state);
  if (backboardSku === undefined) delete next.stalls[stallId].backboardSku;
  else next.stalls[stallId].backboardSku = backboardSku;
  return next;
}

/** 在克隆目录里追加/覆盖一个 SKU。 */
export function withCatalogSku(state: ProjectState, sku: ModuleSku): ProjectState {
  const next = structuredClone(state);
  next.catalog.skus[sku.sku] = sku;
  return next;
}

export function stallIdByNo(state: ProjectState, stallNo: string): string {
  const found = Object.values(state.stalls).find((s) => s.stallNo === stallNo);
  if (!found) throw new Error(`测试名单中没有摊位 ${stallNo}`);
  return found.id;
}
