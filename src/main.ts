import './components/zone-map.js';
import './components/control-panel.js';
import './components/work-point-panel.js';
import { store } from './store.js';
import { exportForLinePlanning } from './export.js';

// 示例作业点(工艺清单占位,可在面板中导入真实清单)
store.setPoints([
  { id: crypto.randomUUID(), name: '焊点A', x: 0.85, y: 0.25, z: 0.65 },
  { id: crypto.randomUUID(), name: '焊点B', x: 0.6, y: -0.55, z: 0.5 },
  { id: crypto.randomUUID(), name: '装配位', x: -0.45, y: 0.7, z: 0.45 },
  { id: crypto.randomUUID(), name: '检测位', x: 0.2, y: 0.1, z: 1.1 },
  { id: crypto.randomUUID(), name: '上下料', x: 1.15, y: 0.0, z: 0.35 },
]);

document.getElementById('export-btn')?.addEventListener('click', () => exportForLinePlanning());

// 首次扫掠
store.recompute();
