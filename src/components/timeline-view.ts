import Konva from 'konva';
import { store } from '../core/store';
import type { TrackId, Track, Keyframe } from '../core/types';
import { clamp } from '../core/types';
import { sampleTrack } from '../core/sampling';
import {
  upsertKeyframe,
  dragKeyframe,
  finishKeyframeDrag,
  alignTrackSeam,
} from '../core/actions';

/**
 * <timeline-editor> —— Konva 时间轴
 * 三条轨道：火光亮度 / 旗帜幅度 / 旗帜相位。
 * 支持：标尺拖动 scrub、双击空白加点、菱形关键帧拖拽（横改帧/纵改值，整数帧吸附）、
 * 选中、删除（Del 由全局快捷键处理）、缩放、节拍网格、首尾接缝线、播放头。
 */

const RULER_H = 30;
const LANE_H = 82;
const PAD_L = 16;
const PAD_R = 20;
const TRACK_ORDER: TrackId[] = ['fire.brightness', 'flag.amplitude', 'flag.phase'];

interface KeyNode {
  group: Konva.Group;
  diamond: Konva.RegularPolygon;
  ring: Konva.Circle;
  trackId: TrackId;
  keyId: string;
}

export class TimelineEditor extends HTMLElement {
  private stage!: Konva.Stage;
  private layer!: Konva.Layer;
  private gridGroup!: Konva.Group;
  private curveGroup!: Konva.Group;
  private keyGroup!: Konva.Group;
  private playGroup!: Konva.Group;
  private playLine!: Konva.Line;

  private scrollEl!: HTMLDivElement;
  private host!: HTMLDivElement;
  private zoomInput!: HTMLInputElement;
  private readoutEl!: HTMLElement;
  private playBtn!: HTMLButtonElement;

  private px = 12;
  private W = 0;
  private H = RULER_H + LANE_H * TRACK_ORDER.length;
  private layoutSig = '';
  private keyNodes = new Map<string, KeyNode>();
  private curvePaths = new Map<TrackId, { area: Konva.Path; line: Konva.Path }>();
  private scrubbing = false;
  private unsub: (() => void) | null = null;
  private onWindowMouseUp = () => {
    this.scrubbing = false;
  };

  connectedCallback(): void {
    if (this.stage) return;
    this.innerHTML = `
      <div class="timeline-card">
        <div class="tl-toolbar">
          <span class="tl-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4f8cff" stroke-width="2" stroke-linecap="round"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>
            关键帧时间轴
          </span>
          <div class="transport">
            <button class="icon-btn" data-transport="step-back" title="上一帧 (←)">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>
            </button>
            <button class="icon-btn" data-transport="stop" title="回到首帧">
              <svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
            </button>
            <button class="icon-btn" data-transport="play" title="播放/暂停 (空格)">
              <svg data-icon="play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            </button>
            <button class="icon-btn" data-transport="step-fwd" title="下一帧 (→)">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM4 5l11 7-11 7z"/></svg>
            </button>
          </div>
          <span class="tl-readout" data-tl="readout">帧 00 / 59 · 0.00s</span>
          <label class="tl-zoom">
            缩放
            <input type="range" min="7" max="26" step="1" value="12" data-tl="zoom" />
          </label>
          <span class="spacer" style="flex:1"></span>
        </div>
        <div class="tl-body">
          <div class="tl-labels">
            <div class="tl-label-ruler">轨道 / 当前值</div>
            ${TRACK_ORDER.map(
              (id, i) => `
              <div class="tl-label-row" data-label="${id}" style="height:${LANE_H}px;flex:none">
                <div class="tl-label-main">
                  <span class="tl-color-dot" style="background:${this.trackColor(id)};box-shadow:0 0 8px ${this.trackColor(id)}66"></span>
                  ${this.trackLabel(id)}
                </div>
                <div class="tl-label-val" data-label-val="${id}">—</div>
                <div class="tl-label-actions">
                  <button class="tl-mini-btn" data-act="add" data-track="${id}" title="在播放头帧添加关键帧">＋</button>
                  <button class="tl-mini-btn" data-act="seam" data-track="${id}" title="首尾帧幅度对齐">⇄</button>
                </div>
              </div>`
            ).join('')}
          </div>
          <div class="tl-scroll" data-tl="scroll">
            <div class="tl-host" data-tl="host"></div>
          </div>
        </div>
      </div>
    `;

    this.scrollEl = this.querySelector('[data-tl="scroll"]') as HTMLDivElement;
    this.host = this.querySelector('[data-tl="host"]') as HTMLDivElement;
    this.zoomInput = this.querySelector('[data-tl="zoom"]') as HTMLInputElement;
    this.readoutEl = this.querySelector('[data-tl="readout"]') as HTMLElement;
    this.playBtn = this.querySelector('[data-transport="play"]') as HTMLButtonElement;

    // 初始缩放适配宽度
    const avail = this.scrollEl.clientWidth - PAD_L - PAD_R;
    const N = store.totalFrames;
    if (avail > 200) this.px = clamp(Math.floor(avail / N), 8, 18);
    this.zoomInput.value = String(this.px);
    this.setRangeFill(this.zoomInput);

    this.initKonva();
    this.bindToolbar();
    this.bindCanvas();
    window.addEventListener('mouseup', this.onWindowMouseUp);

    this.unsub = store.subscribe((e) => {
      if (e.kind === 'change' || e.kind === 'selection' || e.kind === 'history') {
        this.syncFromStore();
      } else if (e.kind === 'tick') {
        this.updatePlayhead(e.frame);
      }
    });

    this.syncFromStore();
    this.updatePlayhead(store.playhead);
  }

  disconnectedCallback(): void {
    this.unsub?.();
    window.removeEventListener('mouseup', this.onWindowMouseUp);
    this.stage?.destroy();
  }

  /* ---------------- 布局映射 ---------------- */

  private trackColor(id: TrackId): string {
    return store.state.tracks[id]?.color ?? '#4f8cff';
  }
  private trackLabel(id: TrackId): string {
    return store.state.tracks[id]?.label ?? id;
  }

  private laneIndex(id: TrackId): number {
    return TRACK_ORDER.indexOf(id);
  }
  private laneTop(i: number): number {
    return RULER_H + i * LANE_H;
  }
  private plotTop(i: number): number {
    return this.laneTop(i) + 16;
  }
  private plotBottom(i: number): number {
    return this.laneTop(i) + LANE_H - 12;
  }
  private xOf(frame: number): number {
    return PAD_L + frame * this.px;
  }
  private frameOfX(x: number): number {
    return (x - PAD_L) / this.px;
  }
  private yOfValue(track: Track, v: number, i: number): number {
    const t = (v - track.min) / (track.max - track.min);
    return this.plotBottom(i) - t * (this.plotBottom(i) - this.plotTop(i));
  }
  private valueOfY(track: Track, y: number, i: number): number {
    const t = (this.plotBottom(i) - y) / (this.plotBottom(i) - this.plotTop(i));
    return track.min + clamp(t, 0, 1) * (track.max - track.min);
  }

  private setRangeFill(input: HTMLInputElement): void {
    const min = Number(input.min);
    const max = Number(input.max);
    const pct = ((Number(input.value) - min) / (max - min)) * 100;
    input.style.setProperty('--fill', `${pct}%`);
  }

  /* ---------------- Konva 初始化 ---------------- */

  private initKonva(): void {
    this.W = PAD_L + store.totalFrames * this.px + PAD_R;
    this.host.style.width = `${this.W}px`;
    this.host.style.height = `${this.H}px`;
    this.stage = new Konva.Stage({ container: this.host, width: this.W, height: this.H });
    this.layer = new Konva.Layer();
    this.stage.add(this.layer);
    this.gridGroup = new Konva.Group();
    this.curveGroup = new Konva.Group();
    this.keyGroup = new Konva.Group();
    this.playGroup = new Konva.Group();
    this.layer.add(this.gridGroup, this.curveGroup, this.keyGroup, this.playGroup);

    this.playLine = new Konva.Line({
      points: [0, 8, 0, this.H],
      stroke: '#ffd166',
      strokeWidth: 1.6,
      opacity: 0.9,
      listening: false,
    });
    const handle = new Konva.Path({
      data: 'M -7 0 L 7 0 L 0 11 Z',
      fill: '#ffd166',
      stroke: '#0a0f1c',
      strokeWidth: 1,
    });
    this.playGroup.add(this.playLine, handle);
    this.playGroup.listening(false);
  }

  private applyLayout(): void {
    this.W = PAD_L + store.totalFrames * this.px + PAD_R;
    this.host.style.width = `${this.W}px`;
    this.host.style.height = `${this.H}px`;
    this.stage.size({ width: this.W, height: this.H });
    this.layoutSig = ''; // 强制重建网格
    this.syncFromStore();
  }

  /* ---------------- 工具栏 ---------------- */

  private bindToolbar(): void {
    this.querySelector('[data-transport="play"]')?.addEventListener('click', () => store.togglePlay());
    this.querySelector('[data-transport="stop"]')?.addEventListener('click', () => {
      store.pause();
      store.seek(0);
    });
    this.querySelector('[data-transport="step-back"]')?.addEventListener('click', () => store.stepFrame(-1));
    this.querySelector('[data-transport="step-fwd"]')?.addEventListener('click', () => store.stepFrame(1));

    this.zoomInput.addEventListener('input', () => {
      this.px = Number(this.zoomInput.value);
      this.setRangeFill(this.zoomInput);
      this.applyLayout();
    });

    this.querySelectorAll<HTMLButtonElement>('.tl-mini-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.track as TrackId;
        const act = btn.dataset.act;
        if (act === 'add') {
          const t = store.state.tracks[id];
          const f = Math.round(store.playhead);
          const v = sampleTrack(t, store.playhead, store.totalFrames);
          upsertKeyframe(id, f, v);
        } else if (act === 'seam') {
          alignTrackSeam(id);
        }
      });
    });
  }

  /* ---------------- 画布交互 ---------------- */

  private bindCanvas(): void {
    // 标尺 scrub
    this.stage.on('mousedown', (e) => {
      const pos = this.stage.getPointerPosition();
      if (!pos) return;
      if (pos.y <= RULER_H + 6) {
        this.scrubbing = true;
        this.scrubTo(pos.x);
      }
      void e;
    });
    this.stage.on('mousemove', () => {
      if (!this.scrubbing) return;
      const pos = this.stage.getPointerPosition();
      if (pos) this.scrubTo(pos.x);
    });
    window.addEventListener('mouseup', this.onWindowMouseUp);

    // 双击轨道空白：在该帧 / 该值处加点
    this.stage.on('dblclick', (e) => {
      const pos = this.stage.getPointerPosition();
      if (!pos || pos.y <= RULER_H) return;
      const lane = this.laneAtY(pos.y);
      if (lane < 0) return;
      const id = TRACK_ORDER[lane];
      const track = store.state.tracks[id];
      const frame = Math.round(this.frameOfX(pos.x));
      const value = this.valueOfY(track, pos.y, lane);
      upsertKeyframe(id, frame, value);
      e.cancelBubble = true;
    });
  }

  private laneAtY(y: number): number {
    for (let i = 0; i < TRACK_ORDER.length; i++) {
      if (y >= this.laneTop(i) && y <= this.laneTop(i) + LANE_H) return i;
    }
    return -1;
  }

  private scrubTo(x: number): void {
    const f = clamp(Math.round(this.frameOfX(x)), 0, store.totalFrames - 1);
    store.seek(f);
  }

  /* ---------------- 网格 ---------------- */

  private buildGrid(): void {
    this.gridGroup.destroyChildren();
    const p = store.state;
    const N = store.totalFrames;
    const beats = p.rhythm.beatsPerLoop;

    // 标尺底
    this.gridGroup.add(
      new Konva.Rect({ x: 0, y: 0, width: this.W, height: RULER_H, fill: '#0d162b', listening: false }),
    );
    this.gridGroup.add(
      new Konva.Line({ points: [0, RULER_H, this.W, RULER_H], stroke: '#22304f', strokeWidth: 1, listening: false }),
    );

    // 轨道背景
    TRACK_ORDER.forEach((id, i) => {
      const top = this.laneTop(i);
      this.gridGroup.add(
        new Konva.Rect({
          x: 0,
          y: top,
          width: this.W,
          height: LANE_H,
          fill: i % 2 === 0 ? '#0a1120' : '#0c1426',
          listening: false,
        }),
      );
      // 值域参考线
      const track = p.tracks[id];
      const fractions = track.kind === 'phase' ? [0, 0.5, 1] : [0, 0.5, 1];
      fractions.forEach((fr) => {
        const y = this.plotBottom(i) - fr * (this.plotBottom(i) - this.plotTop(i));
        this.gridGroup.add(
          new Konva.Line({
            points: [0, y, this.W, y],
            stroke: 'rgba(120,150,210,0.10)',
            strokeWidth: 1,
            listening: false,
          }),
        );
      });
      // 轨道分隔线
      this.gridGroup.add(
        new Konva.Line({
          points: [0, top + LANE_H, this.W, top + LANE_H],
          stroke: '#1c2947',
          strokeWidth: 1,
          listening: false,
        }),
      );
    });

    // 节拍竖线（全高）
    for (let b = 0; b <= beats; b++) {
      const frame = (b / beats) * N;
      const x = this.xOf(Math.min(frame, N - 1));
      this.gridGroup.add(
        new Konva.Line({
          points: [x, 0, x, this.H],
          stroke: b % (beats / 2 || 1) === 0 ? 'rgba(79,140,255,0.30)' : 'rgba(79,140,255,0.14)',
          strokeWidth: 1,
          listening: false,
        }),
      );
    }

    // 帧刻度 + 数字（每 5 帧）
    for (let f = 0; f < N; f++) {
      const x = this.xOf(f);
      const major = f % 5 === 0;
      this.gridGroup.add(
        new Konva.Line({
          points: [x, RULER_H - (major ? 8 : 4), x, RULER_H],
          stroke: major ? '#51648f' : '#2c3d66',
          strokeWidth: 1,
          listening: false,
        }),
      );
      if (major) {
        const t = new Konva.Text({
          x: x - 14,
          y: 4,
          width: 28,
          align: 'center',
          text: String(f),
          fontSize: 10,
          fontFamily: 'Consolas, monospace',
          fill: '#7d90bd',
          listening: false,
        });
        this.gridGroup.add(t);
      }
    }

    // 首尾接缝标记（frame 0 与 N-1）
    [0, N - 1].forEach((f) => {
      const x = this.xOf(f);
      this.gridGroup.add(
        new Konva.Line({
          points: [x, RULER_H, x, this.H],
          stroke: 'rgba(52,211,153,0.55)',
          strokeWidth: 1.4,
          dash: [5, 4],
          listening: false,
        }),
      );
    });

    this.gridGroup.getLayer()?.batchDraw();
  }

  /* ---------------- 曲线与关键帧同步 ---------------- */

  private buildCurveData(track: Track, lane: number): { line: string; area: string } {
    const N = store.totalFrames;
    const pts: { x: number; y: number }[] = [];
    const steps = N * 2;
    for (let s = 0; s <= steps; s++) {
      const f = (s / steps) * (N - 1);
      const v = sampleTrack(track, f, N);
      pts.push({ x: this.xOf(f), y: this.yOfValue(track, v, lane) });
    }
    let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) line += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
    const baseY = this.plotBottom(lane);
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`;
    return { line, area };
  }

  syncFromStore(): void {
    if (!this.stage) return;
    const p = store.state;
    const N = store.totalFrames;
    const sig = `${N}|${p.rhythm.beatsPerLoop}|${this.px}|${this.W}`;
    if (sig !== this.layoutSig) {
      this.layoutSig = sig;
      this.buildGrid();
    }

    // 曲线
    TRACK_ORDER.forEach((id, lane) => {
      const track = p.tracks[id];
      const data = this.buildCurveData(track, lane);
      let nodes = this.curvePaths.get(id);
      if (!nodes) {
        const area = new Konva.Path({
          data: data.area,
          fill: track.color,
          opacity: 0.1,
          listening: false,
        });
        const line = new Konva.Path({
          data: data.line,
          stroke: track.color,
          strokeWidth: 2.4,
          lineJoin: 'round',
          lineCap: 'round',
          shadowColor: track.color,
          shadowBlur: 6,
          shadowOpacity: 0.35,
          listening: false,
        });
        this.curveGroup.add(area, line);
        nodes = { area, line };
        this.curvePaths.set(id, nodes);
      } else {
        nodes.area.data(data.area);
        nodes.line.data(data.line);
        nodes.area.fill(track.color);
        nodes.line.stroke(track.color);
      }
    });

    // 关键帧节点对账
    const alive = new Set<string>();
    TRACK_ORDER.forEach((id, lane) => {
      const track = p.tracks[id];
      track.keys.forEach((k) => {
        alive.add(k.id);
        let node = this.keyNodes.get(k.id);
        const x = this.xOf(k.frame);
        const y = this.yOfValue(track, k.v, lane);
        if (!node) {
          node = this.createKeyNode(track, k, id, lane);
          this.keyNodes.set(k.id, node);
        }
        node.group.position({ x, y });
        node.diamond.fill(track.color);
        const selected =
          store.selection?.kind === 'keyframe' &&
          store.selection.trackId === id &&
          store.selection.keyId === k.id;
        node.ring.visible(selected);
        node.diamond.scale({ x: selected ? 1.25 : 1, y: selected ? 1.25 : 1 });
      });
    });
    this.keyNodes.forEach((node, id) => {
      if (!alive.has(id)) {
        node.group.destroy();
        this.keyNodes.delete(id);
      }
    });

    // 标签当前值（播放头处采样）
    this.updateLabelValues(store.playhead);

    // 播放按钮图标
    const icon = this.playBtn.querySelector('[data-icon="play"]');
    if (icon) {
      icon.setAttribute(
        'd',
        store.playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5v14l11-7z',
      );
    }

    this.layer.batchDraw();
  }

  private createKeyNode(track: Track, k: Keyframe, trackId: TrackId, lane: number): KeyNode {
    const group = new Konva.Group({
      x: this.xOf(k.frame),
      y: this.yOfValue(track, k.v, lane),
      draggable: true,
    });
    const diamond = new Konva.RegularPolygon({
      sides: 4,
      radius: 8,
      rotation: 45,
      fill: track.color,
      stroke: '#0a0f1c',
      strokeWidth: 1.5,
      shadowColor: track.color,
      shadowBlur: 8,
      shadowOpacity: 0.6,
    });
    const ring = new Konva.Circle({
      radius: 13,
      stroke: '#ffffff',
      strokeWidth: 2,
      visible: false,
      listening: false,
    });
    const hit = new Konva.Circle({ radius: 16, fill: 'rgba(0,0,0,0)' });
    group.add(ring, diamond, hit);
    this.keyGroup.add(group);

    group.on('click', (e) => {
      e.cancelBubble = true;
      store.setSelection({ kind: 'keyframe', trackId, keyId: k.id });
    });
    group.on('dragstart', () => {
      store.setSelection({ kind: 'keyframe', trackId, keyId: k.id });
      store.checkpoint('拖拽关键帧');
    });
    group.on('dragmove', () => {
      const pos = group.position();
      const frame = this.frameOfX(pos.x);
      const value = this.valueOfY(track, pos.y, lane);
      dragKeyframe(trackId, k.id, frame, value);
    });
    group.on('dragend', () => {
      finishKeyframeDrag(trackId, k.id);
    });

    return { group, diamond, ring, trackId, keyId: k.id };
  }

  private updateLabelValues(frame: number): void {
    const N = store.totalFrames;
    TRACK_ORDER.forEach((id) => {
      const track = store.state.tracks[id];
      const el = this.querySelector(`[data-label-val="${id}"]`) as HTMLElement | null;
      if (!el) return;
      const v = sampleTrack(track, frame, N);
      el.textContent =
        track.kind === 'phase' ? `当前 ${v.toFixed(0)}°` : `当前 ${Math.round(v * 100)}%`;
    });
  }

  private updatePlayhead(frame: number): void {
    if (!this.playGroup) return;
    const x = this.xOf(frame);
    this.playGroup.x(x);
    const N = store.totalFrames;
    const f = Math.floor(frame);
    if (this.readoutEl) {
      this.readoutEl.textContent = `帧 ${String(f).padStart(2, '0')}/${N - 1} · ${(frame / store.state.loop.fps).toFixed(2)}s`;
    }
    this.updateLabelValues(frame);
  }
}

export function registerTimelineEditor(): void {
  if (!customElements.get('timeline-editor')) {
    customElements.define('timeline-editor', TimelineEditor);
  }
}
