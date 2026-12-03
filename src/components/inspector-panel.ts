import { store } from '../core/store';
import type { TrackId } from '../core/types';
import { totalFramesOf } from '../core/types';
import { seamDelta, sampleTrack } from '../core/sampling';
import {
  editSelectedKeyframe,
  liveEditSelectedKeyframe,
  deleteSelectedKeyframe,
  setTrackInterp,
  alignTrackSeam,
  alignAllSeams,
  toggleSeamLinked,
  updateLoop,
  updateRhythm,
  applyRhythmTemplate,
  upsertKeyframe,
} from '../core/actions';
import type { SliderField } from '../ui/controls';

const TRACK_ORDER: TrackId[] = ['fire.brightness', 'flag.amplitude', 'flag.phase'];

/**
 * <inspector-panel> —— 右侧上下文检查器
 * 播放控制 / 关键帧逐帧微调 / 循环与节奏匹配 / 首尾对齐 / 导出入口
 */
export class InspectorPanel extends HTMLElement {
  private keyBody!: HTMLElement;
  private keySig = '';
  private keyValueSlider: SliderField | null = null;
  private keyFrameInput: HTMLInputElement | null = null;
  private insReadout!: HTMLElement;
  private insPlayBtn!: HTMLButtonElement;
  private lampFire!: HTMLElement;
  private lampFlag!: HTMLElement;
  private rhythmClock!: HTMLElement;
  private unsub: (() => void) | null = null;

  connectedCallback(): void {
    if (this.isConnected && this.querySelector('.panel')) return;
    this.innerHTML = `
      <aside class="panel">
        <div class="panel-scroll">

          <section class="section">
            <div class="section-title"><span class="dot" style="background:var(--playhead);box-shadow:0 0 10px var(--playhead)"></span>播放控制</div>
            <div class="transport" style="justify-content:center">
              <button class="icon-btn" data-ins-transport="step-back" title="上一帧">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>
              </button>
              <button class="icon-btn" data-ins-transport="stop" title="回到首帧">
                <svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
              </button>
              <button class="icon-btn" data-ins-transport="play" title="播放/暂停 (空格)" style="width:38px;height:38px">
                <svg data-ins-icon="play" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
              </button>
              <button class="icon-btn" data-ins-transport="step-fwd" title="下一帧">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM4 5l11 7-11 7z"/></svg>
              </button>
            </div>
            <div class="tl-readout" data-ins="readout" style="min-width:0;width:100%;text-align:center">帧 00 / 59 · 0.00s</div>
          </section>

          <section class="section">
            <div class="section-title"><span class="dot" style="background:var(--accent)"></span>关键帧 · 逐帧微调</div>
            <div data-key-body></div>
          </section>

          <section class="section">
            <div class="section-title"><span class="dot" style="background:var(--flag);box-shadow:0 0 10px var(--flag)"></span>循环参数</div>
            <div class="field-row">
              <label class="field">
                <span class="field-label">循环时长 (秒)</span>
                <input type="number" data-loop="duration" min="0.5" max="10" step="0.1" value="2" />
              </label>
              <label class="field">
                <span class="field-label">帧率 (fps)</span>
                <select data-loop="fps">
                  <option value="24">24</option>
                  <option value="30" selected>30</option>
                  <option value="60">60</option>
                </select>
              </label>
            </div>
            <div class="seam-status" style="cursor:default">
              <span>总帧数</span>
              <span class="seam-delta" data-loop="frames" style="margin-left:auto">60 帧（2.0s × 30fps）</span>
            </div>
          </section>

          <section class="section">
            <div class="section-title"><span class="dot" style="background:var(--phase);box-shadow:0 0 10px var(--phase)"></span>节奏匹配 · 火光同拍</div>
            <slider-field label="每循环周期数（共用时钟）" min="1" max="8" step="1" value="3" unit=" 周期" digits="0" accent="phase" data-rhythm="cycles"></slider-field>
            <slider-field label="节拍网格（拍/循环）" min="2" max="16" step="1" value="6" unit=" 拍" digits="0" accent="accent" data-rhythm="beats"></slider-field>
            <div class="toggle-row">
              <span>锁定火光 / 旗帜共用节奏时钟</span>
              <button class="switch on" data-rhythm="linked" role="switch" aria-checked="true"></button>
            </div>
            <div class="rhythm-lamps">
              <div class="rhythm-lamp fire"><span class="lamp" data-lamp="fire"></span>火光</div>
              <div class="rhythm-lamp flag"><span class="lamp" data-lamp="flag"></span>旗帜</div>
              <div class="rhythm-clock" data-rhythm="clock"></div>
            </div>
            <button class="btn btn-fire btn-block" data-rhythm="template">⚡ 一键匹配节奏（重建同网格关键帧）</button>
            <p class="role-hint">火光明灭与旗帜摆动共用同一周期时钟；时间轴蓝色节拍线即共同节拍，关键帧尽量落在节拍/半拍上。</p>
          </section>

          <section class="section">
            <div class="section-title"><span class="dot" style="background:var(--ok);box-shadow:0 0 10px var(--ok)"></span>循环接缝 · 首尾对齐</div>
            <div class="toggle-row">
              <span>首尾幅度联动（改一端镜像另一端）</span>
              <button class="switch on" data-seam="linked" role="switch" aria-checked="true"></button>
            </div>
            <div data-seam="list" style="display:flex;flex-direction:column;gap:6px"></div>
            <button class="btn btn-block" data-seam="all">⇄ 一键对齐全部轨道首尾</button>
          </section>

          <section class="section">
            <div class="section-title"><span class="dot" style="background:var(--fire-hi);box-shadow:0 0 10px var(--fire-hi)"></span>导出交接</div>
            <button class="btn btn-primary btn-block" data-export="json">📦 导出关键帧说明 JSON（给程序挂状态机）</button>
            <button class="btn btn-ghost btn-block" data-export="md">📄 导出动效规范 Markdown（给主美）</button>
            <p class="role-hint">导出内容含循环参数、三条轨道关键帧表、节奏时钟、运行时采样公式与状态机过渡时长建议。</p>
          </section>

        </div>
      </aside>
    `;

    this.keyBody = this.querySelector('[data-key-body]') as HTMLElement;
    this.insReadout = this.querySelector('[data-ins="readout"]') as HTMLElement;
    this.insPlayBtn = this.querySelector('[data-ins-transport="play"]') as HTMLButtonElement;
    this.lampFire = this.querySelector('[data-lamp="fire"]') as HTMLElement;
    this.lampFlag = this.querySelector('[data-lamp="flag"]') as HTMLElement;
    this.rhythmClock = this.querySelector('[data-rhythm="clock"]') as HTMLElement;

    this.bindStatic();

    this.unsub = store.subscribe((e) => {
      if (e.kind === 'tick') {
        this.updateTick(e.frame);
      } else if (e.kind === 'change' || e.kind === 'selection' || e.kind === 'history') {
        this.refreshKeyEditor();
        this.syncKeyControls();
        this.syncStaticControls();
        this.renderSeamList();
        this.syncTransportIcon();
      }
    });

    this.refreshKeyEditor();
    this.syncStaticControls();
    this.renderSeamList();
    this.syncTransportIcon();
    this.updateTick(store.playhead);
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  /* ---------------- 静态控件绑定 ---------------- */

  private bindStatic(): void {
    this.querySelectorAll<HTMLButtonElement>('[data-ins-transport]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.insTransport;
        if (act === 'play') store.togglePlay();
        else if (act === 'stop') {
          store.pause();
          store.seek(0);
        } else if (act === 'step-back') store.stepFrame(-1);
        else if (act === 'step-fwd') store.stepFrame(1);
      });
    });

    const dur = this.querySelector<HTMLInputElement>('[data-loop="duration"]');
    dur?.addEventListener('change', () => {
      const v = Number(dur.value);
      if (Number.isFinite(v)) updateLoop({ durationSec: v });
    });
    const fps = this.querySelector<HTMLSelectElement>('[data-loop="fps"]');
    fps?.addEventListener('change', () => updateLoop({ fps: Number(fps.value) }));

    this.bindRhythmSlider('cycles', (v) => ({ cyclesPerLoop: v }), () => store.state.rhythm.cyclesPerLoop);
    this.bindRhythmSlider('beats', (v) => ({ beatsPerLoop: v }), () => store.state.rhythm.beatsPerLoop);

    this.querySelector('[data-rhythm="linked"]')?.addEventListener('click', () => {
      updateRhythm({ linked: !store.state.rhythm.linked });
    });
    this.querySelector('[data-rhythm="template"]')?.addEventListener('click', () => applyRhythmTemplate());

    this.querySelector('[data-seam="linked"]')?.addEventListener('click', () => toggleSeamLinked());
    this.querySelector('[data-seam="all"]')?.addEventListener('click', () => alignAllSeams());

    this.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.export === 'md' ? 'md' : 'json';
        window.dispatchEvent(new CustomEvent('sm:open-export', { detail: { tab } }));
      });
    });
  }

  private bindRhythmSlider(
    name: 'cycles' | 'beats',
    patch: (v: number) => Partial<{ cyclesPerLoop: number; beatsPerLoop: number }>,
    get: () => number,
  ): void {
    const slider = this.querySelector<SliderField>(`slider-field[data-rhythm="${name}"]`);
    if (!slider) return;
    slider.addEventListener('pointerdown', () => store.checkpoint('调整节奏'));
    slider.addEventListener('slide', (ev: Event) => {
      const v = (ev as CustomEvent<{ value: number }>).detail.value;
      store.liveMutate((d) => Object.assign(d.rhythm, patch(v)));
    });
    slider.addEventListener('change', () => store.afterInteraction());
    (slider as unknown as { _get?: () => number })._get = get;
  }

  private syncStaticControls(): void {
    const p = store.state;
    const dur = this.querySelector<HTMLInputElement>('[data-loop="duration"]');
    if (dur && document.activeElement !== dur) dur.value = String(p.loop.durationSec);
    const fps = this.querySelector<HTMLSelectElement>('[data-loop="fps"]');
    if (fps) fps.value = String(p.loop.fps);
    const frames = this.querySelector('[data-loop="frames"]');
    if (frames) frames.textContent = `${totalFramesOf(p.loop)} 帧（${p.loop.durationSec.toFixed(1)}s × ${p.loop.fps}fps）`;

    const cycles = this.querySelector<SliderField>('slider-field[data-rhythm="cycles"]');
    cycles?.syncValue(p.rhythm.cyclesPerLoop);
    const beats = this.querySelector<SliderField>('slider-field[data-rhythm="beats"]');
    beats?.syncValue(p.rhythm.beatsPerLoop);

    this.setSwitch('[data-rhythm="linked"]', p.rhythm.linked);
    this.setSwitch('[data-seam="linked"]', p.seamLinked);

    const hz = p.rhythm.cyclesPerLoop / p.loop.durationSec;
    const gridPerMin = (p.rhythm.beatsPerLoop / p.loop.durationSec) * 60;
    const cellSec = p.loop.durationSec / p.rhythm.beatsPerLoop;
    if (this.rhythmClock) {
      this.rhythmClock.innerHTML = `${hz.toFixed(2)} Hz 共用时钟<br>网格 ${gridPerMin.toFixed(0)} 格/分 · 每格 ${cellSec.toFixed(2)}s`;
    }
  }

  private setSwitch(selector: string, on: boolean): void {
    const btn = this.querySelector<HTMLButtonElement>(selector);
    if (!btn) return;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-checked', String(on));
  }

  /* ---------------- 关键帧编辑器 ---------------- */

  private refreshKeyEditor(): void {
    const sel = store.selection;
    let sig = 'none';
    if (sel?.kind === 'object') sig = `obj:${sel.objectId}`;
    if (sel?.kind === 'keyframe') sig = `key:${sel.trackId}:${sel.keyId}`;
    if (sig === this.keySig) {
      this.syncKeyControls();
      return;
    }
    this.keySig = sig;
    this.keyValueSlider = null;
    this.keyFrameInput = null;

    if (sig === 'none') {
      this.keyBody.innerHTML = `
        <div class="empty-inspector">
          <div class="big-ic">🎞️</div>
          <div>未选中关键帧</div>
          <div>点击时间轴上的菱形，或双击轨道空白处添加关键帧</div>
          <div style="display:flex;flex-direction:column;gap:6px;width:100%;margin-top:4px">
            ${TRACK_ORDER.map(
              (id) =>
                `<button class="btn btn-ghost btn-sm" data-quick-add="${id}">＋ 在播放帧添加「${store.state.tracks[id].label}」</button>`,
            ).join('')}
          </div>
        </div>`;
      this.keyBody.querySelectorAll<HTMLButtonElement>('[data-quick-add]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.dataset.quickAdd as TrackId;
          const t = store.state.tracks[id];
          upsertKeyframe(id, Math.round(store.playhead), sampleTrack(t, store.playhead, store.totalFrames));
        });
      });
      return;
    }

    if (sig.startsWith('obj:')) {
      const id = sig.slice(4) as 'fire' | 'flag';
      const o = store.state.scene.objects[id];
      const icon = id === 'fire' ? '🔥' : '🚩';
      this.keyBody.innerHTML = `
        <div class="empty-inspector">
          <div class="big-ic">${icon}</div>
          <div>已选中场景对象「${o.name}」</div>
          <div>位置 / 缩放 / 专属参数在 <b style="color:var(--text)">左侧「场景属性」</b> 调整；<br/>关键帧动效随锚点自动跟随。</div>
        </div>`;
      return;
    }

    // keyframe
    const ksel = sel as { kind: 'keyframe'; trackId: TrackId; keyId: string };
    const track = store.state.tracks[ksel.trackId];
    const key = track.keys.find((k) => k.id === ksel.keyId);
    if (!key) {
      this.keySig = 'none';
      this.refreshKeyEditor();
      return;
    }
    const isPhase = track.kind === 'phase';
    const accent = isPhase ? 'phase' : ksel.trackId === 'fire.brightness' ? 'fire' : 'flag';
    const sliderValue = isPhase ? key.v : Math.round(key.v * 100);
    const maxV = isPhase ? 360 : 100;
    const unit = isPhase ? '°' : '%';
    const sliderLabel = isPhase ? '相位（度）' : '亮度 / 幅度（逐帧微调）';

    this.keyBody.innerHTML = `
      <div class="key-editor-head" style="margin-bottom:2px">
        <span class="key-track-tag" style="background:${track.color}22;color:${track.color};border:1px solid ${track.color}66">${track.label}</span>
        <span style="flex:1"></span>
        <button class="btn btn-sm" data-key-delete style="color:#fca5a5;border-color:rgba(248,113,113,0.4)">🗑 删除</button>
      </div>
      <div class="key-frame-stepper">
        <button class="stepper-btn" data-key-frame="-1" title="上一帧">‹</button>
        <input type="number" data-key-frame-input min="0" max="${store.totalFrames - 1}" step="1" value="${key.frame}" aria-label="关键帧帧号" />
        <button class="stepper-btn" data-key-frame="1" title="下一帧">›</button>
        <span style="font-size:11px;color:var(--text-faint)">帧 / 共 ${store.totalFrames} 帧</span>
      </div>
      <slider-field data-key-value label="${sliderLabel}" min="0" max="${maxV}" step="1" value="${sliderValue}" unit="${unit}" digits="0" accent="${accent}"></slider-field>
      <div class="field">
        <span class="field-label">轨道插值</span>
        <div class="seg" data-key-interp>
          <button data-interp="linear" class="${track.interp === 'linear' ? 'active' : ''}">线性</button>
          <button data-interp="smooth" class="${track.interp === 'smooth' ? 'active' : ''}">平滑曲线</button>
        </div>
      </div>
      <p class="role-hint" style="margin:0">提示：也可以直接在时间轴上上下拖拽菱形改变幅度；开启首尾联动后，端点帧修改会自动镜像到循环另一端。</p>
    `;

    this.keyValueSlider = this.keyBody.querySelector('slider-field[data-key-value]') as SliderField;
    this.keyFrameInput = this.keyBody.querySelector('[data-key-frame-input]') as HTMLInputElement;

    this.keyBody.querySelectorAll<HTMLButtonElement>('[data-key-frame]').forEach((b) => {
      b.addEventListener('click', () => {
        const delta = Number(b.dataset.keyFrame);
        const cur = this.currentKey()?.frame ?? 0;
        editSelectedKeyframe({ frame: cur + delta });
      });
    });
    this.keyFrameInput.addEventListener('change', () => {
      const v = Number(this.keyFrameInput?.value);
      if (Number.isFinite(v)) editSelectedKeyframe({ frame: v });
    });

    const valSlider = this.keyValueSlider;
    if (valSlider) {
      valSlider.addEventListener('pointerdown', () => store.checkpoint('逐帧调整幅度'));
      valSlider.addEventListener('slide', (ev: Event) => {
        const raw = (ev as CustomEvent<{ value: number }>).detail.value;
        liveEditSelectedKeyframe({ v: isPhase ? raw : raw / 100 });
      });
      valSlider.addEventListener('change', () => store.afterInteraction());
    }

    this.keyBody.querySelectorAll<HTMLButtonElement>('[data-interp]').forEach((b) => {
      b.addEventListener('click', () => setTrackInterp(ksel.trackId, b.dataset.interp as 'linear' | 'smooth'));
    });
    this.keyBody.querySelector('[data-key-delete]')?.addEventListener('click', () => deleteSelectedKeyframe());
  }

  private currentKey() {
    const sel = store.selection;
    if (!sel || sel.kind !== 'keyframe') return null;
    return store.state.tracks[sel.trackId].keys.find((k) => k.id === sel.keyId) ?? null;
  }

  private syncKeyControls(): void {
    const sel = store.selection;
    if (!sel || sel.kind !== 'keyframe') return;
    const track = store.state.tracks[sel.trackId];
    const key = track.keys.find((k) => k.id === sel.keyId);
    if (!key) return;
    if (this.keyValueSlider) {
      this.keyValueSlider.syncValue(track.kind === 'phase' ? key.v : Math.round(key.v * 100));
    }
    if (this.keyFrameInput && document.activeElement !== this.keyFrameInput) {
      this.keyFrameInput.value = String(key.frame);
    }
    // 插值按钮高亮
    this.keyBody.querySelectorAll<HTMLButtonElement>('[data-interp]').forEach((b) => {
      b.classList.toggle('active', b.dataset.interp === track.interp);
    });
  }

  /* ---------------- 首尾对齐列表 ---------------- */

  private renderSeamList(): void {
    const list = this.querySelector('[data-seam="list"]') as HTMLElement;
    if (!list) return;
    const N = store.totalFrames;
    list.innerHTML = TRACK_ORDER.map((id) => {
      const t = store.state.tracks[id];
      const delta = seamDelta(t, N);
      const eps = t.kind === 'phase' ? 0.5 : 0.02;
      const ok = Math.abs(delta) < eps;
      const deltaText = t.kind === 'phase' ? `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}°` : `${delta >= 0 ? '+' : ''}${delta.toFixed(3)}`;
      return `
        <div class="seam-status ${ok ? 'ok' : 'bad'}">
          <span style="width:8px;height:8px;border-radius:50%;background:${t.color};flex:none"></span>
          <span>${t.label}</span>
          <span class="seam-delta">Δ${deltaText}</span>
          <button class="tl-mini-btn" data-seam-one="${id}" title="对齐该轨道首尾" style="width:auto;height:22px;padding:0 8px;font-size:11px">对齐</button>
        </div>`;
    }).join('');
    list.querySelectorAll<HTMLButtonElement>('[data-seam-one]').forEach((b) => {
      b.addEventListener('click', () => alignTrackSeam(b.dataset.seamOne as TrackId));
    });
  }

  /* ---------------- 播放头 / 节拍灯 ---------------- */

  private syncTransportIcon(): void {
    const icon = this.insPlayBtn?.querySelector('[data-ins-icon="play"]');
    if (icon) icon.setAttribute('d', store.playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5v14l11-7z');
  }

  private updateTick(frame: number): void {
    const N = store.totalFrames;
    if (this.insReadout) {
      this.insReadout.textContent = `帧 ${String(Math.floor(frame)).padStart(2, '0')}/${N - 1} · ${(frame / store.state.loop.fps).toFixed(2)}s`;
    }
    this.syncTransportIcon();
    // 共享节拍灯：两条轨道在同一节拍网格上闪烁
    const beats = store.state.rhythm.beatsPerLoop;
    const bp = (frame / N) * beats;
    const phase = bp - Math.floor(bp);
    const lit = phase < 0.2;
    this.lampFire?.classList.toggle('lit', lit);
    this.lampFlag?.classList.toggle('lit', lit);
  }
}

export function registerInspectorPanel(): void {
  if (!customElements.get('inspector-panel')) {
    customElements.define('inspector-panel', InspectorPanel);
  }
}
