import { studio } from '../core/studio';
import { FAMILY_META } from '../core/palette';
import type { LayerEntry, MergeGroup, ParticleLayer, CharacterLayer, DecoLayerEntry } from '../core/types';

const ICONS = {
  eye: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>',
  eyeOff: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 2l12 12M6.2 5.1A3.6 3.6 0 0 1 8 4.4c4 0 6.5 3.6 6.5 3.6a12 12 0 0 1-2.3 2.6M4.1 5.6A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1 0 1.9-.3 2.7-.7" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  lock: '<svg viewBox="0 0 16 16" width="12" height="12"><rect x="3.5" y="7" width="9" height="7" rx="1.5" fill="currentColor"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  unlock: '<svg viewBox="0 0 16 16" width="12" height="12"><rect x="3.5" y="7" width="9" height="7" rx="1.5" fill="currentColor"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.8-1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  up: '<svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 3l5 6H3z" fill="currentColor"/></svg>',
  down: '<svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 13L3 7h10z" fill="currentColor"/></svg>',
  trash: '<svg viewBox="0 0 16 16" width="13" height="13"><path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 9h5.6l.7-9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  split: '<svg viewBox="0 0 16 16" width="13" height="13"><path d="M2 4h5v8H2M9 4h5v8H9M7 8h2" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
};

class PsLayersPanel extends HTMLElement {
  private unsub: (() => void) | null = null;
  private dragLayerId: string | null = null;
  private dropBeforeId: string | null = null;

  connectedCallback() {
    this.className = 'ps-right ps-panel';
    this.addEventListener('click', this.onClick);
    this.addEventListener('change', this.onChange);
    this.addEventListener('input', this.onInput);
    this.addEventListener('dragstart', this.onDragStart);
    this.addEventListener('dragover', this.onDragOver);
    this.addEventListener('drop', this.onDrop);
    this.addEventListener('dragend', this.onDragEnd);
    this.unsub = studio.subscribe(() => this.render());
    this.render();
  }
  disconnectedCallback() { this.unsub?.(); }

  private onClick = (e: MouseEvent) => {
    const actionBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
    if (actionBtn) {
      const action = actionBtn.dataset.action!;
      const row = actionBtn.closest<HTMLElement>('.layer-row') ?? actionBtn.closest<HTMLElement>('.member-row');
      const id = actionBtn.dataset.id ?? row?.dataset.layerId ?? null;
      this.handleAction(action, id, actionBtn);
      return;
    }
    const check = (e.target as HTMLElement).closest<HTMLInputElement>('.layer-check');
    if (check) { studio.toggleCheck(check.dataset.checkId!); return; }
    const member = (e.target as HTMLElement).closest<HTMLElement>('.member-row');
    if (member) {
      const gid = member.dataset.memberOf!;
      const mid = member.dataset.layerId!;
      const ml = studio.state.layers[mid] as DecoLayerEntry | undefined;
      studio.selectLayer(gid, ml?.decorationId ?? null);
      return;
    }
    const row = (e.target as HTMLElement).closest<HTMLElement>('.layer-row');
    if (row && !(e.target as HTMLElement).closest('.row-actions, .layer-check')) {
      studio.selectLayer(row.dataset.layerId!);
    }
  };

  private onChange = (e: Event) => {
    const check = e.target as HTMLInputElement;
    if (check.classList.contains('layer-check')) studio.toggleCheck(check.dataset.checkId!);
  };

  private onInput = (e: Event) => {
    const sl = e.target as HTMLInputElement;
    const key = sl.dataset.particleSlider;
    if (!key) return;
    const pid = sl.dataset.pid!;
    const v = Number(sl.value);
    if (key === 'density') studio.setParticleDensity(pid, v);
    else if (key === 'spread') studio.setParticleSpread(pid, v);
    else if (key === 'speed') studio.setParticleSpeed(pid, v);
    const label = this.querySelector(`[data-value-for="${key}-${pid}"]`);
    if (label) label.textContent = key === 'speed' ? v.toFixed(1) : String(v);
  };

  private handleAction(action: string, id: string | null, btn: HTMLButtonElement) {
    switch (action) {
      case 'add-particle': studio.addParticleLayer(); break;
      case 'merge-selected': studio.mergeSelected(); break;
      case 'merge-all': studio.mergeAllSameFamily(); break;
      case 'toggle-visible': if (id) studio.toggleVisible(id); break;
      case 'toggle-lock': if (id) studio.toggleLock(id); break;
      case 'up': if (id) studio.moveLayerDelta(id, -1); break;
      case 'down': if (id) studio.moveLayerDelta(id, 1); break;
      case 'delete': if (id) studio.removeLayer(id); break;
      case 'split': if (id) studio.splitGroup(id); break;
      case 'fix-arm': studio.fixArmOrder(); break;
      case 'verify-colors': {
        if (!id) break;
        const r = studio.verifyGroupColors(id);
        studio.pushToast(r.ok ? '颜色审计通过：合并组内所有像素色值与合并前完全一致，没有串色' : `颜色审计发现差异：${r.diffs.join('；')}`, r.ok ? 'ok' : 'error');
        break;
      }
      case 'clear-checks': studio.clearChecks(); break;
      default: break;
    }
    void btn;
  }

  // ---------- 行拖拽排序 ----------
  private onDragStart = (e: DragEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.layer-row[draggable="true"]');
    if (!row || !e.dataTransfer) return;
    this.dragLayerId = row.dataset.layerId!;
    e.dataTransfer.setData('application/x-ps-layer', this.dragLayerId);
    e.dataTransfer.setData('text/plain', `layer:${this.dragLayerId}`);
    e.dataTransfer.effectAllowed = 'move';
    row.classList.add('is-dragging');
  };

  private onDragOver = (e: DragEvent) => {
    if (!this.dragLayerId) return;
    const types = [...(e.dataTransfer?.types ?? [])];
    if (!types.includes('application/x-ps-layer') && !types.includes('text/plain')) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    const list = this.querySelector('[data-role="list"]')!;
    list.querySelectorAll('.layer-row').forEach((r) => r.classList.remove('drop-before', 'drop-after'));
    const row = (e.target as HTMLElement).closest<HTMLElement>('.layer-row');
    if (!row || !list.contains(row)) { this.dropBeforeId = null; return; }
    const rect = row.getBoundingClientRect();
    const before = e.clientY < rect.top + rect.height / 2;
    if (before) {
      row.classList.add('drop-before');
      this.dropBeforeId = row.dataset.layerId!;
    } else {
      row.classList.add('drop-after');
      const rows = [...list.querySelectorAll<HTMLElement>('.layer-row')];
      const idx = rows.indexOf(row);
      const next = rows[idx + 1];
      this.dropBeforeId = next ? next.dataset.layerId! : null;
    }
  };

  private onDrop = (e: DragEvent) => {
    if (!this.dragLayerId) return;
    e.preventDefault();
    const id = this.dragLayerId;
    const before = this.dropBeforeId;
    this.clearDropMarks();
    this.dragLayerId = null;
    this.dropBeforeId = null;
    if (id) studio.reorderLayer(id, before);
  };

  private onDragEnd = () => { this.clearDropMarks(); this.dragLayerId = null; this.dropBeforeId = null; };
  private clearDropMarks() {
    this.querySelectorAll('.layer-row').forEach((r) => r.classList.remove('drop-before', 'drop-after', 'is-dragging'));
  }

  // ---------- 渲染 ----------
  private render() {
    const s = studio.state;
    const checkedCount = studio.checked.size;
    const rows = s.order.map((id) => this.renderRow(id)).join('');
    const selected = s.selectedLayerId && s.layers[s.selectedLayerId] ? s.layers[s.selectedLayerId] : null;
    this.innerHTML = `
      <header class="panel-h">
        <h2>图层列表 · 绘制顺序</h2>
        <span class="count-chip" title="顶层图层数（= ECharts 批次/series 数）">${s.order.filter((id) => s.layers[id]?.visible).length} 层 / ${studio.getBatchCount()} 批次</span>
      </header>
      <div class="layer-toolbar">
        <button type="button" class="ps-btn ps-btn-sm" data-action="add-particle" title="新增粒子层（上限 8）">＋ 粒子层</button>
        <button type="button" class="ps-btn ps-btn-sm" data-action="merge-selected" ${checkedCount < 2 ? 'disabled' : ''}>合并选中${checkedCount ? `(${checkedCount})` : ''}</button>
        <button type="button" class="ps-btn ps-btn-sm ps-btn-accent" data-action="merge-all">一键合并同色系</button>
      </div>
      <p class="panel-hint">拖 <span class="grip">⠿</span> 行调整绘制顺序：<b>列表越靠上 = 画面越靠前（后绘制、盖住下层）</b>。勾选同色系装饰可合并为一个批次。</p>
      <div class="layer-list" data-role="list">${rows}</div>
      <div class="inspector" data-role="inspector">${selected ? this.renderInspector(selected) : '<p class="inspector-empty">选中画布元素或图层行后，这里显示参数（粒子密度/扩散、合并审计、部件顺序规则）。</p>'}</div>
      <footer class="panel-foot">
        <span>上限 1200 装饰 / 8 粒子层</span>
        <button type="button" class="link-btn" data-action="clear-checks">清除勾选</button>
      </footer>`;
  }

  private kindTag(l: LayerEntry): string {
    switch (l.kind) {
      case 'particle': return '<span class="kind-tag kind-fx">粒子</span>';
      case 'character': return '<span class="kind-tag kind-char">角色</span>';
      case 'background': return '<span class="kind-tag kind-bg">背景</span>';
      case 'group': return '<span class="kind-tag kind-group">合并组</span>';
      default: return '<span class="kind-tag kind-deco">装饰</span>';
    }
  }

  private familyColor(l: LayerEntry): string {
    if (l.kind === 'group') return FAMILY_META[l.family]?.color ?? '#9aa0b8';
    if (l.kind === 'deco') {
      const d = studio.state.decorations[l.decorationId];
      return FAMILY_META[d?.family ?? 'neutral']?.color ?? '#9aa0b8';
    }
    if (l.kind === 'character') return '#c8443a';
    if (l.kind === 'particle') return l.colors[0] ?? '#ffd166';
    return '#5b5e7a';
  }

  private renderRow(id: string): string {
    const l = studio.state.layers[id];
    if (!l) return '';
    const s = studio.state;
    const selected = s.selectedLayerId === id;
    const isGroup = l.kind === 'group';
    const checkable = l.kind === 'deco';
    const checked = studio.checked.has(id);
    const cls = ['layer-row', `kind-${l.kind}`, selected ? 'is-selected' : '', l.visible ? '' : 'is-hidden-layer'].join(' ');
    const badge = isGroup ? `<span class="merge-badge" data-group-id="${id}">合并组 · ${(l as MergeGroup).memberLayerIds.length} 层 · 1 批次</span>` : '';
    const actions = `
      <span class="row-actions">
        <button type="button" class="row-btn" data-action="toggle-visible" data-id="${id}" title="${l.visible ? '隐藏' : '显示'}">${l.visible ? ICONS.eye : ICONS.eyeOff}</button>
        <button type="button" class="row-btn" data-action="toggle-lock" data-id="${id}" title="${l.locked ? '解锁' : '锁定'}">${l.locked ? ICONS.lock : ICONS.unlock}</button>
        <button type="button" class="row-btn" data-action="up" data-id="${id}" title="上移（更靠前）">${ICONS.up}</button>
        <button type="button" class="row-btn" data-action="down" data-id="${id}" title="下移（更靠后）">${ICONS.down}</button>
        ${isGroup ? `<button type="button" class="row-btn row-btn-text" data-action="split" data-id="${id}" title="拆分为独立图层">${ICONS.split}拆分</button>` : ''}
        ${l.kind === 'deco' || l.kind === 'particle' || isGroup ? `<button type="button" class="row-btn row-btn-danger" data-action="delete" data-id="${id}" title="删除图层">${ICONS.trash}</button>` : ''}
      </span>`;
    const memberRows = isGroup ? this.renderMembers(l as MergeGroup) : '';
    return `
      <div class="${cls}" draggable="true" data-layer-id="${id}" title="${l.name}（拖拽调整绘制顺序）">
        <span class="drag-grip" aria-hidden="true">⠿</span>
        ${checkable ? `<input type="checkbox" class="layer-check" data-check-id="${id}" ${checked ? 'checked' : ''} title="勾选用于同色系合并" />` : '<span class="check-spacer"></span>'}
        <span class="layer-dot" style="--c:${this.familyColor(l)}"></span>
        <span class="layer-name">${l.name}${this.kindTag(l)}${badge}</span>
        ${actions}
      </div>${memberRows}`;
  }

  private renderMembers(g: MergeGroup): string {
    return g.memberLayerIds.map((mid) => {
      const ml = studio.state.layers[mid] as DecoLayerEntry | undefined;
      if (!ml) return '';
      const d = studio.state.decorations[ml.decorationId];
      const colors = Object.keys(g.colorAudit[ml.decorationId] ?? {});
      const chips = colors.slice(0, 5).map((hex) => `<i class="color-chip" style="background:${hex}" title="${hex}"></i>`).join('');
      return `
      <div class="member-row" data-member-of="${g.id}" data-layer-id="${mid}" title="合并成员：颜色原样保留，点击选中">
        <span class="member-branch">└</span>
        <span class="layer-dot sm" style="--c:${FAMILY_META[d?.family ?? 'neutral']?.color ?? '#999'}"></span>
        <span class="member-name">${ml.name}</span>
        <span class="merged-tag">已合并</span>
        <span class="color-chips">${chips}</span>
      </div>`;
    }).join('');
  }

  private renderInspector(l: LayerEntry): string {
    if (l.kind === 'particle') return this.particleInspector(l);
    if (l.kind === 'deco') {
      const d = studio.state.decorations[l.decorationId];
      if (!d) return '';
      const fam = FAMILY_META[d.family];
      return `
        <h3>装饰实例</h3>
        <dl class="insp-grid">
          <dt>名称</dt><dd>${d.name}</dd>
          <dt>块 ID</dt><dd><code>${d.blockId}</code></dd>
          <dt>色系</dt><dd><span class="fam-chip" style="--fam:${fam.color}"><i></i>${fam.label}</span></dd>
          <dt>坐标</dt><dd>x=${d.x}, y=${d.y}（格，左上角）</dd>
          <dt>色值</dt><dd>${d.tint ? `<code>${d.tint}</code>` : '像素图多色（见导出 PNG）'}</dd>
        </dl>
        <p class="insp-tip">在中间画布按住该像素块可直接拖动位置；勾选后可与同色系装饰合并批次。</p>`;
    }
    if (l.kind === 'group') {
      const verify = studio.verifyGroupColors(l.id);
      return `
        <h3>合并批次组</h3>
        <dl class="insp-grid">
          <dt>家族</dt><dd><span class="fam-chip" style="--fam:${FAMILY_META[l.family].color}"><i></i>${FAMILY_META[l.family].label}</span></dd>
          <dt>成员</dt><dd>${l.memberLayerIds.length} 个装饰层 → 1 个绘制批次</dd>
          <dt>颜色审计</dt><dd class="${verify.ok ? 'audit-ok' : 'audit-bad'}">${verify.ok ? '✅ 逐像素色值与合并前一致，未串色' : '❌ ' + verify.diffs.join('；')}</dd>
        </dl>
        <div class="insp-actions">
          <button type="button" class="ps-btn ps-btn-sm" data-action="verify-colors" data-id="${l.id}">重新审计颜色</button>
          <button type="button" class="ps-btn ps-btn-sm" data-action="split" data-id="${l.id}">拆分合并组</button>
        </div>
        <p class="insp-tip">合并只把同家族装饰收进同一批次（ECharts series / 引擎 Draw Call），不改动任何像素颜色。</p>`;
    }
    if (l.kind === 'character') {
      const isArm = l.id === 'char_xiaoou_left_arm';
      const fixed = studio.isArmOrderFixed();
      return `
        <h3>角色部件层</h3>
        <dl class="insp-grid">
          <dt>部件</dt><dd>${l.name}</dd>
          <dt>资源名</dt><dd><code>${l.exportName}.png</code></dd>
          <dt>基础偏移</dt><dd>(${l.offsetX}, ${l.offsetY}) ＋ 每格姿势位移</dd>
          <dt>顺序状态</dt><dd class="${fixed ? 'audit-ok' : 'audit-bad'}">${fixed ? '✅ 左臂在身体之上（第37格正确）' : '❌ 左臂在身体之下（第37格故障态）'}</dd>
        </dl>
        ${isArm && !fixed ? `<div class="arm-fix-card">第 37 格根因：左臂前摆压住身体，而本层排在身体层之下。<button type="button" class="ps-btn ps-btn-warn ps-btn-sm" data-action="fix-arm">把左臂拖到身体上面（一键修复）</button></div>` : ''}
        <p class="insp-tip">也可以直接在上方列表把「阿偶·左臂」行拖到「阿偶·身体」行之上。</p>`;
    }
    if (l.kind === 'background') {
      return `<h3>背景层</h3><dl class="insp-grid"><dt>类型</dt><dd>${l.bg}</dd><dt>资源名</dt><dd><code>${l.exportName}.png</code></dd></dl><p class="insp-tip">背景层默认锁定，防止误拖；可在列表解锁后调整顺序。</p>`;
    }
    return '';
  }

  private particleInspector(l: ParticleLayer): string {
    const slider = (key: string, label: string, min: number, max: number, step: number, val: number, testid: string, unit = '') => `
      <label class="slider-row">
        <span>${label} <b data-value-for="${key}-${l.id}">${key === 'speed' ? val.toFixed(1) : val}</b>${unit}</span>
        <input type="range" data-testid="${testid}" data-particle-slider="${key}" data-pid="${l.id}"
          min="${min}" max="${max}" step="${step}" value="${val}" />
      </label>`;
    return `
      <h3>粒子层 · ${l.name}</h3>
      <div class="fx-colors">${l.colors.map((c) => `<i class="color-chip lg" style="background:${c}" title="${c}"></i>`).join('')}
        <span class="fx-shape">形状：${l.shape}</span></div>
      ${slider('density', '密度（粒子数）', 0, 260, 1, l.density, 'particle-density', ' 个')}
      ${slider('spread', '扩散范围', 0, 240, 1, l.spread, 'particle-spread', ' 格')}
      ${slider('speed', '运动速度', 0.1, 3, 0.1, l.speed, 'particle-speed', '×')}
      <p class="insp-tip">调整即时生效：密度重建粒子阵列，扩散改变活动半径与软边界。同屏最多 8 层。</p>`;
  }
}

customElements.define('ps-layers-panel', PsLayersPanel);
export { PsLayersPanel };
