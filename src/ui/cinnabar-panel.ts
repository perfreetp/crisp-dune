// 朱砂斑面板（需求 4、5、7）
import { BaseComponent, PANEL_CSS } from './base';
import { store } from '../store';
import type { BlendMode, CinnabarParams } from '../types';
import { BLEND_MODES } from '../types';

export class CinnabarPanel extends BaseComponent {
  protected render(): void {
    const p = store.side.cinnabar;
    const spots = store.side.spots;
    const selected = spots.find((s) => s.id === this.selectedId) ?? null;
    if (selected) this.selectedId = selected.id;

    this.html(
      `
      <div class="panel-section">
        <h3><span class="swatch" style="background:${p.color}"></span>⑤ 局部 · 朱砂斑</h3>
        <p class="hint">选择「朱砂点选」工具后在画布点击落斑；选择工具可拖动位置，双击斑块删除。</p>
        <div class="row">
          <label class="chk"><input type="checkbox" data-k="visible" ${p.visible ? 'checked' : ''}/> 显示层</label>
          <button data-action="add-tool" class="grow ${store.activeTool === 'addSpot' ? 'active' : ''}">点选落斑工具</button>
        </div>
        <label class="field">
          <span class="field-label"><span>层不透明度</span><output>${(p.opacity * 100).toFixed(0)}%</output></span>
          <input type="range" data-k="opacity" min="0.05" max="1" step="0.01" value="${p.opacity}"/>
        </label>
        <div class="row">
          <label class="inline-num grow">基色 <input type="color" data-k="color" value="${p.color}"/></label>
          <label class="grow field">
            <span class="field-label"><span>混合模式</span></span>
            <select data-k="blend">
              ${BLEND_MODES.map((m) => `<option value="${m.id}" ${p.blend === m.id ? 'selected' : ''}>${m.label}</option>`).join('')}
            </select>
          </label>
        </div>
        <label class="field">
          <span class="field-label"><span>边界收束强度</span><output>${(p.guardStrength * 100).toFixed(0)}%</output></span>
          <input type="range" data-k="guardStrength" min="0" max="1" step="0.01" value="${p.guardStrength}"/>
        </label>
        <label class="field">
          <span class="field-label"><span>收束带宽</span><output>${p.guardWidth.toFixed(0)}px</output></span>
          <input type="range" data-k="guardWidth" min="2" max="90" step="1" value="${p.guardWidth}"/>
        </label>

        <div class="sub">斑块列表（${spots.length}）</div>
        ${
          spots.length === 0
            ? '<p class="hint">尚无斑块。</p>'
            : `<div class="spot-list">
                ${spots
                  .map(
                    (s, i) => `
                  <div class="spot ${selected?.id === s.id ? 'sel' : ''}" data-action="pick" data-id="${s.id}">
                    <span class="idx">#${i + 1}</span>
                    <span class="grow">r=${s.radius.toFixed(0)} · α=${(s.opacity * 100).toFixed(0)}%</span>
                    <button data-action="del" data-id="${s.id}" title="删除">×</button>
                  </div>`,
                  )
                  .join('')}
              </div>`
        }

        ${
          selected
            ? `
          <div class="sub">选中斑块参数</div>
          <label class="field">
            <span class="field-label"><span>大小</span><output>${selected.radius.toFixed(0)}px</output></span>
            <input type="range" data-sk="radius" min="6" max="${(store.side.geometry?.diameter ?? 400) * 0.35}" step="1" value="${selected.radius}"/>
          </label>
          <label class="field">
            <span class="field-label"><span>透明度</span><output>${(selected.opacity * 100).toFixed(0)}%</output></span>
            <input type="range" data-sk="opacity" min="0.05" max="1" step="0.01" value="${selected.opacity}"/>
          </label>
          <label class="field">
            <span class="field-label"><span>边缘散点</span><output>${(selected.scatter * 100).toFixed(0)}%</output></span>
            <input type="range" data-sk="scatter" min="0" max="1" step="0.01" value="${selected.scatter}"/>
          </label>`
            : ''
        }
      </div>`,
      PANEL_CSS + `
      .chk { display:flex; align-items:center; gap:5px; color:var(--fg-dim); }
      .sub { font-size:11px; color:var(--accent-2); margin:10px 0 6px; border-top:1px dashed var(--border); padding-top:8px; }
      .inline-num { display:flex; align-items:center; gap:8px; }
      .spot-list { display:flex; flex-direction:column; gap:4px; max-height:160px; overflow:auto; }
      .spot { display:flex; align-items:center; gap:8px; padding:4px 8px; border:1px solid var(--border); border-radius:6px; background:var(--panel-2); cursor:pointer; }
      .spot.sel { border-color:var(--accent-2); }
      .spot .idx { color:var(--accent-2); font-family:var(--mono); font-size:11px; }
      .spot button { padding:0 7px; line-height:1.4; }
      select { background:#14161b; }
      `,
    );

    const id = this.selectedId;
    this.root.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
      el.addEventListener('input', () => {
        const k = el.dataset.k!;
        if (k === 'visible') store.updateCinnabar({ visible: (el as HTMLInputElement).checked });
        else if (k === 'blend') store.updateCinnabar({ blend: (el as HTMLSelectElement).value as BlendMode });
        else if (k === 'color') store.updateCinnabar({ color: (el as HTMLInputElement).value });
        else store.updateCinnabar({ [k]: parseFloat((el as HTMLInputElement).value) } as Partial<CinnabarParams>);
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-sk]').forEach((el) => {
      el.addEventListener('input', () => {
        if (!id) return;
        store.updateSpot(id, { [el.dataset.sk!]: parseFloat((el as HTMLInputElement).value) });
      });
    });
    this.bindActions({
      'add-tool': () => store.setTool('addSpot'),
      pick: (el) => {
        this.selectedId = el.dataset.id!;
        this.render();
      },
      del: (el) => {
        if (el.dataset.id === this.selectedId) this.selectedId = null;
        store.removeSpot(el.dataset.id!);
      },
    });
  }

  private selectedId: string | null = null;
}
