// 顶部工具条:撤销重做、持久化、三个导出(PNG/CSV/JSON)。
import { Show } from 'solid-js';
import { actions, reflowResult } from '@/state/actions';
import { appStore } from '@/state/store';
import { buildBomCsv } from '@/export/csv';
import { buildStallGridJson } from '@/export/jsonReport';
import { downloadDataUrl, downloadText } from '@/export/download';
import { fmtTime } from './format';

interface Props {
  capturePng: (() => string) | null;
}

export default function Toolbar(props: Props) {
  const exportPng = (): void => {
    if (!props.capturePng) return;
    downloadDataUrl('assembly.png', props.capturePng());
  };

  const exportCsv = (): void => {
    downloadText(
      'bom.csv',
      buildBomCsv(appStore.project, reflowResult()),
      'text/csv;charset=utf-8',
    );
  };

  const exportJson = (): void => {
    downloadText(
      'stall-grid.json',
      JSON.stringify(buildStallGridJson(appStore.project, reflowResult()), null, 2),
      'application/json',
    );
  };

  const reset = (): void => {
    if (window.confirm('确认重置为样例项目?当前未导出的本地修改将丢失。')) {
      actions.resetToSample();
    }
  };

  return (
    <header class="toolbar">
      <span class="title">市集摊位拼装工具</span>

      <div class="group">
        <button onClick={() => actions.undo()} disabled={!actions.canUndo()}>
          撤销
        </button>
        <button onClick={() => actions.redo()} disabled={!actions.canRedo()}>
          重做
        </button>
      </div>

      <div class="group">
        <button onClick={() => actions.persist()}>保存到本地</button>
        <button onClick={reset}>重置样例</button>
        <Show when={appStore.meta.lastSavedAt !== null}>
          <span class="saved-hint">已保存 {fmtTime(appStore.meta.lastSavedAt ?? 0)}</span>
        </Show>
      </div>

      <div class="group">
        <button class="primary" onClick={exportPng} disabled={props.capturePng === null}>
          导出拼装示意 PNG
        </button>
        <button onClick={exportCsv}>导出棚架备料 CSV</button>
        <button onClick={exportJson}>导出柱网落点 JSON</button>
      </div>
    </header>
  );
}
