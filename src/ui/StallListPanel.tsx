// 左栏·摊位 tab:按排分组的摊位列表,冲突色点与 3D 选中双向同步。
import { For, Show, createMemo } from 'solid-js';
import { actions, reflowResult } from '@/state/actions';
import { appStore } from '@/state/store';
import { useRows } from '@/state/selectors';
import { getModule } from '@/domain/catalog';
import { CATEGORY_LABEL } from '@/domain/constants';
import type { Conflict, StallState } from '@/domain/types';
import { fmtM, hexOf, sortConflicts } from './format';

const ROW_TITLE: Record<string, string> = {
  'row:NORTH': '北排 · 临街',
  'row:SOUTH': '南排 · 内侧',
};

function conflictMark(stallId: string): { cls: 'error' | 'warning'; title: string } | null {
  const ids = reflowResult().derivedStalls[stallId]?.conflictIds ?? [];
  if (ids.length === 0) return null;
  const byId = new Map(reflowResult().conflicts.map((c) => [c.id, c]));
  const mine = ids.map((id) => byId.get(id)).filter((c): c is Conflict => Boolean(c));
  const worst = sortConflicts(mine)[0];
  return {
    cls: worst.severity === 'ERROR' ? 'error' : 'warning',
    title: mine.map((c) => `[${c.severity}] ${c.message}`).join('\n'),
  };
}

export default function StallListPanel() {
  const rows = createMemo(useRows());

  const visibleRows = createMemo(() =>
    rows().map((group) => ({
      ...group,
      stalls: appStore.ui.showConflictOnly
        ? group.stalls.filter((s) => conflictMark(s.id) !== null)
        : group.stalls,
    })),
  );

  const select = (s: StallState): void => actions.selectStall(s.id);

  return (
    <div class="tab-body">
      <div class="tab-toolbar">
        <label>
          <input
            type="checkbox"
            checked={appStore.ui.showConflictOnly}
            onChange={(e) => actions.setShowConflictOnly(e.currentTarget.checked)}
          />
          仅看冲突摊位
        </label>
      </div>

      <For each={visibleRows()}>
        {(group) => (
          <div>
            <div class="row-group-title">
              {ROW_TITLE[group.row.id] ?? group.row.id}（{group.stalls.length} 摊 · 总宽{' '}
              {fmtM(reflowResult().rowLayouts[group.row.id]?.totalWidth ?? 0)}）
            </div>
            <For each={group.stalls}>
              {(stall) => {
                const mark = () => conflictMark(stall.id);
                return (
                  <div
                    class="list-item"
                    classList={{ selected: appStore.selection.id === stall.id }}
                    onClick={() => select(stall)}
                  >
                    <span class="cat-dot" style={{ background: hexOf(stall.category) }} />
                    <span class="no">{stall.stallNo}</span>
                    <span class="frame-name" title={getModule(appStore.project.catalog, stall.frameSku).name}>
                      {CATEGORY_LABEL[stall.category]} ·{' '}
                      {getModule(appStore.project.catalog, stall.frameSku).name}
                    </span>
                    <Show when={mark()}>
                      {(m) => <span class={`conflict-dot ${m().cls}`} title={m().title} />}
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        )}
      </For>
    </div>
  );
}
