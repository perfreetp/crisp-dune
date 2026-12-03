/** 出片校验报告：错误阻断导出，警告提示复核 */
import { BaseComponent, sharedCss } from './base.ts';
import type { ValidationIssue } from '../types.ts';

const CSS = `
${sharedCss}
:host {
  position: fixed; inset: 0; background: rgba(15,23,42,.45);
  display: flex; align-items: center; justify-content: center; z-index: 60;
}
.dialog { width: min(680px, 92vw); max-height: 84vh; background: #fff; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 24px 60px rgba(0,0,0,.3); }
header { padding: 14px 18px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 10px; }
header h2 { font-size: 15px; flex: 1; }
.body { padding: 12px 18px; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
.issue { display: flex; gap: 10px; align-items: flex-start; border: 1px solid var(--line); border-radius: 8px; padding: 9px 12px; background: var(--panel-2); }
.issue .tag { flex-shrink: 0; margin-top: 1px; }
.issue .msg { font-size: 13px; line-height: 1.5; }
.summary { font-size: 13px; padding: 8px 4px; }
footer { padding: 12px 18px; border-top: 1px solid var(--line); display: flex; justify-content: flex-end; gap: 10px; }
.pass { text-align: center; padding: 36px 0; color: var(--ok); font-size: 15px; }
`;

export class ValidationPanel extends BaseComponent {
  open(issues: ValidationIssue[], onExport: () => void): void {
    this.adoptCss(CSS);
    const errors = issues.filter(i => i.level === 'error');
    const warnings = issues.filter(i => i.level === 'warning');
    this.shadow.innerHTML = `
      <div class="dialog" role="dialog" aria-modal="true">
        <header>
          <h2>导出前校验</h2>
          ${errors.length ? `<span class="tag error">${errors.length} 项错误</span>` : ''}
          ${warnings.length ? `<span class="tag warn">${warnings.length} 项警告</span>` : ''}
          ${!issues.length ? '<span class="tag ok">全部通过</span>' : ''}
        </header>
        <div class="body">
          ${!issues.length ? '<div class="pass">✓ 尺寸线未压字口，注记无重叠，可交付出版方排版</div>' : issues.map(i => `
            <div class="issue">
              <span class="tag ${i.level === 'error' ? 'error' : 'warn'}">${i.level === 'error' ? '错误' : '警告'}</span>
              <span class="msg">${i.message}${i.view ? ` <small class="unit">（${{ obverse: '正面', reverse: '背面', side: '侧视', detail: '特写' }[i.view]}）</small>` : ''}</span>
            </div>`).join('')}
        </div>
        <footer>
          <button data-act="close">${errors.length ? '返回修改' : '关闭'}</button>
          <button class="primary" data-act="export" ${errors.length ? 'disabled' : ''}>导出转曲 SVG（A4）</button>
        </footer>
      </div>
    `;
    this.shadow.querySelector('[data-act="close"]')!.addEventListener('click', () => this.remove());
    this.shadow.querySelector('[data-act="export"]')!.addEventListener('click', () => {
      if (!errors.length) { this.remove(); onExport(); }
    });
    if (!this.isConnected) document.body.appendChild(this);
  }
}

declare global {
  interface HTMLElementTagNameMap { 'validation-panel': ValidationPanel }
}
