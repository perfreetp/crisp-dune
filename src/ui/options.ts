// 下拉选项派生:从厂商目录生成框架/背板选择项。纯函数,UI 不重算模块规则。
import type { ConnectorDir, ModuleCatalog, ModuleKind } from '@/domain/types';

export interface FrameOption {
  sku: string;
  name: string;
  kind: ModuleKind;
  bays: 1 | 2;
  port: ConnectorDir;
  frontOverhang: number;
}

export interface BackboardOption {
  sku: string;
  name: string;
  height: number;
}

const PORT_LABEL: Record<ConnectorDir, string> = {
  LEFT: '左扩展口',
  RIGHT: '右扩展口',
  NONE: '无扩展口',
};

export function portLabel(port: ConnectorDir): string {
  return PORT_LABEL[port];
}

/** 可选框架:单开间与双开间(含熟食操作台框架),按 SKU 排序保证选项顺序稳定。 */
export function frameOptions(catalog: ModuleCatalog): FrameOption[] {
  return Object.values(catalog.skus)
    .filter((m) => m.kind === 'FRAME_SINGLE' || m.kind === 'FRAME_DOUBLE')
    .map((m) => ({
      sku: m.sku,
      name: m.name,
      kind: m.kind,
      bays: m.bays,
      port: m.expandablePort,
      frontOverhang: m.frontOverhang,
    }))
    .sort((a, b) => a.sku.localeCompare(b.sku));
}

/** 可选背板:含高度信息,按 SKU 排序。 */
export function backboardOptions(catalog: ModuleCatalog): BackboardOption[] {
  return Object.values(catalog.skus)
    .filter((m) => m.kind === 'BACKBOARD')
    .map((m) => ({ sku: m.sku, name: m.name, height: m.height }))
    .sort((a, b) => a.sku.localeCompare(b.sku));
}
