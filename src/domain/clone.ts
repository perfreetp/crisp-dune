// 领域层通用深拷贝。
// ProjectState 是纯数据(无函数、无 Date/Map/Set),JSON 往返即可完整克隆,
// 同时能穿透 Solid store 代理(Node 下 structuredClone 无法直接克隆 Proxy)。
import type { ProjectState } from './types';

export function cloneState(state: ProjectState): ProjectState {
  return JSON.parse(JSON.stringify(state)) as ProjectState;
}
