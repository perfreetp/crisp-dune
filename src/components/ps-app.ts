import './topbar';
import './left-panel';
import './canvas-stage';
import './layers-panel';
import './timeline';
import './toast-host';
import './checklist-dialog';
import './export-dialog';

class PsApp extends HTMLElement {
  connectedCallback() {
    if (this.childElementCount > 0) return;
    this.innerHTML = `
      <ps-topbar></ps-topbar>
      <div class="ps-work">
        <ps-left-panel></ps-left-panel>
        <main class="ps-center-col">
          <ps-canvas-stage></ps-canvas-stage>
          <ps-timeline></ps-timeline>
        </main>
        <ps-layers-panel></ps-layers-panel>
      </div>
      <ps-toast-host></ps-toast-host>
      <ps-checklist-dialog></ps-checklist-dialog>
      <ps-export-dialog></ps-export-dialog>`;
  }
}

customElements.define('ps-app', PsApp);
export { PsApp };
