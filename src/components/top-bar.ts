import { store } from '../core/store';

/**
 * <top-bar> —— 顶栏：品牌 / 工程名 / 协同状态 / 撤销重做 / 导出
 */
export class TopBar extends HTMLElement {
  private nameInput!: HTMLInputElement;
  private collabText!: HTMLElement;
  private collabPill!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private unsub: (() => void) | null = null;

  connectedCallback(): void {
    if (this.querySelector('.topbar')) return;
    const collabSupported = typeof BroadcastChannel !== 'undefined';
    this.innerHTML = `
      <header class="topbar">
        <div class="brand">
          <span class="brand-logo">
            <svg width="20" height="20" viewBox="0 0 32 32">
              <path d="M16 2c2 6-4 8-4 14a4 4 0 0 0 8 0c0-2-1-3-1-5 4 3 7 7 7 12a10 10 0 1 1-20 0C6 16 12 12 16 2z" fill="#ff8a3d"/>
              <path d="M16 14c1 3-2 4-2 7a2.4 2.4 0 0 0 4.8 0c0-1.4-.7-2-.7-3 2 2 3.4 3.6 3.4 6a5.5 5.5 0 1 1-11 0c0-4 4-6 5.5-10z" fill="#ffd166"/>
            </svg>
          </span>
          <span class="brand-text">
            <span class="name">星火工坊 · 场景动效工具</span>
            <span class="sub">原生 TypeScript · Web Components · Konva 时间轴</span>
          </span>
        </div>

        <input class="project-name-input" data-top="name" value="${store.state.projectName}" aria-label="工程名称" />

        <span class="topbar-spacer"></span>

        <div class="collab-pill ${collabSupported ? '' : 'offline'}" data-top="collab">
          <span class="pulse"></span>
          <span data-top="collab-text">${collabSupported ? '协同同步中' : '单机模式'}</span>
        </div>

        <button class="icon-btn" data-top="undo" title="撤销 (Ctrl+Z)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>
        </button>
        <button class="icon-btn" data-top="redo" title="重做 (Ctrl+Y)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/></svg>
        </button>
        <button class="btn btn-primary" data-top="export">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>
          导出交接
        </button>
      </header>
    `;

    this.nameInput = this.querySelector('[data-top="name"]') as HTMLInputElement;
    this.collabText = this.querySelector('[data-top="collab-text"]') as HTMLElement;
    this.collabPill = this.querySelector('[data-top="collab"]') as HTMLElement;
    this.undoBtn = this.querySelector('[data-top="undo"]') as HTMLButtonElement;
    this.redoBtn = this.querySelector('[data-top="redo"]') as HTMLButtonElement;

    this.nameInput.addEventListener('input', () => {
      store.liveMutate((d) => {
        d.projectName = this.nameInput.value || '未命名工程';
      });
    });
    this.nameInput.addEventListener('change', () => store.afterInteraction());

    this.undoBtn.addEventListener('click', () => store.undo());
    this.redoBtn.addEventListener('click', () => store.redo());
    this.querySelector('[data-top="export"]')?.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('sm:open-export', { detail: { tab: 'json' } }));
    });

    this.unsub = store.subscribe((e) => {
      if (e.kind === 'history') this.syncHistory();
      if (e.kind === 'peers' || e.kind === 'role' || e.kind === 'change') this.syncCollab();
      if (e.kind === 'change' && document.activeElement !== this.nameInput) {
        if (this.nameInput.value !== store.state.projectName) this.nameInput.value = store.state.projectName;
      }
    });

    this.syncHistory();
    this.syncCollab();
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  private syncHistory(): void {
    this.undoBtn.disabled = !store.canUndo();
    this.redoBtn.disabled = !store.canRedo();
  }

  private syncCollab(): void {
    const supported = typeof BroadcastChannel !== 'undefined';
    if (!supported) {
      this.collabText.textContent = '单机模式';
      this.collabPill.classList.add('offline');
      return;
    }
    const n = store.peers.length + 1;
    this.collabText.textContent = n > 1 ? `双人协同 · ${n} 个标签页在线` : '协同就绪 · 1 个标签页';
    this.collabPill.classList.remove('offline');
  }
}

export function registerTopBar(): void {
  if (!customElements.get('top-bar')) {
    customElements.define('top-bar', TopBar);
  }
}
