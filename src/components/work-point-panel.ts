import { store } from '../store.js';
import { LEVEL_COLORS, LEVEL_NAMES, type WorkPoint } from '../types.js';

const css = `
  :host { display: block; font: 13px/1.5 system-ui, sans-serif; color: #e6e9f0; }
  h2 { font-size: 13px; margin: 14px 0 8px; color: #8b98b8; text-transform: uppercase; letter-spacing: .05em; }
  h2:first-child { margin-top: 0; }
  .pt { display: flex; align-items: center; gap: 6px; padding: 5px 6px; border-radius: 4px; cursor: pointer; }
  .pt:hover { background: #1c2333; }
  .pt.sel { background: #16324a; outline: 1px solid #00e5ff; }
  .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lvl { font-size: 11px; color: #8b98b8; }
  .lvl.red { color: #e74c3c; font-weight: 600; }
  button { background: #1c2333; border: 1px solid #2a3550; color: #e6e9f0; border-radius: 4px;
    padding: 4px 10px; font: inherit; cursor: pointer; }
  button:hover { border-color: #00e5ff; }
  input, textarea { background: #121826; border: 1px solid #2a3550; color: #e6e9f0; border-radius: 4px;
    padding: 4px 6px; font: inherit; width: 100%; box-sizing: border-box; }
  textarea { height: 56px; resize: vertical; font-family: ui-monospace, monospace; font-size: 12px; }
  .addrow { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1fr auto; gap: 4px; margin: 8px 0; }
  .detail { background: #121826; border: 1px solid #2a3550; border-radius: 6px; padding: 8px 10px; margin-top: 10px; font-size: 12px; }
  .detail h3 { margin: 0 0 6px; font-size: 12px; color: #00e5ff; }
  .detail table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  .detail td { padding: 1px 4px; color: #aab4cc; }
  .detail td:first-child { color: #8b98b8; }
  .empty { color: #5a6480; }
`;

/** <work-point-panel>:工艺作业点清单、导入、选中点详情 */
export class WorkPointPanel extends HTMLElement {
  private listEl!: HTMLDivElement;
  private detailEl!: HTMLDivElement;

  connectedCallback() {
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = css;
    root.append(style);

    const h = document.createElement('h2');
    h.textContent = '作业点清单';
    root.append(h);

    this.listEl = document.createElement('div');
    root.append(this.listEl);

    // 添加单个点
    const addRow = document.createElement('div');
    addRow.className = 'addrow';
    const name = this.input('名称');
    const x = this.input('x');
    const y = this.input('y');
    const z = this.input('z');
    const addBtn = document.createElement('button');
    addBtn.textContent = '+';
    addBtn.title = '添加作业点';
    addBtn.onclick = () => {
      const p: WorkPoint = {
        id: crypto.randomUUID(),
        name: name.value || `P${store.points.length + 1}`,
        x: Number(x.value), y: Number(y.value), z: Number(z.value),
      };
      if ([p.x, p.y, p.z].some(Number.isNaN)) return;
      store.addPoint(p);
      name.value = x.value = y.value = z.value = '';
    };
    addRow.append(name, x, y, z, addBtn);
    root.append(addRow);

    // 批量导入(每行:名称,x,y,z)
    const importH = document.createElement('h2');
    importH.textContent = '批量导入';
    const ta = document.createElement('textarea');
    ta.placeholder = '每行一个点:名称,x,y,z\n例如:\n焊点1,0.8,0.2,0.6\n装配位,-0.5,0.7,0.4';
    const importBtn = document.createElement('button');
    importBtn.textContent = '导入清单';
    importBtn.onclick = () => {
      const pts: WorkPoint[] = [];
      for (const line of ta.value.split('\n')) {
        const t = line.trim();
        if (!t) continue;
        const parts = t.split(/[,\s]+/);
        if (parts.length < 4) continue;
        const [nm, sx, sy, sz] = parts;
        const px = Number(sx), py = Number(sy), pz = Number(sz);
        if ([px, py, pz].some(Number.isNaN)) continue;
        pts.push({ id: crypto.randomUUID(), name: nm, x: px, y: py, z: pz });
      }
      if (pts.length) {
        store.setPoints([...store.points, ...pts]);
        ta.value = '';
      }
    };
    root.append(importH, ta, importBtn);

    this.detailEl = document.createElement('div');
    root.append(this.detailEl);

    store.on('points-changed', () => this.renderList());
    store.on('cells-changed', () => {
      this.renderList();
      this.renderDetail();
    });
    store.on('selection-changed', () => {
      this.renderList();
      this.renderDetail();
    });
    this.renderList();
  }

  private input(placeholder: string): HTMLInputElement {
    const i = document.createElement('input');
    i.placeholder = placeholder;
    return i;
  }

  private renderList() {
    this.listEl.textContent = '';
    if (!store.points.length) {
      const d = document.createElement('div');
      d.className = 'empty';
      d.textContent = '暂无作业点,请添加或导入。';
      this.listEl.append(d);
      return;
    }
    for (const ev of store.evalAllPoints()) {
      const row = document.createElement('div');
      row.className = 'pt' + (ev.point.id === store.selectedPointId ? ' sel' : '');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = ev.reachable && ev.level !== null ? LEVEL_COLORS[ev.level] : '#9aa4b2';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = ev.point.name;
      const lvl = document.createElement('span');
      const isRed = ev.reachable && ev.level !== null && ev.level >= 2;
      lvl.className = 'lvl' + (isRed ? ' red' : '');
      lvl.textContent = ev.reachable && ev.level !== null ? LEVEL_NAMES[ev.level] : '不可达';
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = '删除';
      del.onclick = (e) => {
        e.stopPropagation();
        store.removePoint(ev.point.id);
      };
      row.append(dot, name, lvl, del);
      row.onclick = () => store.selectPoint(ev.point.id === store.selectedPointId ? null : ev.point.id);
      this.listEl.append(row);
    }
  }

  /** 选中点详情:所在色块 + 最近奇异位形关节角 */
  private renderDetail() {
    this.detailEl.textContent = '';
    const id = store.selectedPointId;
    if (!id) return;
    const p = store.points.find((pt) => pt.id === id);
    if (!p) return;
    const ev = store.evalPoint(p);
    const box = document.createElement('div');
    box.className = 'detail';
    const h = document.createElement('h3');
    h.textContent = `${p.name} (${p.x}, ${p.y}, ${p.z})`;
    box.append(h);
    const table = document.createElement('table');
    const addRow = (k: string, v: string) => {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.textContent = k;
      const td2 = document.createElement('td');
      td2.textContent = v;
      tr.append(td1, td2);
      table.append(tr);
    };
    if (!ev.reachable) {
      addRow('状态', '落在可达域外(不可达)');
    } else if (ev.level !== null) {
      addRow('所在分区', LEVEL_NAMES[ev.level]);
      addRow('最小可操作度', ev.minManip !== null ? `${(ev.minManip * 100).toFixed(1)}%` : '-');
      if (ev.singularConfig) {
        ev.singularConfig.forEach((deg, i) => addRow(`奇异位形 J${i + 1}`, `${deg.toFixed(1)}°`));
      }
    }
    box.append(table);
    this.detailEl.append(box);
  }
}

customElements.define('work-point-panel', WorkPointPanel);
