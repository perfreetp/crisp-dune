import { studio } from '../core/studio';

class PsTopbar extends HTMLElement {
  private unsub: (() => void) | null = null;
  private unstats: (() => void) | null = null;
  connectedCallback() {
    this.className = 'ps-topbar';
    this.innerHTML = `
      <div class="ps-brand">
        <span class="ps-logo" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <div class="ps-brand-text">
          <strong>像素场景拼搭工坊</strong>
          <small>Pixel Scene Studio · 原生 TypeScript / Web Components / ECharts</small>
        </div>
      </div>
      <div class="hud ps-hud" aria-live="polite">
        <span class="hud-chip" title="渲染帧率（rAF 实测）"><b data-hud-fps>--</b> FPS</span>
        <span class="hud-chip" title="当前绘制批次 = 顶层图层/合并组数量（ECharts series 数）"><b data-hud-batches>0</b> 批次</span>
        <span class="hud-chip" title="像素装饰数量 / 上限 1200"><b data-hud-deco>0</b>/1200 装饰</span>
        <span class="hud-chip" title="粒子层数量 / 上限 8"><b data-hud-fx>0</b>/8 粒子层</span>
      </div>
      <div class="ps-top-actions">
        <button class="ps-btn" data-action="load-curated" type="button" title="回到打开时的阿偶小院成品场景">示例场景</button>
        <button class="ps-btn ps-btn-warn" data-action="load-bug" type="button" title="载入第37格左臂层级错误 + 叠上一格的复盘态">第37格复盘</button>
        <button class="ps-btn" data-action="load-stress" type="button" title="1200 装饰 + 8 粒子层压测并采样帧率">性能压测</button>
        <button class="ps-btn" data-action="open-checklist" type="button"><span class="ck-dot" data-ck-dot></span>验收清单</button>
        <button class="ps-btn ps-btn-primary" data-action="open-export" type="button">导出资源包</button>
      </div>`;
    this.addEventListener('click', this.onClick);
    this.unsub = studio.subscribe(() => this.syncHud());
    this.unstats = studio.onStats(() => this.syncHud());
    this.syncHud();
  }
  disconnectedCallback() {
    this.removeEventListener('click', this.onClick);
    this.unsub?.(); this.unstats?.();
  }
  private onClick = (e: MouseEvent) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'load-curated') studio.loadCuratedScene();
    else if (action === 'load-bug') studio.loadBugScenario();
    else if (action === 'load-stress') {
      btn.disabled = true;
      const old = btn.textContent;
      btn.textContent = '压测采样中…';
      studio.loadStressScene().then((r) => {
        studio.pushToast(`压测完成：合并前 ${r.fpsBeforeMerge} FPS / ${r.batchesBeforeMerge} 批次，合并后 ${r.fpsAfterMerge} FPS / ${r.batchesAfterMerge} 批次`, r.fpsBeforeMerge >= 45 ? 'ok' : 'warn');
        btn.disabled = false; btn.textContent = old;
      });
    } else if (action === 'open-checklist') {
      (document.querySelector('ps-checklist-dialog') as unknown as { toggleOpen: (open?: boolean) => void } | null)?.toggleOpen(true);
    } else if (action === 'open-export') {
      (document.querySelector('ps-export-dialog') as unknown as { toggleOpen: (open?: boolean) => void } | null)?.toggleOpen(true);
    }
  };
  syncHud() {
    const s = studio.state;
    const fps = studio.getFps();
    const set = (sel: string, v: string) => { const el = this.querySelector(sel); if (el) el.textContent = v; };
    set('[data-hud-fps]', fps ? String(fps) : '--');
    set('[data-hud-batches]', String(studio.getBatchCount()));
    set('[data-hud-deco]', String(studio.decorationCount()));
    set('[data-hud-fx]', String(studio.particleLayers().length));
    const dot = this.querySelector<HTMLElement>('[data-ck-dot]');
    if (dot) {
      const last = (window as any).__LAST_CHECK__ as { allPass?: boolean } | undefined;
      dot.dataset.state = last ? (last.allPass ? 'pass' : 'fail') : 'idle';
    }
    document.title = `${s.projectName} · 像素场景拼搭工坊`;
  }
}

customElements.define('ps-topbar', PsTopbar);
export { PsTopbar };
