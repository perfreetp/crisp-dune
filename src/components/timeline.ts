import { studio } from '../core/studio';
import { FRAME_COUNT, BUG_FRAME } from '../core/types';

class PsTimeline extends HTMLElement {
  private unsub: (() => void) | null = null;
  private lastFrame = -1;
  connectedCallback() {
    this.className = 'ps-timeline';
    this.addEventListener('click', this.onClick);
    this.addEventListener('input', this.onInput);
    this.unsub = studio.subscribe(() => this.render());
    this.render();
  }
  disconnectedCallback() { this.unsub?.(); }

  private onClick = (e: MouseEvent) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tl-action]');
    if (btn) {
      const a = btn.dataset.tlAction!;
      if (a === 'play') studio.togglePlay();
      else if (a === 'prev') studio.setFrame(studio.state.currentFrame <= 1 ? FRAME_COUNT : studio.state.currentFrame - 1);
      else if (a === 'next') studio.setFrame(studio.state.currentFrame >= FRAME_COUNT ? 1 : studio.state.currentFrame + 1);
      else if (a === 'overlay') studio.setOverlay(!studio.state.overlayPrev);
      else if (a === 'guide') studio.setGuide(!studio.state.showGuide);
      else if (a === 'bug37') studio.loadBugScenario();
      return;
    }
    const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-frame]');
    if (cell) studio.setFrame(Number(cell.dataset.frame));
  };

  private onInput = (e: Event) => {
    const range = e.target as HTMLInputElement;
    if (range.dataset.frameScrub !== undefined) {
      studio.setFrame(Number(range.value), true);
      const label = this.querySelector('[data-frame-label]');
      if (label) label.textContent = `${range.value} / ${FRAME_COUNT}`;
    }
  };

  private render() {
    const s = studio.state;
    const cells = Array.from({ length: FRAME_COUNT }, (_, i) => {
      const f = i + 1;
      const cls = ['frame-cell', f === s.currentFrame ? 'is-current' : '', f === BUG_FRAME ? 'is-bug' : ''].join(' ');
      return `<button type="button" class="${cls}" data-frame="${f}" title="第 ${f} 格${f === BUG_FRAME ? '（第37格故障格）' : ''}"><span>${f}</span>${f === BUG_FRAME ? '<i class="bug-flag">!</i>' : ''}</button>`;
    }).join('');
    this.innerHTML = `
      <div class="tl-controls">
        <button type="button" class="ps-btn ps-btn-sm ${s.playing ? 'is-playing' : ''}" data-tl-action="play" title="播放/暂停 12fps">${s.playing ? '⏸ 暂停' : '▶ 播放'}</button>
        <button type="button" class="ps-btn ps-btn-sm" data-tl-action="prev" title="上一格">‹</button>
        <button type="button" class="ps-btn ps-btn-sm" data-tl-action="next" title="下一格">›</button>
        <span class="tl-frame-label" data-frame-label>第 ${s.currentFrame} / ${FRAME_COUNT} 格</span>
        <input type="range" class="tl-scrub" min="1" max="${FRAME_COUNT}" step="1" value="${s.currentFrame}" data-frame-scrub aria-label="帧格" />
        <span class="tl-spacer"></span>
        <button type="button" class="ps-btn ps-btn-sm ${s.overlayPrev ? 'ps-btn-on' : ''}" data-tl-action="overlay" title="把上一格以青色洋葱皮叠在当前格上对比">◫ 叠上一格对比 ${s.overlayPrev ? '开' : '关'}</button>
        <button type="button" class="ps-btn ps-btn-sm ${s.showGuide ? 'ps-btn-on' : ''}" data-tl-action="guide" title="显示/隐藏灰模构图导览">▦ 灰模构图 ${s.showGuide ? '开' : '关'}</button>
        <button type="button" class="ps-btn ps-btn-sm ps-btn-warn" data-tl-action="bug37" title="载入第37格左臂层级故障复盘">⚑ 第37格复盘</button>
      </div>
      <div class="tl-strip" data-role="strip">${cells}</div>`;
    // 当前格变化时把对应格子滚动到 strip 中央（第37格复盘可见）
    if (s.currentFrame !== this.lastFrame) {
      this.lastFrame = s.currentFrame;
      const cur = this.querySelector<HTMLElement>(`.frame-cell[data-frame="${s.currentFrame}"]`);
      cur?.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
    }
  }
}

customElements.define('ps-timeline', PsTimeline);
export { PsTimeline };
