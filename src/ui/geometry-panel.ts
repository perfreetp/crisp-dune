// 几何对齐面板：直径/穿径自动对齐地章与穿郭（需求 1）
import { BaseComponent, PANEL_CSS } from './base';
import { store } from '../store';

export class GeometryPanel extends BaseComponent {
  protected render(): void {
    const st = store.side;
    const g = st.geometry;
    if (!g) {
      this.html(`<div class="panel-section"><h3>① 几何对齐</h3><p class="hint">导入展开图后，按直径与穿径自动对齐地章与穿郭区域。</p></div>`, PANEL_CSS);
      return;
    }
    const img = st.image!;
    const pct = (v: number) => ((v / g.diameter) * 100).toFixed(1);

    this.html(
      `
      <div class="panel-section">
        <h3>① 几何对齐 <span class="tag">${img.naturalWidth}×${img.naturalHeight}px</span></h3>
        <label class="field">
          <span class="field-label"><span>钱体直径</span><output>${g.diameter.toFixed(0)}px</output></span>
          <input type="range" data-k="diameter" min="${Math.min(img.width, img.height) * 0.4}" max="${Math.min(img.width, img.height)}" step="1" value="${g.diameter}"/>
        </label>
        <label class="field">
          <span class="field-label"><span>穿径（方孔边长）</span><output>${g.holeSize.toFixed(0)}px · ${pct(g.holeSize)}%</output></span>
          <input type="range" data-k="holeSize" min="${g.diameter * 0.05}" max="${g.diameter * 0.5}" step="1" value="${g.holeSize}"/>
        </label>
        <div class="two-col">
          <label class="field">
            <span class="field-label"><span>圆心 X</span><output>${g.cx.toFixed(0)}</output></span>
            <input type="range" data-k="cx" min="0" max="${img.naturalWidth}" step="1" value="${g.cx}"/>
          </label>
          <label class="field">
            <span class="field-label"><span>圆心 Y</span><output>${g.cy.toFixed(0)}</output></span>
            <input type="range" data-k="cy" min="0" max="${img.naturalHeight}" step="1" value="${g.cy}"/>
          </label>
        </div>
        <div class="two-col">
          <label class="field">
            <span class="field-label"><span>穿口旋转</span><output>${((g.holeRotation * 180) / Math.PI).toFixed(1)}°</output></span>
            <input type="range" data-k="holeRotationDeg" min="-15" max="15" step="0.1" value="${((g.holeRotation * 180) / Math.PI).toFixed(1)}"/>
          </label>
          <label class="field">
            <span class="field-label"><span>外郭宽</span><output>${g.rimWidth.toFixed(0)}px</output></span>
            <input type="range" data-k="rimWidth" min="0" max="${g.diameter * 0.12}" step="0.5" value="${g.rimWidth}"/>
          </label>
        </div>
        <label class="field">
          <span class="field-label"><span>穿郭宽</span><output>${g.innerRimWidth.toFixed(0)}px</output></span>
          <input type="range" data-k="innerRimWidth" min="0" max="${g.diameter * 0.08}" step="0.5" value="${g.innerRimWidth}"/>
        </label>
        <div class="row">
          <button data-action="recenter" class="grow">圆心回中</button>
          <button data-action="auto" class="grow">按图重新自动对齐</button>
        </div>
        <p class="hint">青线为外郭与地章边界，橙线为穿郭与方孔；边界收束会让遮罩在这些位置自动减淡。</p>
      </div>`,
      PANEL_CSS,
    );

    this.root.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((input) => {
      input.addEventListener('input', () => {
        const k = input.dataset.k!;
        const v = parseFloat(input.value);
        if (k === 'holeRotationDeg') store.updateGeometry({ holeRotation: (v * Math.PI) / 180 });
        else store.updateGeometry({ [k]: v } as Partial<typeof g>);
      });
    });
    this.bindActions({
      recenter: () => store.updateGeometry({ cx: img.naturalWidth / 2, cy: img.naturalHeight / 2 }),
      auto: () => {
        const diameter = Math.min(img.naturalWidth, img.naturalHeight) * 0.92;
        store.updateGeometry({
          cx: img.naturalWidth / 2,
          cy: img.naturalHeight / 2,
          diameter,
          holeSize: diameter * 0.22,
          holeRotation: 0,
          rimWidth: diameter * 0.035,
          innerRimWidth: diameter * 0.022,
        });
      },
    });
  }
}
