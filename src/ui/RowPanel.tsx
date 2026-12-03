// 左栏·排 tab:两排概览,点击选中排(右栏出整排模板操作)。
import { For, createMemo } from 'solid-js';
import { actions, reflowResult } from '@/state/actions';
import { appStore } from '@/state/store';
import { useRows } from '@/state/selectors';
import { fmtM } from './format';

const ROLE_LABEL: Record<string, string> = {
  STREET: '临街排',
  INNER: '内侧排',
};

export default function RowPanel() {
  const rows = createMemo(useRows());

  return (
    <div class="tab-body">
      <For each={rows()}>
        {(group) => {
          const layout = () => reflowResult().rowLayouts[group.row.id];
          return (
            <div
              class="list-item"
              classList={{ selected: appStore.selection.id === group.row.id }}
              onClick={() => actions.selectRow(group.row.id)}
            >
              <div>
                <div class="no">
                  {group.row.side === 'NORTH' ? '北排' : '南排'}（{ROLE_LABEL[group.row.role]}）
                </div>
                <div class="row-meta">
                  {group.stalls.length} 摊 · 总宽 {fmtM(layout()?.totalWidth ?? 0)} · 基线 z=
                  {group.row.axis.baselineZ.toFixed(2)}
                </div>
                <div class="row-meta">
                  相对名义位置外移 {fmtM(Math.abs(layout()?.shiftZ ?? 0))}
                </div>
              </div>
            </div>
          );
        }}
      </For>
    </div>
  );
}
