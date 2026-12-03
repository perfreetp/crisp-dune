import './styles/main.css';

import { registerControls } from './ui/controls';
import { registerTopBar } from './components/top-bar';
import { registerScenePanel } from './components/scene-panel';
import { registerStageView } from './components/stage-view';
import { registerTimelineEditor } from './components/timeline-view';
import { registerInspectorPanel } from './components/inspector-panel';
import { registerExportDialog } from './components/export-dialog';
import { registerAppShell } from './components/app-shell';

// 注册全部原生 Web Components（无框架）
registerControls();
registerTopBar();
registerScenePanel();
registerStageView();
registerTimelineEditor();
registerInspectorPanel();
registerExportDialog();
registerAppShell();

// 开发环境下便于调试：暴露 store
if (import.meta.env?.DEV) {
  const { store } = await import('./core/store');
  (window as unknown as { __studio?: unknown }).__studio = { store };
}
