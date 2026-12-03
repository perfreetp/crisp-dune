import { store } from '../store.js';
import { ROBOT_PRESETS } from '../robot/presets.js';
import type { SweepParams } from '../types.js';

const css = `
  :host { display: block; font: 13px/1.5 system-ui, sans-serif; color: #e6e9f0; }
  h2 { font-size: 13px; margin: 14px 0 8px; color: #8b98b8; text-transform: uppercase; letter-spacing: .05em; }
  h2:first-child { margin-top: 0; }
  .row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  label { flex: 0 0 96px; color: #aab4cc; }
  input[type=number], select { flex: 1; min-width: 0; background: #121826; border: 1px solid #2a3550; color: #e6e9f0;
    border-radius: 4px; padding: 4px 6px; font: inherit; }
  input[type=range] { flex: 1; min-width: 0; }
  .val { flex: 0 0 52px; text-align: right; color: #8b98b8; font-variant-numeric: tabular-nums; }
  .progress { height: 4px; background: #1c2333; border-radius: 2px; overflow: hidden; margin: 10px 0 4px; }
  .progress > div { height: 100%; background: #00e5ff; width: 0%; transition: width .15s; }
  .stats { color: #8b98b8; font-size: 12px; min-height: 18px; }
  .computing { color: #00e5ff; }
`;

interface FieldDef {
  key: keyof SweepParams;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}

const SLIDERS: FieldDef[] = [
  { key: 'baseHeight', label: '底座高度', min: 0, max: 1.5, step: 0.05, unit: 'm' },
  { key: 'mountYawDeg', label: '安装偏航', min: -180, max: 180, step: 5, unit: '°' },
  { key: 'mountTiltDeg', label: '安装倾角', min: -90, max: 90, step: 5, unit: '°' },
  { key: 'stepDeg', label: '扫掠步长', min: 4, max: 30, step: 1, unit: '°' },
  { key: 'wristStepDeg', label: '腕部步长', min: 30, max: 120, step: 10, unit: '°' },
  { key: 'marginThreshold', label: '限位余量阈值', min: 0.02, max: 0.4, step: 0.01, unit: '' },
  { key: 'warnManip', label: '警示阈值', min: 0.05, max: 0.5, step: 0.01, unit: '' },
  { key: 'dangerManip', label: '危险阈值', min: 0.01, max: 0.3, step: 0.01, unit: '' },
];

/** <control-panel>:机型、底座、扫掠与阈值参数 */
export class ControlPanel extends HTMLElement {
  private rootEl!: ShadowRoot;

  connectedCallback() {
    this.rootEl = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = css;
    this.rootEl.append(style);

    this.section('机型与底座');
    const robotRow = document.createElement('div');
    robotRow.className = 'row';
    const robotLabel = document.createElement('label');
    robotLabel.textContent = '机器人型号';
    const select = document.createElement('select');
    for (const r of ROBOT_PRESETS) {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = r.name;
      select.append(opt);
    }
    select.value = store.params.robotId;
    select.onchange = () => store.updateParams({ robotId: select.value });
    robotRow.append(robotLabel, select);
    this.rootEl.append(robotRow);

    for (const f of SLIDERS.slice(0, 3)) this.rootEl.append(this.sliderRow(f));

    this.section('扫掠与分档');
    for (const f of SLIDERS.slice(3)) this.rootEl.append(this.sliderRow(f));

    this.section('高度切片');
    this.rootEl.append(this.sliceRow());

    const progress = document.createElement('div');
    progress.className = 'progress';
    const bar = document.createElement('div');
    progress.append(bar);
    const stats = document.createElement('div');
    stats.className = 'stats';
    this.rootEl.append(progress, stats);

    store.on('compute-started', () => {
      bar.style.width = '0%';
      stats.textContent = '扫掠计算中…';
      stats.className = 'stats computing';
    });
    store.on('compute-progress', () => {
      bar.style.width = `${(store.progress * 100).toFixed(0)}%`;
    });
    store.on('cells-changed', () => {
      bar.style.width = '100%';
      const s = store.lastStats;
      stats.className = 'stats';
      if (s) {
        stats.textContent = `${store.cells.size} 个分区单元 · ${s.sampleCount.toLocaleString()} 采样 · ${(s.elapsedMs / 1000).toFixed(1)}s`;
      }
    });
  }

  private section(title: string) {
    const h = document.createElement('h2');
    h.textContent = title;
    this.rootEl.append(h);
  }

  private sliderRow(f: FieldDef): HTMLElement {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('label');
    label.textContent = f.label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(f.min);
    input.max = String(f.max);
    input.step = String(f.step);
    input.value = String(store.params[f.key]);
    const val = document.createElement('span');
    val.className = 'val';
    const show = () => (val.textContent = `${Number(input.value)}${f.unit}`);
    show();
    input.oninput = () => {
      show();
      store.updateParams({ [f.key]: Number(input.value) } as Partial<SweepParams>);
    };
    row.append(label, input, val);
    return row;
  }

  private sliceRow(): HTMLElement {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('label');
    label.textContent = 'z 范围';
    const lo = document.createElement('input');
    lo.type = 'number';
    lo.step = '0.1';
    lo.placeholder = '-∞';
    const hi = document.createElement('input');
    hi.type = 'number';
    hi.step = '0.1';
    hi.placeholder = '+∞';
    const apply = () => {
      store.setSlice(lo.value === '' ? -Infinity : Number(lo.value), hi.value === '' ? Infinity : Number(hi.value));
    };
    lo.onchange = apply;
    hi.onchange = apply;
    row.append(label, lo, hi);
    return row;
  }
}

customElements.define('control-panel', ControlPanel);
