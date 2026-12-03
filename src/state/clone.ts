// 项目快照克隆。
// Solid store 暴露的是 Proxy:浏览器 structuredClone 可直接处理,
// 但 Node(单元测试环境)会抛 DataCloneError,因此先用 unwrap 取底层普通对象。
// unwrap 对非代理对象是恒等操作,浏览器路径行为不变。
import { unwrap } from 'solid-js/store';
import type { ProjectState } from '@/domain/types';

export function cloneProject(state: ProjectState): ProjectState {
  return structuredClone(unwrap(state));
}
