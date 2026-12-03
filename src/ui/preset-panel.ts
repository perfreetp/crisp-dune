// 坑口预设面板（需求 6）
import { BaseComponent, PANEL_CSS } from './base';
import { store } from '../store';
import { PIT_PRESETS } from '../util/presets';

export class PresetPanel extends BaseComponent {
  protected render(): void {
    this.html(
      `
      <div class="panel-section">
        <h3>② 坑口预设</h3>
        <p class="hint">载入同坑标准器的锈色分层方案，再按本枚钱实际情况微调遮罩与参数。遮罩笔迹不会被覆盖。</p>
        <div class="preset-list">
          ${PIT_PRESETS.map(
            (p) => `
            <button class="preset ${store.presetId === p.id ? 'active' : ''}" data-action="preset" data-id="${p.id}">
              <div class="preset-head">
                <span class="name">${p.name}</span>
                <span class="dots">
                  <i style="background:${p.green.colors.base}"></i>
                  <i style="background:${p.earth.colors.base}"></i>
                  <i style="background:${p.cinnabar.color}"></i>
                </span>
              </div>
              <span class="desc">${p.desc}</span>
            </button>`,
          ).join('')}
        </div>
      </div>`,
      PANEL_CSS + `
      .preset-list { display:flex; flex-direction:column; gap:8px; }
      .preset { text-align:left; padding:8px 10px; display:flex; flex-direction:column; gap:4px; }
      .preset-head { display:flex; justify-content:space-between; align-items:center; }
      .preset .name { font-weight:600; }
      .preset .desc { font-size:11px; color:var(--fg-dim); line-height:1.5; }
      .dots i { display:inline-block; width:12px; height:12px; border-radius:50%; margin-left:3px; border:1px solid rgba(255,255,255,.25); }
      `,
    );
    this.bindActions({
      preset: (el) => store.applyPreset(el.dataset.id!),
    });
  }
}
