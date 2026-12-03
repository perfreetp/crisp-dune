// 底部主通道净宽状态条(场景 7 的 UI 面:只读展示;回收逻辑由 reflow 单测兜底)。
import { createMemo, Show } from 'solid-js';
import { reflowResult } from '@/state/actions';
import { useAisleStatus } from '@/state/selectors';
import { fmtM } from './format';

export default function AisleStatusBar() {
  const aisle = createMemo(useAisleStatus());
  const shifted = createMemo(() => reflowResult().aisle.shiftedRowIds);

  return (
    <footer class="aisle-bar">
      <span class={aisle().ok ? 'ok' : 'bad'}>
        <span
          class="status-dot"
          style={{ display: 'inline-block', background: aisle().ok ? 'var(--ok)' : 'var(--sev-error)' }}
        />
        {aisle().ok ? ' 主通道净宽达标' : ' 主通道净宽不足'}
      </span>
      <span class="dim">
        当前净宽 {fmtM(aisle().after)} / 最小要求 {fmtM(aisle().required)}
      </span>
      <Show when={shifted().length > 0}>
        <span class="bad">已触发整排回收:{shifted().join('、')}</span>
      </Show>
      <span class="dim" style={{ 'margin-left': 'auto' }}>
        柱网软吸附仅报告偏差,不修改立柱坐标
      </span>
    </footer>
  );
}
