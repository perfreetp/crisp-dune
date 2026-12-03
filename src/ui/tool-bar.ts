// 顶部工具条：面切换、工具、视图、撤销重做、导入、导出
import { BaseComponent, PANEL_CSS } from './base';
import { store } from '../store';
import { exportAndDownload } from '../render/exporter';
import type { SideId, ToolId } from '../types';

const TOOLS: { id: ToolId; label: string; hint: string }[] = [
  { id: 'select', label: '选择/移动', hint: '拖动朱砂斑，双击删除' },
  { id: 'brush', label: '遮罩笔刷', hint: '在当前层刷出锈色范围' },
  { id: 'eraser', label: '橡皮擦', hint: '擦除当前层遮罩' },
  { id: 'addSpot', label: '朱砂点选', hint: '点击添加朱砂斑' },
  { id: 'pan', label: '缩放视图', hint: '滚轮以指针为锚点缩放' },
];

export class ToolBar extends BaseComponent {
  protected render(): void {
    const tool = store.activeTool;
    const side = store.activeSide;
    const hasImage = !!store.side.image;
    const anyImage = !!store.sides.obv.image || !!store.sides.rev.image;

    this.html(
      `
      <div class="bar">
        <div class="brand">钱币分层做锈 <span class="tag">Web Components · Fabric.js</span></div>
        <div class="group side-switch">
          <button data-action="side-obv" class="${side === 'obv' ? 'active' : ''}">正面</button>
          <button data-action="side-rev" class="${side === 'rev' ? 'active' : ''}">背面</button>
        </div>
        <div class="group tools">
          ${TOOLS.map(
            (t) =>
              `<button data-action="tool-${t.id}" class="${tool === t.id ? 'active' : ''}" title="${t.hint}">${t.label}</button>`,
          ).join('')}
        </div>
        <div class="group">
          <button data-action="undo" title="Ctrl+Z">撤销</button>
          <button data-action="redo" title="Ctrl+Y">重做</button>
        </div>
        <div class="group">
          <label class="chk"><input type="checkbox" data-action="toggle-geo" ${store.showGeometry ? 'checked' : ''}/> 几何参考线</label>
          <label class="chk"><input type="checkbox" data-action="toggle-thick" ${store.thicknessView ? 'checked' : ''}/> 厚度视图</label>
        </div>
        <div class="group right">
          <button data-action="import" class="primary">导入展开图</button>
          <input type="file" accept="image/*" hidden data-action="file" />
          <button data-action="export" ${anyImage ? '' : 'disabled'}>导出分层包</button>
        </div>
      </div>
      <div class="hint-line">${TOOLS.find((t) => t.id === tool)?.hint ?? ''} ${hasImage ? '' : '· 请先导入钱币正/背面展开图'}</div>
      `,
      PANEL_CSS + `
      .bar { display:flex; align-items:center; gap:14px; padding:8px 14px; background:var(--panel); border-bottom:1px solid var(--border); flex-wrap:wrap; }
      .brand { font-weight:700; font-size:14px; display:flex; align-items:center; gap:8px; }
      .group { display:flex; gap:6px; align-items:center; }
      .group.right { margin-left:auto; }
      .chk { display:flex; align-items:center; gap:5px; color:var(--fg-dim); white-space:nowrap; }
      .hint-line { padding:4px 16px; color:var(--fg-dim); font-size:11px; background:var(--bg); border-bottom:1px solid var(--border); }
      `,
    );

    this.bindActions({
      'side-obv': () => store.setSide('obv'),
      'side-rev': () => store.setSide('rev'),
      'tool-select': () => store.setTool('select'),
      'tool-brush': () => store.setTool('brush'),
      'tool-eraser': () => store.setTool('eraser'),
      'tool-addSpot': () => store.setTool('addSpot'),
      'tool-pan': () => store.setTool('pan'),
      undo: () => void store.undo(),
      redo: () => void store.redo(),
      'toggle-geo': (el) => {
        store.showGeometry = (el as HTMLInputElement).checked;
        store.emit();
      },
      'toggle-thick': (el) => store.toggleThicknessView((el as HTMLInputElement).checked),
      import: () => this.root.querySelector<HTMLInputElement>('[data-action="file"]')!.click(),
      file: (el) => {
        const input = el as HTMLInputElement;
        if (input.files?.[0]) void store.loadImage(store.activeSide, input.files[0]);
        input.value = '';
      },
      export: () => {
        exportAndDownload().catch((e) => alert(`导出失败：${(e as Error).message}`));
      },
    });
  }
}
