import './styles.css';
import './components/ps-app';
import { studio } from './core/studio';

// 自动化 / 验收脚本入口：window.__PS__ 提供稳定的动作 API
(window as any).__PS__ = studio.toAPI();
(window as any).__STUDIO__ = studio;

console.info(
  '%cPixel Scene Studio ready%c ｜ 原生 TS + Web Components + ECharts\n' +
  '自动化 API: window.__PS__（runSelfCheck / loadBugScenario / fixArmOrder / loadStressScene / buildExportFiles …）',
  'color:#f2b134;font-weight:bold', 'color:#7fd8c4',
);
