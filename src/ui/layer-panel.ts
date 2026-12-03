// 锈层控制面板：贴骨绿锈 / 浮土锈（需求 2、3、5、7）
import { BaseComponent, PANEL_CSS } from './base';
import { store } from '../store';
import type { BlendMode, BrushLayerId, BrushLayerParams } from '../types';
import { BLEND_MODES } from '../types';

const LAYER_META: Record<BrushLayerId, { title: string; sub: string }> = {
  green: { title: '③ 底层 · 贴骨绿锈', sub: '遮罩刷覆盖范围，厚度控制颜色深浅与颗粒密度' },
  earth: { title: '④ 中层 · 浮土锈', sub: '叠在绿锈之上，遮罩边缘羽化，模拟土锈自字口根部外漫' },
};

export class LayerPanel extends BaseComponent {
  private layerId: BrushLayerId;

  constructor(layerId: BrushLayerId) {
    super();
    this.layerId = layerId;
  }

  protected render(): void {
    const id = this.layerId;
    const p: BrushLayerParams = store.side[id];
    const active = store.activeLayer === id;
    const meta = LAYER_META[id];

    this.html(
      `
      <div class="panel-section layer ${active ? 'layer-active' : ''}" data-layer="${id}">
        <h3>
          <span class="swatch" style="background:${p.colors.base}"></span>${meta.title}
          ${active ? '<span class="tag">当前笔刷层</span>' : ''}
        </h3>
        <p class="hint">${meta.sub}</p>
        <div class="row">
          <label class="chk"><input type="checkbox" data-k="visible" ${p.visible ? 'checked' : ''}/> 显示</label>
          <button data-action="activate" class="grow ${active ? 'active' : ''}">${active ? '正在编辑此层' : '切换到此层编辑'}</button>
          <button data-action="clear" class="warn" title="清空本层遮罩">清空</button>
        </div>

        <label class="field">
          <span class="field-label"><span>厚度（颜色深浅 + 颗粒密度）</span><output>${(p.thickness * 100).toFixed(0)}%</output></span>
          <input type="range" data-k="thickness" min="0.05" max="1" step="0.01" value="${p.thickness}"/>
        </label>
        <label class="field">
          <span class="field-label"><span>层不透明度</span><output>${(p.opacity * 100).toFixed(0)}%</output></span>
          <input type="range" data-k="opacity" min="0.05" max="1" step="0.01" value="${p.opacity}"/>
        </label>
        <label class="field">
          <span class="field-label"><span>遮罩羽化</span><output>${p.feather.toFixed(0)}px</output></span>
          <input type="range" data-k="feather" min="0" max="80" step="1" value="${p.feather}"/>
        </label>

        <label class="field">
          <span class="field-label"><span>混合模式</span></span>
          <select data-k="blend">
            ${BLEND_MODES.map((m) => `<option value="${m.id}" ${p.blend === m.id ? 'selected' : ''}>${m.label}</option>`).join('')}
          </select>
        </label>

        <div class="sub">笔刷</div>
        <label class="field">
          <span class="field-label"><span>笔刷大小</span><output>${p.brushSize.toFixed(0)}px</output></span>
          <input type="range" data-k="brushSize" min="6" max="320" step="1" value="${p.brushSize}"/>
        </label>
        <label class="field">
          <span class="field-label"><span>笔刷硬度</span><output>${(p.brushHardness * 100).toFixed(0)}%</output></span>
          <input type="range" data-k="brushHardness" min="0.05" max="1" step="0.01" value="${p.brushHardness}"/>
        </label>

        <div class="sub">锈色（深 / 主 / 亮）</div>
        <div class="row colors">
          <label>深 <input type="color" data-k="deep" value="${p.colors.deep}"/></label>
          <label>主 <input type="color" data-k="base" value="${p.colors.base}"/></label>
          <label>亮 <input type="color" data-k="light" value="${p.colors.light}"/></label>
          <label class="grow field-grain">
            <span class="field-label" style="margin:0"><span>颗粒尺度</span><output>${p.grainScale.toFixed(1)}</output></span>
            <input type="range" data-k="grainScale" min="0.6" max="6" step="0.1" value="${p.grainScale}"/>
          </label>
        </div>

        <div class="sub">边界收束（字口 / 穿郭自动减淡）</div>
        <label class="field">
          <span class="field-label"><span>收束强度</span><output>${(p.guardStrength * 100).toFixed(0)}%</output></span>
          <input type="range" data-k="guardStrength" min="0" max="1" step="0.01" value="${p.guardStrength}"/>
        </label>
        <label class="field">
          <span class="field-label"><span>收束带宽</span><output>${p.guardWidth.toFixed(0)}px</output></span>
          <input type="range" data-k="guardWidth" min="2" max="90" step="1" value="${p.guardWidth}"/>
        </label>
      </div>
      `,
      PANEL_CSS + `
      .layer-active { box-shadow: inset 3px 0 0 var(--accent); }
      .chk { display:flex; align-items:center; gap:5px; color:var(--fg-dim); }
      .sub { font-size:11px; color:var(--accent-2); margin:10px 0 6px; border-top:1px dashed var(--border); padding-top:8px; }
      .colors label { display:flex; flex-direction:column; align-items:center; gap:4px; font-size:11px; color:var(--fg-dim); }
      .field-grain { min-width:120px; }
      select { background:#14161b; }
      `,
    );

    this.root.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
      const k = el.dataset.k!;
      el.addEventListener('input', () => {
        if (k === 'visible') {
          store.updateBrushParams(id, { visible: (el as HTMLInputElement).checked });
        } else if (k === 'blend') {
          store.updateBrushParams(id, { blend: (el as HTMLSelectElement).value as BlendMode });
        } else if (k === 'deep' || k === 'base' || k === 'light') {
          const colors = { ...store.side[id].colors, [k]: (el as HTMLInputElement).value };
          store.updateBrushParams(id, { colors });
        } else {
          store.updateBrushParams(id, { [k]: parseFloat((el as HTMLInputElement).value) } as Partial<BrushLayerParams>);
        }
      });
    });

    this.bindActions({
      activate: () => store.setActiveLayer(id),
      clear: () => {
        if (confirm(`清空${id === 'green' ? '贴骨绿锈' : '浮土锈'}遮罩？此操作可撤销。`)) store.clearMask(id);
      },
    });
  }
}
