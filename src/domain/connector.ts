// 接缝连接件兼容性(场景 4)。
import { getModule, resolvePorts } from './catalog';
import type {
  Conflict,
  ConnectorDir,
  ModuleCatalog,
  SeamConnector,
  StallState,
} from './types';

/** 合法接缝白名单元组:(左摊右端口, 右摊左端口)。 */
export const VALID_SEAM_PAIRS: ReadonlyArray<readonly [ConnectorDir, ConnectorDir]> = [
  ['NONE', 'NONE'],
  ['RIGHT', 'LEFT'],
];

export function portsCompatible(aRight: ConnectorDir, bLeft: ConnectorDir): boolean {
  return VALID_SEAM_PAIRS.some(([a, b]) => a === aRight && b === bLeft);
}

/**
 * 评估第 seamIndex 个接缝(stallIds[seamIndex] 与 [seamIndex+1] 之间)。
 * 端口只来自框架目录,宽度手工覆盖不影响判定。
 */
export function evaluateSeam(
  left: StallState,
  right: StallState,
  rowId: string,
  seamIndex: number,
  x: number,
  catalog: ModuleCatalog,
): SeamConnector {
  const lp = resolvePorts(left, catalog);
  const rp = resolvePorts(right, catalog);
  const ok = portsCompatible(lp.right, rp.left);
  const seam: SeamConnector = {
    id: `${rowId}:seam:${seamIndex}`,
    rowId,
    seamIndex,
    x,
    leftStallId: left.id,
    rightStallId: right.id,
    leftPort: lp.right,
    rightPort: rp.left,
    status: ok ? 'OK' : 'MISMATCH',
  };
  if (ok && lp.right === 'RIGHT' && rp.left === 'LEFT') {
    seam.connectorSku = findConnectorSku(catalog);
  }
  return seam;
}

function findConnectorSku(catalog: ModuleCatalog): string | undefined {
  const found = Object.values(catalog.skus).find((m) => m.kind === 'CONNECTOR');
  return found?.sku;
}

/** 错位接缝转冲突,强制带左右摊位编号与两端口信息。 */
export function seamToConflict(seam: SeamConnector): Conflict {
  return {
    id: `conflict:${seam.id}`,
    kind: 'CONNECTOR_MISMATCH',
    severity: 'ERROR',
    rowId: seam.rowId,
    stallIds: [seam.leftStallId, seam.rightStallId],
    message: `连接件错位:左摊右端口 ${seam.leftPort} 与右摊左端口 ${seam.rightPort} 无法对接`,
    detail: {
      seamIndex: seam.seamIndex,
      leftStallId: seam.leftStallId,
      rightStallId: seam.rightStallId,
      leftPort: seam.leftPort,
      rightPort: seam.rightPort,
      expected: 'RIGHT->LEFT',
    },
  };
}

/** 仅供测试/断言:确认某框架的扩展口方向。 */
export function frameExpandablePort(stall: StallState, catalog: ModuleCatalog): ConnectorDir {
  return getModule(catalog, stall.frameSku).expandablePort;
}
