import { store } from '../core/store';
import { deleteSelectedKeyframe } from '../core/actions';
import { showToast } from '../ui/toast';

/**
 * <scene-studio-app> —— 应用外壳：装配四大区域与导出弹窗，绑定全局快捷键。
 */
export class SceneStudioApp extends HTMLElement {
  connectedCallback(): void {
    if (this.childElementCount > 0) return;
    this.innerHTML = `
      <top-bar></top-bar>
      <scene-panel></scene-panel>
      <div class="studio-center">
        <stage-view></stage-view>
        <timeline-editor></timeline-editor>
      </div>
      <inspector-panel></inspector-panel>
      <export-dialog></export-dialog>
    `;

    store.init();

    document.addEventListener('keydown', this.onKeyDown);

    // 首次进入的引导提示
    setTimeout(() => {
      showToast('示例工程已就绪：2 秒循环 · 火光与旗帜关键帧已调好，空格播放预览', 'info', 3600);
    }, 500);
  }

  disconnectedCallback(): void {
    document.removeEventListener('keydown', this.onKeyDown);
  }

  private isFormTarget(t: EventTarget | null): boolean {
    const el = t as HTMLElement | null;
    if (!el || !el.tagName) return false;
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable;
  }

  private onKeyDown = (ev: KeyboardEvent): void => {
    const form = this.isFormTarget(ev.target);

    // 撤销 / 重做（输入框内不拦截，保留原生文本撤销）
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      if (form) return;
      ev.preventDefault();
      if (ev.shiftKey) store.redo();
      else store.undo();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
      if (form) return;
      ev.preventDefault();
      store.redo();
      return;
    }

    if (form) return;

    switch (ev.code) {
      case 'Space':
        // 焦点在按钮上时交给按钮原生点击，避免双重触发
        if ((ev.target as HTMLElement)?.tagName === 'BUTTON') return;
        ev.preventDefault();
        store.togglePlay();
        break;
      case 'ArrowLeft':
        ev.preventDefault();
        store.stepFrame(ev.shiftKey ? -10 : -1);
        break;
      case 'ArrowRight':
        ev.preventDefault();
        store.stepFrame(ev.shiftKey ? 10 : 1);
        break;
      case 'Delete':
      case 'Backspace': {
        if (store.selection?.kind === 'keyframe') {
          ev.preventDefault();
          deleteSelectedKeyframe();
        }
        break;
      }
      case 'Home':
        ev.preventDefault();
        store.pause();
        store.seek(0);
        break;
      case 'End':
        ev.preventDefault();
        store.pause();
        store.seek(store.totalFrames - 1);
        break;
    }
  };
}

export function registerAppShell(): void {
  if (!customElements.get('scene-studio-app')) {
    customElements.define('scene-studio-app', SceneStudioApp);
  }
}
