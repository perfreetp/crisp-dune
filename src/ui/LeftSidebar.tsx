// 左栏容器:三个 tab 与对应面板。
import { Show } from 'solid-js';
import { actions } from '@/state/actions';
import { appStore } from '@/state/store';
import StallListPanel from './StallListPanel';
import RowPanel from './RowPanel';
import ConflictPanel from './ConflictPanel';

const TABS: Array<{ key: 'stall' | 'row' | 'conflict'; label: string }> = [
  { key: 'stall', label: '摊位' },
  { key: 'row', label: '排' },
  { key: 'conflict', label: '冲突' },
];

export default function LeftSidebar() {
  return (
    <aside class="panel left">
      <nav class="tabs">
        {TABS.map((t) => (
          <button
            class={appStore.ui.sidebarTab === t.key ? 'active' : ''}
            onClick={() => actions.setSidebarTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <Show when={appStore.ui.sidebarTab === 'stall'}>
        <StallListPanel />
      </Show>
      <Show when={appStore.ui.sidebarTab === 'row'}>
        <RowPanel />
      </Show>
      <Show when={appStore.ui.sidebarTab === 'conflict'}>
        <ConflictPanel />
      </Show>
    </aside>
  );
}
