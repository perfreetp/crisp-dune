/**
 * <slider-field> —— 带数值气泡的滑块字段（原生 Web Component）
 * 用法：<slider-field label="X 坐标" min="0" max="960" step="1" value="300" unit="px" accent="accent"></slider-field>
 * 监听原生 `input` / `change` 事件，读取 .value（number）。
 */

export class SliderField extends HTMLElement {
  private input!: HTMLInputElement;
  private valueEl!: HTMLElement;
  private _value = 0;
  private _digits = 2;
  private _unit = '';

  static get observedAttributes(): string[] {
    return ['label', 'min', 'max', 'step', 'value', 'unit', 'accent', 'digits'];
  }

  connectedCallback(): void {
    if (this.input) return;
    const label = this.getAttribute('label') ?? '';
    const min = Number(this.getAttribute('min') ?? 0);
    const max = Number(this.getAttribute('max') ?? 1);
    const step = Number(this.getAttribute('step') ?? 0.01);
    this._digits = Number(this.getAttribute('digits') ?? 2);
    this._unit = this.getAttribute('unit') ?? '';
    this._value = Number(this.getAttribute('value') ?? min);
    const accent = this.getAttribute('accent') ?? 'accent';

    this.className = 'field sm-slider-field';
    this.innerHTML = `
      <div class="field-label">
        <span class="sf-label"></span>
        <span class="field-value sf-value"></span>
      </div>
      <input type="range" class="sf-range ${accent === 'accent' ? '' : `track-${accent}`}" />
    `;
    (this.querySelector('.sf-label') as HTMLElement).textContent = label;
    this.valueEl = this.querySelector('.sf-value') as HTMLElement;
    this.input = this.querySelector('.sf-range') as HTMLInputElement;
    this.input.min = String(min);
    this.input.max = String(max);
    this.input.step = String(step);
    this.input.value = String(this._value);

    this.input.addEventListener('input', () => {
      this._value = Number(this.input.value);
      this.refresh();
      this.dispatchEvent(new CustomEvent('slide', { detail: { value: this._value }, bubbles: true }));
    });

    this.refresh();
  }

  attributeChangedCallback(name: string, _old: string | null, val: string | null): void {
    if (!this.input) return;
    if (name === 'value' && val !== null) {
      const v = Number(val);
      if (Number.isFinite(v) && Math.abs(v - this._value) > 1e-9) {
        this._value = v;
        this.input.value = String(v);
        this.refresh();
      }
    }
    if (name === 'min') this.input.min = val ?? '0';
    if (name === 'max') this.input.max = val ?? '1';
    if (name === 'step') this.input.step = val ?? '0.01';
    if (name === 'unit') {
      this._unit = val ?? '';
      this.refresh();
    }
    if (name === 'digits') {
      this._digits = Number(val ?? 2);
      this.refresh();
    }
    if (name === 'label') {
      const el = this.querySelector('.sf-label');
      if (el) el.textContent = val ?? '';
    }
  }

  get value(): number {
    return this._value;
  }

  set value(v: number) {
    this._value = v;
    if (this.input) this.input.value = String(v);
    this.refresh();
  }

  /** 外部同步时调用（避免与正在拖拽的用户冲突） */
  syncValue(v: number): void {
    if (document.activeElement === this.input) return;
    if (Math.abs(v - this._value) < 1e-9) return;
    this._value = v;
    this.input.value = String(v);
    this.refresh();
  }

  private refresh(): void {
    if (!this.valueEl || !this.input) return;
    const min = Number(this.input.min);
    const max = Number(this.input.max);
    const pct = max === min ? 0 : ((this._value - min) / (max - min)) * 100;
    this.input.style.setProperty('--fill', `${pct}%`);
    const shown = this._digits === 0 ? String(Math.round(this._value)) : this._value.toFixed(this._digits);
    this.valueEl.textContent = `${shown}${this._unit}`;
  }
}

export function registerControls(): void {
  if (!customElements.get('slider-field')) {
    customElements.define('slider-field', SliderField);
  }
}
