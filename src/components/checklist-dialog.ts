import { studio } from '../core/studio';
import { runAcceptanceChecks, reportToMarkdown } from '../core/selfcheck';
import { downloadText } from '../core/exporter';
import type { CheckReport } from '../core/types';

class PsChecklistDialog extends HTMLElement {
  private report: CheckReport | null = null;
  private running = false;
  private progressMsg = '';

  connectedCallback() {
    this.className = 'ps-modal-overlay';
    this.hidden = true;
    this.innerHTML = `
      <div class="ps-modal ps-check-modal" role="dialog" aria-modal="true" aria-label="验收清单">
        <header class="ps-modal-h">
          <h2>验收清单 · 自查</h2>
          <button type="button" class="modal-close" data-close aria-label="关闭">✕</button>
        </header>
        <div class="ps-modal-body" data-role="body"></div>
        <footer class="ps-modal-f">
          <span class="ck-summary" data-role="summary"></span>
          <button type="button" class="ps-btn" data-action="download-report" hidden>下载自查报告 .md</button>
          <button type="button" class="ps-btn ps-btn-primary" data-action="run">运行全部自查</button>
        </footer>
      </div>`;
    this.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-close]') || e.target === this) this.toggleOpen(false);
      const run = (e.target as HTMLElement).closest('[data-action="run"]');
      if (run) this.run();
      const dl = (e.target as HTMLElement).closest('[data-action="download-report"]');
      if (dl && this.report) downloadText(reportToMarkdown(this.report), '验收自查报告.md');
    });
    this.renderBody();
  }

  toggleOpen(open?: boolean) {
    this.hidden = open === undefined ? !this.hidden : !open;
    if (!this.hidden) this.renderBody();
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    this.report = null;
    this.progressMsg = '初始化…';
    this.renderBody();
    try {
      this.report = await runAcceptanceChecks(studio, (m) => { this.progressMsg = m; this.renderBody(); });
      (window as any).__LAST_CHECK__ = this.report;
      document.querySelector('ps-topbar')?.dispatchEvent(new Event('ps-check-updated'));
      studio.emit();
    } finally {
      this.running = false;
      this.renderBody();
    }
  }

  private renderBody() {
    const body = this.querySelector<HTMLElement>('[data-role="body"]')!;
    const summary = this.querySelector<HTMLElement>('[data-role="summary"]')!;
    const dlBtn = this.querySelector<HTMLButtonElement>('[data-action="download-report"]')!;
    if (this.running) {
      body.innerHTML = `<div class="ck-running"><span class="spin"></span><p>${this.progressMsg || '正在自查…'}</p>
        <p class="muted">压测项会临时载入 1200 装饰 + 8 粒子层场景，结束后自动恢复示例场景，约 10 秒。</p></div>`;
      summary.textContent = '自查运行中…';
      dlBtn.hidden = true;
      return;
    }
    if (!this.report) {
      body.innerHTML = `
        <p class="ck-intro">按题目验收清单逐项自动检查（含真实拖拽 API、合并颜色审计、1200/8 压测帧率、第37格层级复盘、导出包校验）：</p>
        <ul class="ck-plain">
          <li>原生 TypeScript + Web Components + ECharts 渲染层</li>
          <li>左色板/块库 · 中 ECharts 画布 · 右图层与绘制顺序</li>
          <li>像素密度 / 色板范围 / 镜头需求规格齐备</li>
          <li>拖入像素块自动建层；图层可拖动排序并即时生效</li>
          <li>同色系合并减批次、颜色不串、合并状态可识别</li>
          <li>粒子密度/扩散可调；1200 装饰 + 8 粒子层流畅</li>
          <li>第 37 格左臂顺序故障可复现、叠图对比、拖层修复</li>
          <li>导出分层规范命名资源 + 拼装说明 + 主美色板约定</li>
        </ul>`;
      summary.textContent = '尚未运行';
      dlBtn.hidden = true;
      return;
    }
    const r = this.report;
    const passN = r.items.filter((i) => i.pass).length;
    summary.innerHTML = `<b class="${r.allPass ? 'text-ok' : 'text-bad'}">${r.allPass ? '全部通过' : '存在未通过项'}</b> ${passN}/${r.items.length}`;
    dlBtn.hidden = false;
    body.innerHTML = `
      <div class="ck-banner ${r.allPass ? 'ck-banner-ok' : 'ck-banner-bad'}">
        ${r.allPass ? '✅ 验收清单全部通过，可以交付引擎程序' : '⚠️ 有检查项未通过，请按明细修复后重跑'}
        <span>${new Date(r.generatedAt).toLocaleString('zh-CN')}</span>
      </div>
      <ol class="ck-items">
        ${r.items.map((i, idx) => `
          <li class="ck-item ${i.pass ? 'pass' : 'fail'}">
            <span class="ck-icon">${i.pass ? '✓' : '✕'}</span>
            <div class="ck-content">
              <div class="ck-title">${idx + 1}. ${i.title} <em>${i.auto ? '自动' : '手动'}</em></div>
              <div class="ck-detail">${i.detail}</div>
              ${i.metrics ? `<div class="ck-metrics">${i.metrics}</div>` : ''}
            </div>
          </li>`).join('')}
      </ol>`;
  }
}

customElements.define('ps-checklist-dialog', PsChecklistDialog);
export { PsChecklistDialog };
