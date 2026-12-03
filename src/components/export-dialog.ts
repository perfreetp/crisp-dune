import { studio } from '../core/studio';
import { buildExportZip, downloadBlob, downloadText } from '../core/exporter';
import { paletteConventionMarkdown, assemblyGuideMarkdown, sceneJsonManifest } from '../core/docs';

class PsExportDialog extends HTMLElement {
  private busy = false;
  connectedCallback() {
    this.className = 'ps-modal-overlay';
    this.hidden = true;
    this.innerHTML = `
      <div class="ps-modal ps-export-modal" role="dialog" aria-modal="true" aria-label="导出资源">
        <header class="ps-modal-h">
          <h2>导出角色场景资源与交付文档</h2>
          <button type="button" class="modal-close" data-close aria-label="关闭">✕</button>
        </header>
        <div class="ps-modal-body">
          <p class="export-intro">导出内容由当前场景（<b data-role="project"></b>）实时生成：分层 @4x 像素 PNG、<code>scene.json</code> 总清单（图层顺序/实例变换/合并审计/粒子参数/40格姿势表）、两份中文交付文档。</p>
          <div class="export-grid">
            <button type="button" class="export-card export-primary" data-action="zip">
              <span class="export-icon">📦</span>
              <span class="export-title">下载完整资源包 ZIP</span>
              <span class="export-desc">layers/ · deco/ · batches/ · fx/ · scene.json · docs/</span>
              <span class="export-state" data-role="zip-state"></span>
            </button>
            <button type="button" class="export-card" data-action="json">
              <span class="export-icon">🧾</span>
              <span class="export-title">scene.json 场景清单</span>
              <span class="export-desc">引擎程序读取的分层/命名/顺序/参数清单</span>
            </button>
            <button type="button" class="export-card" data-action="guide">
              <span class="export-icon">🛠️</span>
              <span class="export-title">拼装说明.md</span>
              <span class="export-desc">导入设置、层级搭建、合并接法、第37格规则</span>
            </button>
            <button type="button" class="export-card" data-action="palette">
              <span class="export-icon">🎨</span>
              <span class="export-title">色板与图层约定.md</span>
              <span class="export-desc">给主美：36 色色板、像素密度、命名与顺序约定</span>
            </button>
          </div>
          <p class="export-note">提示：仓库 <code>docs/</code> 内已备有同版本文档；验收自查报告可在「验收清单」弹窗运行后下载。</p>
        </div>
        <footer class="ps-modal-f">
          <span class="muted" data-role="count"></span>
          <button type="button" class="ps-btn" data-close>关闭</button>
        </footer>
      </div>`;
    this.addEventListener('click', this.onClick);
  }

  toggleOpen(open?: boolean) {
    this.hidden = open === undefined ? !this.hidden : !open;
    if (!this.hidden) {
      this.querySelector<HTMLElement>('[data-role="project"]')!.textContent = studio.state.projectName;
      this.querySelector<HTMLElement>('[data-role="count"]')!.textContent =
        `当前：${studio.decorationCount()} 装饰 · ${studio.particleLayers().length} 粒子层 · ${Object.keys(studio.state.groups).length} 合并组 · ${studio.getBatchCount()} 批次`;
    }
  }

  private onClick = async (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-close]') || e.target === this) { this.toggleOpen(false); return; }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action!;
    if (action === 'json') {
      const json = sceneJsonManifest(
        { state: studio.state, batchCount: studio.getBatchCount(), fps: studio.getFps() },
        undefined,
      );
      downloadText(json, 'scene.json', 'application/json');
      studio.pushToast('已导出 scene.json', 'ok');
    } else if (action === 'guide') {
      downloadText(assemblyGuideMarkdown(), '拼装说明.md');
      studio.pushToast('已导出 拼装说明.md', 'ok');
    } else if (action === 'palette') {
      downloadText(paletteConventionMarkdown(), '色板与图层约定.md');
      studio.pushToast('已导出 色板与图层约定.md', 'ok');
    } else if (action === 'zip') {
      if (this.busy) return;
      this.busy = true;
      const stateEl = this.querySelector<HTMLElement>('[data-role="zip-state"]')!;
      btn.disabled = true;
      stateEl.textContent = '正在栅格化分层 PNG 并打包…';
      try {
        const blob = await buildExportZip(studio);
        downloadBlob(blob, 'pixel-scene-46911-资源包.zip');
        stateEl.textContent = `已生成 ${(blob.size / 1024 / 1024).toFixed(2)} MB`;
        studio.pushToast('资源包 ZIP 已开始下载', 'ok');
      } catch (err) {
        stateEl.textContent = '打包失败';
        studio.pushToast(`导出失败：${(err as Error).message}`, 'error');
      } finally {
        this.busy = false;
        btn.disabled = false;
      }
    }
  };
}

customElements.define('ps-export-dialog', PsExportDialog);
export { PsExportDialog };
