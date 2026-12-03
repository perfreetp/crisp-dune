// 右栏容器:按 selection 切换摊位属性 / 排属性 / 空提示。
import { Show } from 'solid-js';
import { appStore } from '@/state/store';
import StallPropertiesPanel from './StallPropertiesPanel';
import RowPropertiesPanel from './RowPropertiesPanel';

export default function RightPanel() {
  return (
    <aside class="panel right">
      <Show when={appStore.selection.kind === 'stall' && appStore.selection.id}>
        <StallPropertiesPanel />
      </Show>
      <Show when={appStore.selection.kind === 'row' && appStore.selection.id}>
        <RowPropertiesPanel rowId={appStore.selection.id ?? ''} />
      </Show>
      <Show when={appStore.selection.kind === 'none'}>
        <div class="empty-text">
          选择一个摊位查看模块与尺寸,
          <br />
          或在左侧「排」标签选中整排做模板替换。
        </div>
      </Show>
    </aside>
  );
}
