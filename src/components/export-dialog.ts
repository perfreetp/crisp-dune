import { store } from '../core/store';
import { buildExportDocument, buildSpecMarkdown, downloadText } from '../core/exporter';
import { renderMarkdown } from '../ui/markdown';
import { showToast } from '../ui/toast';

type Tab = 'json' | 'md';

/**
 * <export-dialog> —— 导出交接弹窗
 * 两个页签：关键帧说明 JSON（程序挂状态机）/ 动效规范 Markdown（主美）。
 * 支持复制、下载；监听 window 的 `sm:open-export` 事件打开。
 */
export class ExportDialog extends HTMLElement {
  private overlay!: HTMLDivElement;
  private pre!: HTMLPreElement;
  private mdBody!: HTMLDivElement;
  private summary!: HTMLElement;
  private tab: Tab = 'json';
  private open = false;

  connectedCallback(): void {
    if (this.querySelector('.modal-overlay')) return;
    this.innerHTML = `
      <div class="modal-overlay" data-dialog="overlay" hidden>
        <div class="modal" role="dialog" aria-modal="true" aria-label="导出交接">
          <div class="modal-header">
            <div>
              <h2>📦 导出交接包</h2>
              <div class="modal-sub">关键帧说明 + 循环参数（程序） · 动效规范（主美归档）</div>
            </div>
            <button class="icon-btn modal-close" data-dialog="close" title="关闭 (Esc)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div class="modal-tabs">
            <button class="modal-tab active" data-tab="json">关键帧说明 JSON</button>
            <button class="modal-tab" data-tab="md">动效规范 Markdown</button>
          </div>
          <div class="modal-body">
            <pre class="export-pre" data-dialog="pre"></pre>
            <div class="md-body" data-dialog="md" hidden></div>
          </div>
          <div class="modal-footer">
            <div class="export-summary" data-dialog="summary"></div>
            <span class="spacer"></span>
            <button class="btn" data-dialog="copy">📋 复制内容</button>
            <button class="btn" data-dialog="download-md">⬇ 下载规范 .md</button>
            <button class="btn btn-primary" data-dialog="download-json">⬇ 下载 JSON</button>
          </div>
        </div>
      </div>
    `;

    this.overlay = this.querySelector('[data-dialog="overlay"]') as HTMLDivElement;
    this.pre = this.querySelector('[data-dialog="pre"]') as HTMLPreElement;
    this.mdBody = this.querySelector('[data-dialog="md"]') as HTMLDivElement;
    this.summary = this.querySelector('[data-dialog="summary"]') as HTMLElement;

    this.querySelector('[data-dialog="close"]')?.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (ev) => {
      if (ev.target === this.overlay) this.close();
    });

    this.querySelectorAll<HTMLButtonElement>('.modal-tab').forEach((b) => {
      b.addEventListener('click', () => this.switchTab(b.dataset.tab as Tab));
    });

    this.querySelector('[data-dialog="copy"]')?.addEventListener('click', () => this.copyCurrent());
    this.querySelector('[data-dialog="download-json"]')?.addEventListener('click', () => this.downloadJson());
    this.querySelector('[data-dialog="download-md"]')?.addEventListener('click', () => this.downloadMd());

    window.addEventListener('sm:open-export', ((ev: CustomEvent<{ tab?: Tab }>) => {
      this.openDialog(ev.detail?.tab ?? 'json');
    }) as EventListener);

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && this.open) this.close();
    });
  }

  private projectSlug(): string {
    return (store.state.projectName || 'scene-motion').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40);
  }

  openDialog(tab: Tab = 'json'): void {
    this.open = true;
    this.overlay.hidden = false;
    this.switchTab(tab);
  }

  close(): void {
    this.open = false;
    this.overlay.hidden = true;
  }

  private switchTab(tab: Tab): void {
    this.tab = tab;
    this.querySelectorAll<HTMLButtonElement>('.modal-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    const isMd = tab === 'md';
    this.pre.hidden = isMd;
    this.mdBody.hidden = !isMd;
    this.pre.classList.toggle('md', false);
    this.refresh();
  }

  private currentText(): string {
    if (this.tab === 'md') return buildSpecMarkdown(store.state);
    return JSON.stringify(buildExportDocument(store.state), null, 2);
  }

  private refresh(): void {
    const p = store.state;
    const doc = buildExportDocument(p);
    if (this.tab === 'md') {
      this.mdBody.innerHTML = renderMarkdown(buildSpecMarkdown(p));
    } else {
      this.pre.textContent = this.currentText();
    }
    this.summary.innerHTML = `
      <span class="sum-chip ${doc.loop.seamAligned ? 'ok' : ''}">循环 ${p.loop.durationSec}s / ${doc.loop.totalFrames}帧</span>
      <span class="sum-chip">节奏 ${p.rhythm.cyclesPerLoop} 周期</span>
      <span class="sum-chip ${doc.loop.seamAligned ? 'ok' : ''}">${doc.loop.seamAligned ? '首尾已对齐' : '首尾待对齐'}</span>
      <span class="sum-chip">${doc.tracks.length} 条轨道 · ${doc.tracks.reduce((n, t) => n + t.keyframes.length, 0)} 关键帧</span>
    `;
  }

  private async copyCurrent(): Promise<void> {
    const text = this.currentText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* ignore */
      }
      ta.remove();
    }
    showToast(this.tab === 'json' ? 'JSON 已复制到剪贴板' : '动效规范 Markdown 已复制', 'ok');
    window.dispatchEvent(new CustomEvent('sm:exported'));
  }

  private downloadJson(): void {
    const doc = buildExportDocument(store.state);
    downloadText(`scene-motion-${this.projectSlug()}-keyframes.json`, JSON.stringify(doc, null, 2), 'application/json');
    showToast('关键帧说明 JSON 已下载，可交给程序', 'ok', 2600);
    window.dispatchEvent(new CustomEvent('sm:exported'));
  }

  private downloadMd(): void {
    const md = buildSpecMarkdown(store.state);
    downloadText(`scene-motion-${this.projectSlug()}-animation-spec.md`, md, 'text/markdown');
    showToast('动效规范 Markdown 已下载，可发给主美', 'ok', 2600);
    window.dispatchEvent(new CustomEvent('sm:exported'));
  }
}

export function registerExportDialog(): void {
  if (!customElements.get('export-dialog')) {
    customElements.define('export-dialog', ExportDialog);
  }
}
