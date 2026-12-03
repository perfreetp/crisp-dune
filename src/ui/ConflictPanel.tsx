// 左栏·冲突 tab:ERROR 在前,点击定位摊位/排;错位冲突展示端口徽章。
import { For, Show, createMemo } from 'solid-js';
import { actions } from '@/state/actions';
import { appStore } from '@/state/store';
import { useConflicts } from '@/state/selectors';
import { CONFLICT_KIND_LABEL } from '@/domain/constants';
import type { Conflict } from '@/domain/types';
import { sortConflicts } from './format';

function stallNoOf(stallId: string): string {
  return appStore.project.stalls[stallId]?.stallNo ?? stallId;
}

/** 连接件错位的端口流向徽章(场景 4)。 */
function PortFlow(props: { conflict: Conflict }) {
  const detail = props.conflict.detail as {
    leftPort?: string;
    rightPort?: string;
    expected?: string;
  };
  return (
    <Show when={detail.leftPort && detail.rightPort}>
      <div class="port-flow">
        <span>左摊右端口</span>
        <span class="port-chip bad">{detail.leftPort}</span>
        <span>✗</span>
        <span>右摊左端口</span>
        <span class="port-chip bad">{detail.rightPort}</span>
      </div>
      <div class="detail">期望对接:{detail.expected ?? 'RIGHT->LEFT'}</div>
    </Show>
  );
}

export default function ConflictPanel() {
  const conflicts = createMemo(() => sortConflicts(useConflicts()()));
  const errorCount = createMemo(() => conflicts().filter((c) => c.severity === 'ERROR').length);
  const warnCount = createMemo(() => conflicts().filter((c) => c.severity === 'WARNING').length);

  const locate = (c: Conflict): void => {
    if (c.stallIds.length > 0) {
      actions.selectStall(c.stallIds[0]);
      actions.setSidebarTab('stall');
    } else if (c.rowId) {
      actions.selectRow(c.rowId);
      actions.setSidebarTab('row');
    }
  };

  return (
    <div class="tab-body">
      <div class="tab-toolbar">
        <span class="badge error">ERROR {errorCount()}</span>
        <span class="badge warning">WARNING {warnCount()}</span>
      </div>

      <Show when={conflicts().length > 0} fallback={<div class="empty-text">当前无冲突</div>}>
        <For each={conflicts()}>
          {(c) => (
            <div class={`conflict-card ${c.severity === 'ERROR' ? 'error' : 'warning'}`} onClick={() => locate(c)}>
              <div class="head">
                <span>{CONFLICT_KIND_LABEL[c.kind]}</span>
                <span class={`badge ${c.severity === 'ERROR' ? 'error' : 'warning'}`}>{c.severity}</span>
              </div>
              <div class="msg">{c.message}</div>
              <Show when={c.stallIds.length > 0}>
                <div class="detail">涉及摊位:{c.stallIds.map(stallNoOf).join('、')}</div>
              </Show>
              <PortFlow conflict={c} />
              <Show when={c.kind === 'GRID_SNAP_WARNING'}>
                <div class="detail">软吸附:仅报告偏差,不修改任何坐标</div>
              </Show>
            </div>
          )}
        </For>
      </Show>
    </div>
  );
}
