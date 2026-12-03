import { store } from '../core/store';
import type { ObjectId, Role, SceneObject } from '../core/types';
import { updateObject, workflowStatus } from '../core/actions';
import { showToast } from '../ui/toast';
import type { SliderField } from '../ui/controls';

/**
 * <scene-panel> —— 左侧主美工作台
 * 角色切换 / 双人协同在线状态 / 场景大纲 / 场景对象属性（位置·缩放·专属参数）/ 制作流程
 */
export class ScenePanel extends HTMLElement {
  private propsBody!: HTMLElement;
  private propsSig = '';
  private peerList!: HTMLElement;
  private roleHint!: HTMLElement;
  private flowList!: HTMLElement;
  private unsub: (() => void) | null = null;
  private exportedFlag = false;

  connectedCallback(): void {
    if (this.querySelector('.panel')) return;
    this.innerHTML = `
      <aside class="panel">
        <div class="panel-scroll">

          <section class="section">
            <div class="section-title"><span class="dot" style="background:var(--fire);box-shadow:0 0 10px var(--fire)"></span>协作角色</div>
            <div class="role-switch">
              <button class="role-option" data-role="lead">
                <span class="r-name">🎨 主美</span>
                <span class="r-desc">搭场景 · 定循环</span>
              </button>
              <button class="role-option" data-role="animator">
                <span class="r-name">✨ 动效美术</span>
                <span class="r-desc">关键帧 · 调节奏</span>
              </button>
            </div>
            <p class="role-hint" data-role-hint></p>
            <div class="peer-list" data-peer-list></div>
            <p class="role-hint" style="margin:0">💡 用浏览器<b>再开一个标签页</b>打开本工具并切换到另一角色，拖动与调帧会通过 BroadcastChannel 实时互相同步（同一浏览器）。</p>
          </section>

          <section class="section">
            <div class="section-title"><span class="dot"></span>场景大纲</div>
            <div class="obj-list" data-obj-list></div>
          </section>

          <section class="section">
            <div class="section-title">
              <span class="dot" style="background:var(--fire)"></span>场景属性
              <span style="flex:1"></span>
              <span style="font-size:10.5px;color:var(--text-faint);text-transform:none;letter-spacing:0">锚点坐标 960×540</span>
            </div>
            <div data-props-body></div>
          </section>

          <section class="section">
            <div class="section-title"><span class="dot" style="background:var(--ok);box-shadow:0 0 10px var(--ok)"></span>制作流程</div>
            <div class="flow-list" data-flow></div>
            <button class="btn btn-ghost btn-sm btn-block" data-reset>↺ 重置为示例工程</button>
          </section>

        </div>
      </aside>
    `;

    this.propsBody = this.querySelector('[data-props-body]') as HTMLElement;
    this.peerList = this.querySelector('[data-peer-list]') as HTMLElement;
    this.roleHint = this.querySelector('[data-role-hint]') as HTMLElement;
    this.flowList = this.querySelector('[data-flow]') as HTMLElement;

    this.bindRole();
    this.bindObjectList();
    this.bindReset();
    this.renderObjectList();
    this.renderRole();
    this.renderPeers();
    this.renderFlow();
    this.renderProps();

    window.addEventListener('sm:exported', this.onExported);

    this.unsub = store.subscribe((e) => {
      if (e.kind === 'role') this.renderRole();
      if (e.kind === 'peers') this.renderPeers();
      if (e.kind === 'change' || e.kind === 'selection' || e.kind === 'history') {
        this.renderObjectList();
        this.renderProps();
        this.renderFlow();
      }
    });
  }

  disconnectedCallback(): void {
    this.unsub?.();
    window.removeEventListener('sm:exported', this.onExported);
  }

  private onExported = (): void => {
    this.exportedFlag = true;
    this.renderFlow();
  };

  /* ---------------- 角色 ---------------- */

  private bindRole(): void {
    this.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.setRole(btn.dataset.role as Role);
        showToast(`已切换为「${store.roleLabel()}」视角`, 'info', 1400);
      });
    });
  }

  private renderRole(): void {
    this.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((btn) => {
      const r = btn.dataset.role;
      btn.classList.toggle('active-lead', r === 'lead' && store.role === 'lead');
      btn.classList.toggle('active-animator', r === 'animator' && store.role === 'animator');
    });
    if (store.role === 'lead') {
      this.roleHint.innerHTML =
        '<b>主美工作：</b>在中央舞台拖动篝火与旗帜摆好位置，调缩放与场景参数，定好 <b>2 秒</b>循环。美术调幅度时保持预览，改动即时可见；你移动位置后，美术的关键帧随锚点自动跟随。';
    } else {
      this.roleHint.innerHTML =
        '<b>美术工作：</b>在下方 Konva 时间轴给火光加闪烁关键帧、逐帧调亮度幅度；给旗帜调摆动幅度与相位。右侧检查器可逐帧精调，注意首尾对齐与共享节奏。';
    }
  }

  /* ---------------- 协同 peers ---------------- */

  private renderPeers(): void {
    const selfRole = store.role;
    const rows: string[] = [
      `<div class="peer-row">
        <span class="peer-avatar ${selfRole}">${selfRole === 'lead' ? '美' : '术'}</span>
        <span>本机 · ${store.roleLabel()}</span>
        <span class="peer-tag">当前</span>
      </div>`,
    ];
    store.peers.forEach((p) => {
      rows.push(`<div class="peer-row">
        <span class="peer-avatar ${p.role}">${p.role === 'lead' ? '美' : '术'}</span>
        <span>${p.label} · 另一标签页</span>
        <span class="peer-tag">● 实时同步</span>
      </div>`);
    });
    this.peerList.innerHTML = rows.join('');
  }

  /* ---------------- 场景大纲 ---------------- */

  private bindObjectList(): void {
    // 事件委托在 renderObjectList 中绑定会重复，这里用容器委托
    this.querySelector('[data-obj-list]')?.addEventListener('click', (ev) => {
      const row = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-obj]');
      if (!row) return;
      store.setSelection({ kind: 'object', objectId: row.dataset.obj as ObjectId });
    });
  }

  private renderObjectList(): void {
    const list = this.querySelector('[data-obj-list]') as HTMLElement;
    const objs = store.state.scene.objects;
    const sel = store.selection;
    const meta: { id: ObjectId; icon: string; desc: string }[] = [
      { id: 'fire', icon: '🔥', desc: '火光 · 闪烁亮度' },
      { id: 'flag', icon: '🚩', desc: '旗帜 · 摆动 / 相位' },
    ];
    list.innerHTML = meta
      .map((m) => {
        const o = objs[m.id] as SceneObject;
        const selected = sel?.kind === 'object' && sel.objectId === m.id;
        return `
        <button class="obj-row ${selected ? 'selected' : ''}" data-obj="${m.id}">
          <span class="obj-icon ${m.id}">${m.icon}</span>
          <span class="obj-meta">
            <span class="obj-name">${o.name}</span><br/>
            <span class="obj-pos">x:${Math.round(o.x)} · y:${Math.round(o.y)} · scale:${o.scale.toFixed(2)}</span>
          </span>
          <span class="obj-badge">${m.desc}</span>
        </button>`;
      })
      .join('');
  }

  /* ---------------- 场景属性 ---------------- */

  private renderProps(): void {
    const sel = store.selection;
    const sig = sel?.kind === 'object' ? sel.objectId : sel?.kind === 'keyframe' ? `key:${sel.trackId}` : 'none';
    if (sig === this.propsSig) {
      this.syncPropSliders();
      return;
    }
    this.propsSig = sig;

    if (sig === 'none' || sig.startsWith('key:')) {
      this.propsBody.innerHTML = `
        <div class="empty-inspector" style="padding:12px 6px">
          <div class="big-ic">🖱️</div>
          <div>在舞台或上方大纲中选择 <b style="color:var(--text)">篝火</b> 或 <b style="color:var(--text)">战旗</b>，<br/>即可调整位置与场景参数。</div>
        </div>`;
      return;
    }

    const id = sig as ObjectId;
    const o = store.state.scene.objects[id];
    const slider = (
      key: string,
      label: string,
      min: number,
      max: number,
      step: number,
      unit: string,
      digits: number,
      accent: string,
      value: number,
    ) =>
      `<slider-field data-prop="${key}" label="${label}" min="${min}" max="${max}" step="${step}" value="${value}" unit="${unit}" digits="${digits}" accent="${accent}"></slider-field>`;

    let extra = '';
    if (id === 'fire') {
      const f = o as Extract<SceneObject, { id: 'fire' }>;
      extra =
        slider('glowRadius', '光晕半径', 80, 260, 2, ' px', 0, 'fire', f.glowRadius) +
        slider('flameScale', '火焰尺寸', 0.6, 1.6, 0.05, ' ×', 2, 'fire', f.flameScale);
    } else {
      const f = o as Extract<SceneObject, { id: 'flag' }>;
      extra =
        slider('poleHeight', '旗杆高度', 160, 320, 2, ' px', 0, 'flag', f.poleHeight) +
        slider('width', '旗面宽度', 100, 220, 2, ' px', 0, 'flag', f.width) +
        slider('height', '旗面高度', 60, 140, 2, ' px', 0, 'flag', f.height) +
        slider('spatialCycles', '旗面波数', 0.5, 3, 0.1, ' 周期', 1, 'phase', f.spatialCycles);
    }

    this.propsBody.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px">
        ${slider('x', '锚点 X 坐标', 30, 930, 1, ' px', 0, 'accent', Math.round(o.x))}
        ${slider('y', '锚点 Y 坐标', 180, 530, 1, ' px', 0, 'accent', Math.round(o.y))}
        ${slider('scale', '整体缩放', 0.6, 1.6, 0.05, ' ×', 2, 'accent', o.scale)}
        ${extra}
      </div>`;

    this.propsBody.querySelectorAll<SliderField>('slider-field[data-prop]').forEach((sf) => {
      const key = sf.dataset.prop as string;
      sf.addEventListener('pointerdown', () => store.checkpoint(`调整${o.name}属性`));
      sf.addEventListener('slide', (ev: Event) => {
        const v = (ev as CustomEvent<{ value: number }>).detail.value;
        updateObject(id, { [key]: v }, 'live');
      });
      sf.addEventListener('change', () => store.afterInteraction());
    });
  }

  private syncPropSliders(): void {
    const sel = store.selection;
    if (!sel || sel.kind !== 'object') return;
    const o = store.state.scene.objects[sel.objectId];
    this.propsBody.querySelectorAll<SliderField>('slider-field[data-prop]').forEach((sf) => {
      const key = sf.dataset.prop as string;
      const v = (o as unknown as Record<string, number>)[key];
      if (typeof v === 'number') sf.syncValue(v);
    });
  }

  /* ---------------- 重置 ---------------- */

  private resetArmed = false;
  private resetTimer: ReturnType<typeof setTimeout> | null = null;
  private bindReset(): void {
    this.querySelector('[data-reset]')?.addEventListener('click', (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (!this.resetArmed) {
        this.resetArmed = true;
        btn.textContent = '⚠ 再点一次确认重置（当前调校将被示例工程覆盖）';
        btn.style.borderColor = 'rgba(248,113,113,0.6)';
        btn.style.color = '#fca5a5';
        this.resetTimer = setTimeout(() => {
          this.resetArmed = false;
          btn.textContent = '↺ 重置为示例工程';
          btn.style.borderColor = '';
          btn.style.color = '';
        }, 3200);
        return;
      }
      if (this.resetTimer) clearTimeout(this.resetTimer);
      this.resetArmed = false;
      store.resetProject();
      btn.textContent = '↺ 重置为示例工程';
      btn.style.borderColor = '';
      btn.style.color = '';
      showToast('已恢复主美场景 + 美术调好的示例关键帧', 'ok');
    });
  }

  /* ---------------- 流程清单 ---------------- */

  private renderFlow(): void {
    const steps = workflowStatus(store.state);
    if (this.exportedFlag) {
      steps[steps.length - 1] = { ...steps[steps.length - 1], done: true, detail: '已导出 JSON / Markdown，可交付程序与主美' };
    }
    this.flowList.innerHTML = steps
      .map(
        (s) => `
        <div class="flow-step ${s.done ? 'done' : ''}">
          <span class="check">✓</span>
          <span class="step-body">
            <b>${s.label}</b>
            <span>${s.detail}</span>
          </span>
        </div>`,
      )
      .join('');
  }
}

export function registerScenePanel(): void {
  if (!customElements.get('scene-panel')) {
    customElements.define('scene-panel', ScenePanel);
  }
}
