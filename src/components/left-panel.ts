import { studio } from '../core/studio';
import { PALETTE, FAMILY_META, ART_SPEC } from '../core/palette';
import { SPRITES, rasterizeSprite } from '../core/sprites';
import { setDragPayload } from '../core/dnd';
import type { PixelSprite } from '../core/types';

const thumbCache = new Map<string, string>();
function thumb(sp: PixelSprite, scale = 3): string {
  const key = `${sp.id}@${scale}`;
  let url = thumbCache.get(key);
  if (!url) {
    url = rasterizeSprite(sp, scale).toDataURL('image/png');
    thumbCache.set(key, url);
  }
  return url;
}

type Tab = 'all' | 'nature' | 'prop' | 'character';

class PsLeftPanel extends HTMLElement {
  private unsub: (() => void) | null = null;
  private tab: Tab = 'all';
  connectedCallback() {
    this.className = 'ps-left ps-panel';
    this.addEventListener('click', this.onClick);
    this.addEventListener('dragstart', this.onDragStart);
    this.unsub = studio.subscribe(() => this.render());
    this.render();
  }
  disconnectedCallback() { this.unsub?.(); }

  private onClick = (e: MouseEvent) => {
    const tabBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
    if (tabBtn) { this.tab = tabBtn.dataset.tab as Tab; this.render(); return; }
    const sw = (e.target as HTMLElement).closest<HTMLElement>('[data-color]');
    if (sw) {
      const hex = sw.dataset.color!;
      studio.setActiveColor(hex);
      // 双击色板直接放一个色板块
      if ((e as MouseEvent).detail >= 2) studio.addColorTile(hex);
      return;
    }
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-block]');
    if (card) {
      studio.addBlock(card.dataset.block!);
      return;
    }
    const guide = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action="toggle-guide"]');
    if (guide) studio.setGuide(!studio.state.showGuide);
  };

  private onDragStart = (e: DragEvent) => {
    const block = (e.target as HTMLElement).closest<HTMLElement>('[data-block]');
    const color = (e.target as HTMLElement).closest<HTMLElement>('[data-color]');
    if (block && e.dataTransfer) {
      const payload = { kind: 'block' as const, id: block.dataset.block! };
      setDragPayload(payload);
      e.dataTransfer.setData('application/x-ps-scene', JSON.stringify(payload));
      e.dataTransfer.setData('text/plain', `block:${block.dataset.block}`);
      e.dataTransfer.effectAllowed = 'copy';
    } else if (color && e.dataTransfer) {
      const payload = { kind: 'color' as const, hex: color.dataset.color! };
      setDragPayload(payload);
      e.dataTransfer.setData('application/x-ps-scene', JSON.stringify(payload));
      e.dataTransfer.setData('text/plain', `color:${color.dataset.color}`);
      e.dataTransfer.effectAllowed = 'copy';
    }
  };

  private render() {
    const active = studio.state.activeColor;
    const swatches = PALETTE.map((c) => `
      <button type="button" class="color-swatch ${active.toLowerCase() === c.hex.toLowerCase() ? 'is-active' : ''}"
        data-color="${c.hex}" title="${c.name} ${c.hex}｜${FAMILY_META[c.family].label}｜${c.usage}"
        style="--sw:${c.hex}" aria-label="${c.name} ${c.hex}">
        <span class="sw-check">✓</span>
      </button>`).join('');

    const tabs: Array<[Tab, string]> = [['all', '全部'], ['nature', '自然'], ['prop', '道具'], ['character', '角色']];
    const list = SPRITES.filter((s) => {
      if (this.tab === 'all') return s.category !== 'tile';
      if (this.tab === 'character') return s.category === 'character';
      return s.category === this.tab;
    });
    const cards = list.map((s) => {
      const fam = FAMILY_META[s.family];
      return `
      <div class="block-card" draggable="true" data-block="${s.id}" title="拖拽到画布，或点击直接放入：${s.name}">
        <div class="block-thumb"><img src="${thumb(s)}" alt="${s.name}" draggable="false" /></div>
        <div class="block-meta">
          <span class="block-name">${s.name}</span>
          <span class="block-fam" style="--fam:${fam.color}"><i></i>${fam.label}</span>
        </div>
      </div>`;
    }).join('');

    this.innerHTML = `
      <section class="panel-section palette-section">
        <header class="panel-h">
          <h2>色板 <small>主美标注 · ${PALETTE.length} 色限定范围</small></h2>
        </header>
        <p class="panel-hint">单击选中当前色；<b>拖拽色板</b>到画布生成纯色像素块，双击快速放置。合并只合批次、不改色。</p>
        <div class="palette-grid">${swatches}</div>
        <div class="palette-families">
          ${Object.values(FAMILY_META).map((f) => `<span class="fam-chip" style="--fam:${f.color}"><i></i>${f.label}</span>`).join('')}
        </div>
      </section>

      <section class="panel-section library-section">
        <header class="panel-h">
          <h2>像素块库 <small>${SPRITES.filter((s) => s.category !== 'tile').length} 块</small></h2>
          <div class="tab-row">${tabs.map(([id, label]) =>
            `<button type="button" class="tab-btn ${this.tab === id ? 'is-on' : ''}" data-tab="${id}">${label}</button>`).join('')}</div>
        </header>
        <div class="block-grid">${cards}</div>
      </section>

      <section class="panel-section spec-section">
        <header class="panel-h"><h2>风格 / 镜头标注</h2>
          <button type="button" class="mini-toggle ${studio.state.showGuide ? 'is-on' : ''}" data-action="toggle-guide">灰模构图 ${studio.state.showGuide ? '开' : '关'}</button>
        </header>
        <ul class="spec-list">
          <li>像素密度：角色 ${ART_SPEC.pixelDensity.characterHeightCells} 格高，1 格=1 美术像素，导出 @${ART_SPEC.pixelDensity.exportScale}x + Point 采样</li>
          <li>视口：480×270 格（16:9）→ 引擎 960×540，安全区 ${studio.state.camera.safeMargin} 格</li>
          <li>镜头：${studio.state.camera.zoomRange[0]}–${studio.state.camera.zoomRange[1]}×，跟随角色脚底锚点 (240,238)</li>
          <li>灰模构图：地平线 y≈158，三层纵深 天/山-中景-近景</li>
        </ul>
      </section>`;
  }
}

customElements.define('ps-left-panel', PsLeftPanel);
export { PsLeftPanel };
