// UI 展示用纯函数:无 Solid 依赖,可直接被 node 环境的 vitest 复用。
import { CATEGORY_COLOR } from '@/domain/constants';
import type { Conflict, StallCategory } from '@/domain/types';

/** 领域层类别色(number)转 CSS hex 字符串。 */
export function hexOf(category: StallCategory): string {
  return `#${CATEGORY_COLOR[category].toString(16).padStart(6, '0')}`;
}

/** 米数格式化为两位小数。 */
export function fmtM(n: number): string {
  return `${n.toFixed(2)}m`;
}

/** 冲突排序权重:ERROR 在前,WARNING 在后。 */
export function severityRank(c: Conflict): number {
  return c.severity === 'ERROR' ? 0 : 1;
}

/** 冲突按严重度(ERROR 优先)、再按 kind 稳定排序,不改原数组。 */
export function sortConflicts(conflicts: Conflict[]): Conflict[] {
  return [...conflicts].sort((a, b) => {
    const bySeverity = severityRank(a) - severityRank(b);
    if (bySeverity !== 0) return bySeverity;
    return a.kind.localeCompare(b.kind);
  });
}

/** 时间戳转 HH:MM:SS,用于"已保存"提示。 */
export function fmtTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false });
}
