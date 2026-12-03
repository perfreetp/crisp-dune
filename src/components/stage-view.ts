import Konva from 'konva';
import { store } from '../core/store';
import { DESIGN_WIDTH, DESIGN_HEIGHT, clamp } from '../core/types';
import type { ProjectState } from '../core/types';
import { sampleTrack } from '../core/sampling';

/**
 * <stage-view> —— 中央场景预览（Konva）
 *  - 960×540 设计坐标系，等比适配容器
 *  - 篝火 / 旗帜为可拖拽锚点组；所有动效由时间轴轨道采样驱动
 *  - 每帧重建旗面波形、更新火焰与火星，全部使用循环整数倍频率保证 2s 无缝
 */

interface FlameNode {
  path: Konva.Path;
  w: number;
  h: number;
  phase: number;
  amp: number;
}

interface SparkNode {
  circle: Konva.Circle;
  seed: number;
  speed: number;
  r: number;
}

interface StarDot {
  x: number;
  y: number;
  r: number;
  phase: number;
}

const SEG = 28;

export class StageView extends HTMLElement {
  private stage!: Konva.Stage;
  private layer!: Konva.Layer;
  private world!: Konva.Group;
  private host!: HTMLDivElement;
  private ro: ResizeObserver | null = null;
  private raf = 0;
  private lastFrameLabel = -1;

  private fireGroup!: Konva.Group;
  private flagGroup!: Konva.Group;
  private fireGlow!: Konva.Circle;
  private groundGlow!: Konva.Ellipse;
  private flames: FlameNode[] = [];
  private sparks: SparkNode[] = [];
  private stars: StarDot[] = [];
  private starNodes: Konva.Circle[] = [];

  private cloth!: Konva.Path;
  private folds: Konva.Path[] = [];
  private emblem!: Konva.Star;

  private selBox!: Konva.Rect;
  private selLabel!: Konva.Text;

  connectedCallback(): void {
    if (this.stage) return;
    this.innerHTML = `
      <div class="stage-card">
        <div class="stage-header">
          <span class="sh-title"><span class="live-dot"></span>场景实时预览</span>
          <span class="sh-meta" data-hud="loop"></span>
          <span class="spacer"></span>
          <span class="sh-meta" data-hud="frame"></span>
        </div>
        <div class="stage-host">
          <div class="stage-hud">
            <span class="hud-chip" data-hud="pos"></span>
            <span class="hud-chip">设计坐标 ${DESIGN_WIDTH}×${DESIGN_HEIGHT}</span>
          </div>
          <div class="stage-hint">🖱 拖动篝火 / 旗帜可改变位置，关键帧动效随锚点跟随 · 单击选中</div>
        </div>
      </div>
    `;

    this.host = this.querySelector('.stage-host') as HTMLDivElement;
    this.initKonva();
    this.buildScene();
    this.bindInteractions();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.host);
    this.resize();

    this.raf = requestAnimationFrame(this.tick);
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.stage?.destroy();
  }

  /* ---------------- Konva 搭建 ---------------- */

  private initKonva(): void {
    const w = this.host.clientWidth || 900;
    const h = this.host.clientHeight || 480;
    this.stage = new Konva.Stage({ container: this.host, width: w, height: h });
    this.layer = new Konva.Layer();
    this.stage.add(this.layer);
    this.world = new Konva.Group();
    this.layer.add(this.world);
  }

  private resize(): void {
    if (!this.stage) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w === 0 || h === 0) return;
    this.stage.size({ width: w, height: h });
    const s = Math.min(w / DESIGN_WIDTH, h / DESIGN_HEIGHT);
    this.world.scale({ x: s, y: s });
    this.world.position({ x: (w - DESIGN_WIDTH * s) / 2, y: (h - DESIGN_HEIGHT * s) / 2 });
    this.layer.batchDraw();
  }

  private buildScene(): void {
    const p = store.state;

    // ---- 夜空背景 ----
    const backdrop = new Konva.Rect({
      x: 0,
      y: 0,
      width: DESIGN_WIDTH,
      height: DESIGN_HEIGHT,
      fillLinearGradientStartPoint: { x: 0, y: 0 },
      fillLinearGradientEndPoint: { x: 0, y: DESIGN_HEIGHT },
      fillLinearGradientColorStops: [
        0, '#070c20',
        0.45, '#101a3c',
        0.72, '#241f47',
        0.9, '#38253f',
        1, '#2a1a2e',
      ],
    });
    this.world.add(backdrop);

    // 星星（确定性伪随机）
    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 46; i++) {
      const dot: StarDot = {
        x: rand() * DESIGN_WIDTH,
        y: rand() * 300,
        r: 0.6 + rand() * 1.5,
        phase: rand() * Math.PI * 2,
      };
      this.stars.push(dot);
      const c = new Konva.Circle({ x: dot.x, y: dot.y, radius: dot.r, fill: '#dfe8ff', opacity: 0.8 });
      this.starNodes.push(c);
      this.world.add(c);
    }

    // 月亮 + 光晕
    const moonGlow = new Konva.Circle({
      x: 818,
      y: 96,
      radius: 62,
      fillRadialGradientStartRadius: 0,
      fillRadialGradientEndRadius: 62,
      fillRadialGradientColorStops: [0, 'rgba(246,236,200,0.28)', 1, 'rgba(246,236,200,0)'],
    });
    const moon = new Konva.Circle({
      x: 818,
      y: 96,
      radius: 30,
      fillRadialGradientStartPoint: { x: -8, y: -8 },
      fillRadialGradientEndPoint: { x: 6, y: 10 },
      fillRadialGradientStartRadius: 2,
      fillRadialGradientEndRadius: 32,
      fillRadialGradientColorStops: [0, '#fff8e1', 1, '#e6d5a0'],
    });
    const crater1 = new Konva.Circle({ x: 810, y: 90, radius: 6, fill: 'rgba(180,160,110,0.35)' });
    const crater2 = new Konva.Circle({ x: 826, y: 104, radius: 4.5, fill: 'rgba(180,160,110,0.3)' });
    this.world.add(moonGlow, moon, crater1, crater2);

    // 远山
    const farMountain = new Konva.Path({
      data:
        'M0,430 L110,318 L210,402 L330,292 L452,414 L580,322 L700,408 L830,306 L960,398 L960,540 L0,540 Z',
      fill: '#16204a',
      opacity: 0.9,
    });
    const nearHill = new Konva.Path({
      data: 'M0,452 Q180,428 360,448 T720,446 T960,440 L960,540 L0,540 Z',
      fill: '#0e1730',
    });
    this.world.add(farMountain, nearHill);

    // 两侧松树剪影
    this.world.add(this.buildPine(118, 452, 1.05));
    this.world.add(this.buildPine(884, 448, 0.9));
    this.world.add(this.buildPine(52, 462, 0.7));

    // 地面
    const ground = new Konva.Path({
      data: 'M0,452 Q240,440 480,450 T960,446 L960,540 L0,540 Z',
      fillLinearGradientStartPoint: { x: 0, y: 440 },
      fillLinearGradientEndPoint: { x: 0, y: 540 },
      fillLinearGradientColorStops: [0, '#2b1d33', 0.5, '#1c1322', 1, '#0e0a14'],
    });
    this.world.add(ground);

    // ---- 篝火组 ----
    this.fireGroup = this.buildFire(p.scene.objects.fire);
    this.world.add(this.fireGroup);

    // ---- 旗帜组 ----
    this.flagGroup = this.buildFlag(p.scene.objects.flag);
    this.world.add(this.flagGroup);

    // ---- 选中框 ----
    this.selBox = new Konva.Rect({
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      cornerRadius: 9,
      stroke: '#5eead4',
      strokeWidth: 1.6,
      dash: [7, 5],
      fill: 'rgba(94,234,212,0.04)',
      listening: false,
      visible: false,
    });
    this.selLabel = new Konva.Text({
      x: 0,
      y: 0,
      fontSize: 13,
      fontStyle: 'bold',
      fill: '#5eead4',
      fontFamily: 'Segoe UI, Microsoft YaHei, sans-serif',
      listening: false,
      visible: false,
    });
    this.world.add(this.selBox, this.selLabel);

    this.layer.draw();
  }

  private buildPine(x: number, y: number, s: number): Konva.Group {
    const g = new Konva.Group({ x, y, scale: { x: s, y: s } });
    const trunk = new Konva.Rect({ x: -4, y: -18, width: 8, height: 20, fill: '#1a1220' });
    const layers = [
      { y: -14, w: 46, h: 52 },
      { y: -44, w: 36, h: 46 },
      { y: -70, w: 26, h: 40 },
    ];
    layers.forEach((l) => {
      const tri = new Konva.Path({
        data: `M0,${l.y - l.h} L${l.w / 2},${l.y} L${-l.w / 2},${l.y} Z`,
        fill: '#0b1426',
        stroke: 'rgba(60,90,140,0.25)',
        strokeWidth: 1,
      });
      g.add(tri);
    });
    g.add(trunk);
    return g;
  }

  private flamePath(w: number, h: number): string {
    return [
      `M 0 0`,
      `C ${-w} ${-h * 0.22}, ${-w * 0.95} ${-h * 0.66}, ${-w * 0.18} ${-h * 0.9}`,
      `C ${-w * 0.06} ${-h * 1.02}, ${w * 0.14} ${-h * 1.06}, ${w * 0.06} ${-h * 0.9},`,
      `C ${w * 0.98} ${-h * 0.66}, ${w} ${-h * 0.26}, 0 0 Z`,
    ].join(' ');
  }

  private buildFire(o: ProjectState['scene']['objects']['fire']): Konva.Group {
    const g = new Konva.Group({
      x: o.x,
      y: o.y,
      scale: { x: o.scale, y: o.scale },
      draggable: true,
      name: 'object-fire',
    });

    // 整框命中区：火焰/光晕节点多为 listening:false，用它保证整块都可拖/可点
    const hitArea = new Konva.Rect({
      x: -92,
      y: -132,
      width: 184,
      height: 168,
      fill: 'rgba(0,0,0,0)',
    });
    g.add(hitArea);

    const shadow = new Konva.Ellipse({ x: 0, y: 16, radiusX: 82, radiusY: 15, fill: 'rgba(0,0,0,0.5)' });
    g.add(shadow);

    this.groundGlow = new Konva.Ellipse({
      x: 0,
      y: 12,
      radiusX: o.glowRadius * 1.15,
      radiusY: o.glowRadius * 0.42,
      fillRadialGradientStartRadius: 0,
      fillRadialGradientEndRadius: o.glowRadius * 1.15,
      fillRadialGradientColorStops: [0, 'rgba(255,150,50,0.4)', 0.6, 'rgba(255,110,25,0.14)', 1, 'rgba(255,100,20,0)'],
      opacity: 0.8,
      listening: false,
    });
    g.add(this.groundGlow);

    // 石圈
    let seed = 7;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const stone = new Konva.Ellipse({
        x: Math.cos(a) * 48,
        y: 12 + Math.sin(a) * 11,
        radiusX: 9 + rand() * 5,
        radiusY: 6 + rand() * 3,
        fill: '#625c6b',
        stroke: '#3b3744',
        strokeWidth: 1.5,
      });
      g.add(stone);
    }

    // 木柴（offset 为半宽/半高，使旋转中心落在组原点附近）
    const log1 = new Konva.Rect({
      x: 0,
      y: 9,
      width: 72,
      height: 14,
      cornerRadius: 7,
      fillLinearGradientStartPoint: { x: 0, y: 0 },
      fillLinearGradientEndPoint: { x: 0, y: 14 },
      fillLinearGradientColorStops: [0, '#7a4a28', 1, '#4a2c17'],
      rotation: 16,
      offsetX: 36,
      offsetY: 7,
    });
    const log2 = new Konva.Rect({
      x: 0,
      y: 12,
      width: 68,
      height: 13,
      cornerRadius: 6,
      fillLinearGradientStartPoint: { x: 0, y: 0 },
      fillLinearGradientEndPoint: { x: 0, y: 13 },
      fillLinearGradientColorStops: [0, '#8a5530', 1, '#52301a'],
      rotation: -20,
      offsetX: 34,
      offsetY: 6.5,
    });
    g.add(log1, log2);

    // 主光晕
    this.fireGlow = new Konva.Circle({
      x: 0,
      y: -34,
      radius: o.glowRadius,
      fillRadialGradientStartRadius: 0,
      fillRadialGradientEndRadius: o.glowRadius,
      fillRadialGradientColorStops: [
        0, 'rgba(255,196,96,0.55)',
        0.35, 'rgba(255,140,40,0.28)',
        1, 'rgba(255,110,20,0)',
      ],
      listening: false,
    });
    g.add(this.fireGlow);

    // 火焰层（外 -> 内）
    const flameConfigs = [
      { w: 36, h: 98, stops: [0, '#ff8a2a', 1, '#e2470d'], phase: 0.0, amp: 1.0, opacity: 0.92 },
      { w: 25, h: 74, stops: [0, '#ffb03a', 1, '#ff6a00'], phase: 1.7, amp: 0.9, opacity: 0.95 },
      { w: 15, h: 52, stops: [0, '#ffe08a', 1, '#ffb02e'], phase: 3.1, amp: 0.8, opacity: 0.95 },
      { w: 8, h: 32, stops: [0, '#fff7d6', 1, '#ffd166'], phase: 4.6, amp: 0.7, opacity: 1 },
    ];
    flameConfigs.forEach((cfg) => {
      const path = new Konva.Path({
        data: this.flamePath(cfg.w, cfg.h),
        x: 0,
        y: -4,
        fillLinearGradientStartPoint: { x: 0, y: 0 },
        fillLinearGradientEndPoint: { x: 0, y: -cfg.h },
        fillLinearGradientColorStops: cfg.stops as [number, string, number, string],
        opacity: cfg.opacity,
        listening: false,
      });
      g.add(path);
      this.flames.push({ path, w: cfg.w, h: cfg.h, phase: cfg.phase, amp: cfg.amp });
    });

    // 火星
    for (let i = 0; i < 10; i++) {
      const c = new Konva.Circle({
        x: 0,
        y: 0,
        radius: 1.6 + rand() * 1.6,
        fill: i % 2 ? '#ffd166' : '#ff9a3d',
        listening: false,
      });
      g.add(c);
      this.sparks.push({ circle: c, seed: rand(), speed: 1 + Math.floor(rand() * 2), r: c.radius() });
    }

    return g;
  }

  private buildFlag(o: ProjectState['scene']['objects']['flag']): Konva.Group {
    const g = new Konva.Group({
      x: o.x,
      y: o.y,
      scale: { x: o.scale, y: o.scale },
      draggable: true,
      name: 'object-flag',
    });

    // 整框命中区（旗杆 + 旗面），保证任意位置都可拖
    const hitArea = new Konva.Rect({
      x: -16,
      y: -o.poleHeight - 18,
      width: o.width + 32,
      height: o.poleHeight + 40,
      fill: 'rgba(0,0,0,0)',
    });
    g.add(hitArea);

    const shadow = new Konva.Ellipse({ x: 0, y: 8, radiusX: 58, radiusY: 11, fill: 'rgba(0,0,0,0.45)' });
    g.add(shadow);

    // 旗杆
    const pole = new Konva.Rect({
      x: -3.5,
      y: -o.poleHeight,
      width: 7,
      height: o.poleHeight + 4,
      cornerRadius: 3,
      fillLinearGradientStartPoint: { x: -3.5, y: 0 },
      fillLinearGradientEndPoint: { x: 3.5, y: 0 },
      fillLinearGradientColorStops: [0, '#5d6478', 0.45, '#d3d9e8', 1, '#7d8499'],
    });
    g.add(pole);
    const base = new Konva.Ellipse({ x: 0, y: 2, radiusX: 14, radiusY: 6, fill: '#4a5168', stroke: '#2e3447' });
    const ball = new Konva.Circle({
      x: 0,
      y: -o.poleHeight - 3,
      radius: 8,
      fillRadialGradientStartPoint: { x: -2, y: -3 },
      fillRadialGradientEndPoint: { x: 2, y: 3 },
      fillRadialGradientStartRadius: 1,
      fillRadialGradientEndRadius: 9,
      fillRadialGradientColorStops: [0, '#fff0b3', 1, '#c9962e'],
    });
    g.add(base, ball);

    // 旗面（每帧重建数据；路径数据使用组内绝对坐标，节点不再加偏移以免双重位移）
    this.cloth = new Konva.Path({
      x: 0,
      y: 0,
      fillLinearGradientStartPoint: { x: 5, y: -o.poleHeight + 16 },
      fillLinearGradientEndPoint: { x: 5 + o.width, y: -o.poleHeight + 16 + o.height },
      fillLinearGradientColorStops: [0, '#ff6b6b', 0.45, '#d92b3a', 1, '#8f0f1d'],
      shadowColor: 'rgba(0,0,0,0.4)',
      shadowBlur: 14,
      shadowOffsetY: 7,
      shadowOpacity: 0.5,
      listening: false,
    });
    g.add(this.cloth);

    // 褶皱线
    for (let i = 0; i < 3; i++) {
      const fold = new Konva.Path({ stroke: 'rgba(70,0,12,0.3)', strokeWidth: 2.4, lineCap: 'round', listening: false });
      this.folds.push(fold);
      g.add(fold);
    }

    // 旗面徽记（星）
    this.emblem = new Konva.Star({
      numPoints: 5,
      outerRadius: 17,
      innerRadius: 7.6,
      fill: '#ffd166',
      stroke: '#a8740f',
      strokeWidth: 1.4,
      listening: false,
    });
    g.add(this.emblem);

    return g;
  }

  /* ---------------- 交互 ---------------- */

  private bindInteractions(): void {
    this.fireGroup.on('click', (e) => {
      e.cancelBubble = true;
      store.setSelection({ kind: 'object', objectId: 'fire' });
    });
    this.flagGroup.on('click', (e) => {
      e.cancelBubble = true;
      store.setSelection({ kind: 'object', objectId: 'flag' });
    });

    const bindDrag = (group: Konva.Group, id: 'fire' | 'flag') => {
      group.on('dragstart', () => {
        store.setSelection({ kind: 'object', objectId: id });
        store.checkpoint(`移动${id === 'fire' ? '篝火' : '旗帜'}位置`);
      });
      group.on('dragmove', () => {
        const x = group.x();
        const y = group.y();
        store.liveMutate((d) => {
          const o = d.scene.objects[id];
          o.x = clamp(x, 30, DESIGN_WIDTH - 30);
          o.y = clamp(y, 180, DESIGN_HEIGHT - 10);
        });
      });
      group.on('dragend', () => store.afterInteraction());
    };
    bindDrag(this.fireGroup, 'fire');
    bindDrag(this.flagGroup, 'flag');

    this.stage.on('click', (e) => {
      if (e.target === this.stage) {
        store.setSelection(null);
      }
    });
  }

  /* ---------------- 每帧渲染 ---------------- */

  private tick = (): void => {
    this.raf = requestAnimationFrame(this.tick);
    this.renderFrame();
  };

  private waveAt(u: number, f: number, ampPx: number, phaseRad: number, N: number, cycles: number): number {
    const carrier = Math.sin((2 * Math.PI * cycles * f) / N + phaseRad + u * this.flagObject().spatialCycles * Math.PI * 2);
    const envelope = 0.15 + 0.85 * u; // 靠旗杆侧微动，旗梢幅度最大
    return ampPx * carrier * envelope;
  }

  private flagObject() {
    return store.state.scene.objects.flag;
  }

  private renderFrame(): void {
    const p = store.state;
    const N = store.totalFrames;
    const f = store.playhead;

    // HUD
    const loopEl = this.querySelector('[data-hud="loop"]') as HTMLElement | null;
    const frameEl = this.querySelector('[data-hud="frame"]') as HTMLElement | null;
    const posEl = this.querySelector('[data-hud="pos"]') as HTMLElement | null;
    const dot = this.querySelector('.live-dot') as HTMLElement | null;
    if (loopEl) loopEl.textContent = `循环 ${p.loop.durationSec.toFixed(1)}s · ${p.loop.fps}fps · ${N}帧`;
    const fi = Math.floor(f);
    if (frameEl && fi !== this.lastFrameLabel) {
      this.lastFrameLabel = fi;
      frameEl.textContent = `帧 ${String(fi).padStart(2, '0')}/${N - 1} · ${(f / p.loop.fps).toFixed(2)}s`;
    }
    if (dot) dot.classList.toggle('paused', !store.playing);
    if (posEl) {
      const sel = store.selection;
      if (sel?.kind === 'object') {
        const o = p.scene.objects[sel.objectId];
        posEl.textContent = `${o.name} x:${Math.round(o.x)} y:${Math.round(o.y)}`;
      } else if (sel?.kind === 'keyframe') {
        posEl.textContent = `关键帧编辑中 · ${p.tracks[sel.trackId].label}`;
      } else {
        posEl.textContent = '未选中对象';
      }
    }

    this.renderFire(p, f, N);
    this.renderFlag(p, f, N);
    this.renderSelection(p);

    this.layer.batchDraw();
  }

  private renderFire(p: ProjectState, f: number, N: number): void {
    const fire = p.scene.objects.fire;
    // 拖拽/外部改位置时把 Konva 组同步到数据
    this.fireGroup.position({ x: fire.x, y: fire.y });
    this.fireGroup.scale({ x: fire.scale, y: fire.scale });

    const b = sampleTrack(p.tracks['fire.brightness'], f, N); // 0..1
    const mf = 1 + 0.07 * Math.sin((2 * Math.PI * 13 * f) / N) + 0.045 * Math.sin((2 * Math.PI * 23 * f) / N + 1.3);

    this.fireGlow.opacity(clamp(0.3 + 0.62 * b * mf, 0, 1));
    this.fireGlow.radius(fire.glowRadius * (0.82 + 0.42 * b) * (1 + 0.05 * Math.sin((2 * Math.PI * 7 * f) / N)));
    this.groundGlow.opacity(clamp(0.22 + 0.55 * b, 0, 1));
    this.groundGlow.radiusX(fire.glowRadius * 1.15 * (0.85 + 0.35 * b));

    this.flames.forEach((fl) => {
      const flick = 1 + 0.1 * Math.sin((2 * Math.PI * (9 + fl.amp * 5) * f) / N + fl.phase);
      const sy = (0.5 + 0.62 * b) * fire.flameScale * flick;
      const sx = (0.82 + 0.22 * b) * fire.flameScale * (1 + 0.05 * Math.sin((2 * Math.PI * 17 * f) / N + fl.phase));
      fl.path.scale({ x: sx, y: sy });
      fl.path.x(Math.sin((2 * Math.PI * 7 * f) / N + fl.phase) * 3.2 * b);
      fl.path.opacity(fl.amp > 0.95 ? 0.95 : clamp(0.78 + 0.22 * b, 0.3, 1));
    });

    // 火星：周期运动，循环整数倍，接缝连续
    this.sparks.forEach((s) => {
      const cycles = s.speed; // 整数
      const prog = (((f / N) * cycles + s.seed) % 1 + 1) % 1;
      const y = -18 - prog * 96;
      const x = Math.sin(prog * 6.28 + s.seed * 12) * 15;
      s.circle.position({ x, y });
      s.circle.opacity(clamp((1 - prog) * 0.95, 0, 1));
      s.circle.radius(s.r * (1 - prog * 0.45));
    });

    // 星星微闪
    this.starNodes.forEach((c, i) => {
      const d = this.stars[i];
      c.opacity(0.45 + 0.4 * (0.5 + 0.5 * Math.sin((2 * Math.PI * 2 * f) / N + d.phase)));
    });
  }

  private renderFlag(p: ProjectState, f: number, N: number): void {
    const flag = p.scene.objects.flag;
    this.flagGroup.position({ x: flag.x, y: flag.y });
    this.flagGroup.scale({ x: flag.scale, y: flag.scale });

    const amp = sampleTrack(p.tracks['flag.amplitude'], f, N);
    const phaseDeg = sampleTrack(p.tracks['flag.phase'], f, N);
    const phaseRad = (phaseDeg * Math.PI) / 180;
    const cycles = p.rhythm.cyclesPerLoop;
    const ampPx = 6 + amp * 40;

    const x0 = 5;
    const topY = -flag.poleHeight + 16;
    const w = flag.width;
    const h = flag.height;

    // 渐变坐标跟随当前旗杆/旗面参数
    this.cloth.fillLinearGradientStartPoint({ x: x0, y: topY });
    this.cloth.fillLinearGradientEndPoint({ x: x0 + w, y: topY + h });

    const wave = (u: number) => this.waveAt(u, f, ampPx, phaseRad, N, cycles);

    // 旗面闭合路径
    let data = `M ${x0} ${topY + wave(0).toFixed(2)}`;
    for (let i = 1; i <= SEG; i++) {
      const u = i / SEG;
      data += ` L ${(x0 + u * w).toFixed(2)} ${(topY + wave(u)).toFixed(2)}`;
    }
    data += ` L ${(x0 + w).toFixed(2)} ${(topY + h + wave(1) * 0.85).toFixed(2)}`;
    for (let i = SEG - 1; i >= 0; i--) {
      const u = i / SEG;
      data += ` L ${(x0 + u * w).toFixed(2)} ${(topY + h + wave(u) * 0.85).toFixed(2)}`;
    }
    data += ' Z';
    this.cloth.data(data);

    // 褶皱线
    const foldUs = [0.27, 0.54, 0.8];
    this.folds.forEach((fold, i) => {
      const u = foldUs[i];
      const xt = x0 + u * w;
      const yt = topY + wave(u);
      const yb = topY + h + wave(u) * 0.85;
      const xm = xt + Math.sin(f + i) * 2;
      fold.data(`M ${xt.toFixed(2)} ${yt.toFixed(2)} Q ${xm.toFixed(2)} ${((yt + yb) / 2).toFixed(2)} ${xt.toFixed(2)} ${yb.toFixed(2)}`);
    });

    // 徽记跟随波面
    const ue = 0.32;
    this.emblem.position({
      x: x0 + ue * w,
      y: topY + h * 0.52 + wave(ue) * 0.7,
    });
    this.emblem.rotation(Math.sin((2 * Math.PI * cycles * f) / N + phaseRad) * 6 * amp);
  }

  private renderSelection(p: ProjectState): void {
    const sel = store.selection;
    let objectId: 'fire' | 'flag' | null = null;
    let color = '#5eead4';
    let label = '';
    if (sel?.kind === 'object') {
      objectId = sel.objectId;
      label = p.scene.objects[objectId].name;
    } else if (sel?.kind === 'keyframe') {
      const track = p.tracks[sel.trackId];
      objectId = track.target;
      color = track.color;
      label = `${track.label} · 关键帧`;
    }
    if (!objectId) {
      this.selBox.visible(false);
      this.selLabel.visible(false);
      return;
    }
    let box: { x: number; y: number; w: number; h: number };
    if (objectId === 'fire') {
      const o = p.scene.objects.fire;
      box = { x: o.x - 86 * o.scale, y: o.y - 128 * o.scale, w: 172 * o.scale, h: 158 * o.scale };
    } else {
      const o = p.scene.objects.flag;
      box = {
        x: o.x - 14 * o.scale,
        y: o.y - (o.poleHeight + 18) * o.scale,
        w: (o.width + 26) * o.scale,
        h: (o.poleHeight + 34) * o.scale,
      };
    }
    this.selBox.setAttrs({
      visible: true,
      x: box.x,
      y: box.y,
      width: box.w,
      height: box.h,
      stroke: color,
    });
    this.selLabel.setAttrs({
      visible: true,
      x: box.x + 2,
      y: box.y - 22,
      text: `◆ ${label}（可拖动）`,
      fill: color,
    });
  }
}

export function registerStageView(): void {
  if (!customElements.get('stage-view')) {
    customElements.define('stage-view', StageView);
  }
}
