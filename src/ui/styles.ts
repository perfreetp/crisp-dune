// 全局样式（组件内也可使用，:root 定义设计令牌）
export const GLOBAL_CSS = `
:root {
  --bg: #16181d;
  --panel: #1f232b;
  --panel-2: #262b35;
  --border: #343a47;
  --fg: #e6e9ef;
  --fg-dim: #9aa3b2;
  --accent: #5fb886;
  --accent-2: #d9a441;
  --danger: #d96666;
  --cinna: #c05347;
  --radius: 8px;
  --mono: ui-monospace, "Cascadia Code", Consolas, monospace;
}
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body {
  background: var(--bg);
  color: var(--fg);
  font: 13px/1.5 system-ui, "Microsoft YaHei", sans-serif;
}
button, input, select { font: inherit; color: inherit; }
button {
  background: var(--panel-2);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 6px 10px;
  cursor: pointer;
  transition: background .15s, border-color .15s;
}
button:hover { border-color: var(--accent); }
button:disabled { opacity: .4; cursor: not-allowed; }
button.primary { background: var(--accent); color: #10241a; border-color: var(--accent); font-weight: 600; }
button.active { background: var(--accent); color: #10241a; border-color: var(--accent); }
button.warn { border-color: var(--danger); color: var(--danger); }
input[type="number"], input[type="text"], select {
  background: #14161b;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 5px 8px;
  width: 100%;
}
input[type="range"] { width: 100%; accent-color: var(--accent); }
input[type="color"] {
  width: 42px; height: 28px; padding: 0; border: 1px solid var(--border);
  border-radius: 6px; background: none; cursor: pointer;
}
input[type="checkbox"] { accent-color: var(--accent); width: 16px; height: 16px; }
label.field { display: block; margin-bottom: 10px; }
label.field > .field-label {
  display: flex; justify-content: space-between; align-items: center;
  color: var(--fg-dim); margin-bottom: 4px; font-size: 12px;
}
label.field > .field-label output { color: var(--fg); font-family: var(--mono); }
.panel-section {
  border-bottom: 1px solid var(--border);
  padding: 12px 14px;
}
.panel-section h3 {
  margin: 0 0 10px; font-size: 13px; color: var(--accent-2);
  display: flex; align-items: center; gap: 8px;
}
.row { display: flex; gap: 8px; align-items: center; }
.row + .row { margin-top: 8px; }
.grow { flex: 1; min-width: 0; }
.hint { color: var(--fg-dim); font-size: 11px; line-height: 1.6; }
.tag {
  display: inline-block; padding: 1px 7px; border-radius: 999px;
  background: var(--panel-2); border: 1px solid var(--border);
  font-size: 11px; color: var(--fg-dim);
}
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-thumb { background: #3a4150; border-radius: 6px; }
::-webkit-scrollbar-track { background: transparent; }
`;
