// 右栏·排属性:整排模板替换(场景 5:临街排整体换带背板双开间)。
import { Show, createMemo } from 'solid-js';
import { actions } from '@/state/actions';
import { appStore } from '@/state/store';

interface Props {
  rowId: string;
}

export default function RowPropertiesPanel(props: Props) {
  const row = createMemo(() => appStore.project.rows[props.rowId]);

  const applyDoubleWithBackboard = (): void => {
    actions.applyRowTemplate(props.rowId, { frameSku: 'FR-D-R', backboardSku: 'BB-DOUBLE' });
  };

  const applySingleStandard = (): void => {
    actions.applyRowTemplate(props.rowId, { frameSku: 'FR-S-STD' });
  };

  return (
    <div class="props">
      <h3>{row().side === 'NORTH' ? '北排' : '南排'}（{row().role === 'STREET' ? '临街排' : '内侧排'}）</h3>

      <div class="section">
        <h4>整排模块模板</h4>
        <div class="template-btns">
          <button class="primary" onClick={applyDoubleWithBackboard}>
            整排换带背板双开间
            <span class="sub">FR-D-R + BB-DOUBLE,宽度按 2 bay 翻倍,接缝重新校验</span>
          </button>
          <button onClick={applySingleStandard}>
            整排恢复单开间标准
            <span class="sub">FR-S-STD,不带背板,便于回退演示</span>
          </button>
        </div>
      </div>

      <div class="section">
        <h4>说明</h4>
        <Show
          when={row().role === 'STREET'}
          fallback={<div class="row-meta">该排为内侧排,模板操作只影响本排。</div>}
        >
          <div class="row-meta">
            临街排换成连续 FR-D-R 后,相邻双开间的扩展口方向会出现连接件错位(接缝转红),
            可在摊位属性里把对应摊位改为 FR-D-L(左扩展口)消除,属预期校验行为。
          </div>
        </Show>
      </div>
    </div>
  );
}
