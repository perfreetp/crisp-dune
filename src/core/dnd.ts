// 跨组件拖拽载荷（左侧面板 dragstart 写入，画布 dragover/drop 读取）
export type DragPayload =
  | { kind: 'block'; id: string }
  | { kind: 'color'; hex: string };

let payload: DragPayload | null = null;

export function setDragPayload(p: DragPayload) { payload = p; }
export function getDragPayload(): DragPayload | null { return payload; }
export function clearDragPayload() { payload = null; }
