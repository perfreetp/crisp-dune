/** Shadow DOM 组件基类：统一样式注入与重渲染调度 */
export abstract class BaseComponent extends HTMLElement {
  protected shadow: ShadowRoot;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
  }

  protected adoptCss(css: string): void {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    this.shadow.adoptedStyleSheets = [sheet, ...this.shadow.adoptedStyleSheets];
  }
}

export const sharedCss = `
:host {
  --ink: #1a1a1a;
  --dim: #1c4e8a;
  --line: #c9ced4;
  --panel: #ffffff;
  --panel-2: #f6f7f9;
  --gold: #b7a878;
  --warn: #b45309;
  --error: #b91c1c;
  --ok: #15803d;
  font-family: 'Noto Serif SC', 'Songti SC', serif;
  color: var(--ink);
  box-sizing: border-box;
}
* { box-sizing: border-box; }
button, input, select, textarea {
  font: inherit;
  color: inherit;
}
button {
  border: 1px solid var(--line);
  background: var(--panel);
  border-radius: 6px;
  padding: 6px 12px;
  cursor: pointer;
  transition: background .15s, border-color .15s;
}
button:hover { border-color: var(--dim); background: #f2f6fb; }
button.primary { background: var(--dim); color: #fff; border-color: var(--dim); }
button.primary:hover { background: #173f6e; }
button.danger { color: var(--error); border-color: #e4b4b4; }
button:disabled { opacity: .45; cursor: not-allowed; }
input, select, textarea {
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 6px 8px;
  background: #fff;
  width: 100%;
}
input:focus, select:focus, textarea:focus {
  outline: 2px solid rgba(28,78,138,.25);
  border-color: var(--dim);
}
label { font-size: 12px; color: #555d66; display: block; margin-bottom: 3px; }
.field { margin-bottom: 10px; }
.row { display: flex; gap: 8px; align-items: center; }
h2, h3 { margin: 0 0 8px; font-weight: 600; }
.tag {
  display: inline-block; font-size: 11px; padding: 1px 7px; border-radius: 999px;
  background: #eef2f8; color: var(--dim); border: 1px solid #d3deec;
}
.tag.warn { background: #fef3e2; color: var(--warn); border-color: #ecd3ac; }
.tag.error { background: #fdeaea; color: var(--error); border-color: #eccaca; }
.tag.ok { background: #e9f7ee; color: var(--ok); border-color: #bfe2cc; }
`;
