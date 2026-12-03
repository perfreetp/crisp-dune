// 通用滑块字段组件 <range-field>
import { BaseComponent } from './base';

export class RangeField extends BaseComponent {
  static observedAttributes = ['label', 'min', 'max', 'step', 'value', 'unit', 'disabled'];

  protected render(): void {
    const label = this.getAttribute('label') ?? '';
    const min = this.getAttribute('min') ?? '0';
    const max = this.getAttribute('max') ?? '1';
    const step = this.getAttribute('step') ?? '0.01';
    const value = this.getAttribute('value') ?? '0';
    const unit = this.getAttribute('unit') ?? '';
    const disabled = this.hasAttribute('disabled');
    const display = step.includes('.') ? (parseFloat(value) * 100).toFixed(0) + '%' : `${value}${unit}`;

    this.html(
      `
      <label class="field">
        <span class="field-label"><span>${label}</span><output>${display}</output></span>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" ${disabled ? 'disabled' : ''} />
      </label>`,
      `:host{display:block}`,
    );
    const input = this.root.querySelector('input')!;
    input.addEventListener('input', () => {
      this.setAttribute('value', input.value);
      this.dispatchEvent(new CustomEvent('change-value', { detail: parseFloat(input.value), bubbles: true, composed: true }));
    });
  }
}
