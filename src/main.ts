/** 入口：注册全部自定义元素，预载 opentype 字体 */
import './styles.css';
import { fontService } from './lib/font-service.ts';
import { AppShell } from './components/app-shell.ts';
import { SidePanel } from './components/side-panel.ts';
import { PlateCanvas } from './components/plate-canvas.ts';
import { OverlayDialog } from './components/overlay-dialog.ts';
import { DetailLoupe } from './components/detail-loupe.ts';
import { ValidationPanel } from './components/validation-panel.ts';
import { GeometryEditor } from './components/geometry-editor.ts';

customElements.define('side-panel', SidePanel);
customElements.define('plate-canvas', PlateCanvas);
customElements.define('overlay-dialog', OverlayDialog);
customElements.define('detail-loupe', DetailLoupe);
customElements.define('validation-panel', ValidationPanel);
customElements.define('geometry-editor', GeometryEditor);
customElements.define('app-shell', AppShell);

void fontService.load().catch(err => console.warn('opentype 字体预载失败，导出转曲前会重试', err));

const boot = document.createElement('app-shell');
document.body.appendChild(boot);
