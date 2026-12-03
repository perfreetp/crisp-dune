// Studio：应用控制器 / 单一状态源。组件与 window.__PS__ 自动化 API 都走这里。
import type {
  ProjectState, Toast, LayerEntry, Decoration, MergeGroup, ParticleLayer,
  CheckReport, PerfResult, PixelStudioAPI,
} from './types';
import {
  MAX_DECORATIONS, MAX_PARTICLE_LAYERS, BUG_FRAME,
} from './types';
import { createCuratedScene, createStressScene, auditDecorationColors, uid } from './sceneFactory';
import { ParticleSystem, presetConfig } from './particles';
import type { CanvasRenderStack } from './renderer';
import { FAMILY_META, colorFamily } from './palette';
import { SPRITE_MAP, makeColorTileSprite } from './sprites';
import { poseForFrame } from './frames';
import { runAcceptanceChecks } from './selfcheck';
import { buildExportFiles } from './exporter';

type Listener = () => void;
type StatsListener = (fps: number, batches: number, particles: number) => void;
type EventListener2 = (payload?: unknown) => void;

export class Studio {
  state: ProjectState;
  readonly particleSys = new ParticleSystem();
  renderer: CanvasRenderStack | null = null;
  toasts: Toast[] = [];
  readonly checked = new Set<string>();
  fps = 0;
  batches = 0;
  particleCount = 0;
  private toastSeq = 0;
  private listeners = new Set<Listener>();
  private statsListeners = new Set<StatsListener>();
  private eventListeners = new Map<string, Set<EventListener2>>();
  private playTimer: number | null = null;

  constructor() {
    this.state = createCuratedScene(false);
    this.particleSys.syncAll(this.particleLayers());
  }

  // ---------- 订阅 ----------
  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit() {
    for (const fn of [...this.listeners]) fn();
  }
  onStats(fn: StatsListener): () => void {
    this.statsListeners.add(fn);
    return () => this.statsListeners.delete(fn);
  }
  on(evt: string, cb: EventListener2): () => void {
    if (!this.eventListeners.has(evt)) this.eventListeners.set(evt, new Set());
    this.eventListeners.get(evt)!.add(cb);
    return () => this.eventListeners.get(evt)?.delete(cb);
  }
  private fire(evt: string, payload?: unknown) {
    this.eventListeners.get(evt)?.forEach((cb) => cb(payload));
  }
  handleStats(fps: number, batches: number, particles: number) {
    this.fps = fps; this.batches = batches; this.particleCount = particles;
    this.statsListeners.forEach((fn) => fn(fps, batches, particles));
  }

  // ---------- Toast ----------
  pushToast(text: string, kind: Toast['kind'] = 'info') {
    const id = ++this.toastSeq;
    this.toasts.push({ id, text, kind });
    this.emit();
    window.setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
      this.emit();
    }, 3600);
  }

  attachRenderer(r: CanvasRenderStack) {
    this.renderer = r;
    r.renderAll(this.state);
    r.start();
  }

  particleLayers(): ParticleLayer[] {
    return this.state.order
      .map((id) => this.state.layers[id])
      .filter((l): l is ParticleLayer => l?.kind === 'particle');
  }

  decorationCount(): number {
    return Object.keys(this.state.decorations).length;
  }

  // ---------- 场景装载 ----------
  private replaceState(next: ProjectState, syncParticles = true) {
    this.state = next;
    this.checked.clear();
    if (syncParticles) this.particleSys.syncAll(this.particleLayers());
    this.renderer?.renderAll(this.state);
    this.emit();
  }

  loadCuratedScene() {
    this.stopPlay();
    this.replaceState(createCuratedScene(false));
    this.pushToast('已载入示例场景：阿偶的小院', 'ok');
    this.fire('scene:loaded', 'curated');
  }

  loadBugScenario() {
    this.stopPlay();
    const s = createCuratedScene(true);
    this.replaceState(s);
    this.setFrame(BUG_FRAME, true);
    this.pushToast('第37格复盘：左臂被身体压住 → 把「阿偶·左臂」拖到「阿偶·身体」上面', 'warn');
    this.fire('scene:loaded', 'bug');
  }

  async loadStressScene(): Promise<PerfResultLike> {
    this.stopPlay();
    const s = createStressScene(120);
    this.replaceState(s);
    // 等两帧让 ECharts 完成 1200+ series 首渲
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => window.setTimeout(r, 600));
    return this.runPerfSample('压测初始（1200 装饰 / 8 粒子层，未合并）');
  }

  /** 性能采样：合并前后各测两段 rAF 窗口取最大值，降低共享机器噪声 */
  async runPerfSample(label: string): Promise<PerfResultLike> {
    const sample = (ms: number) => new Promise<number>((resolve) => {
      const start = performance.now();
      let frames = 0;
      const tick = () => {
        frames++;
        if (performance.now() - start >= ms) return resolve(Math.round((frames * 1000) / (performance.now() - start)));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    const sampleBest = async (ms: number) => Math.max(await sample(ms), await sample(ms));
    await wait(350); // 预热：等首帧/重建 settle
    const fpsBefore = await sampleBest(1200);
    const batchesBefore = this.getBatchCount();
    const mergeRes = this.mergeAllSameFamily(true);
    await wait(600);
    const fpsAfter = await sampleBest(1200);
    const batchesAfter = this.getBatchCount();
    const result: PerfResultLike = {
      decorations: this.decorationCount(),
      particleLayers: this.particleLayers().length,
      particles: this.particleCount,
      batchesBeforeMerge: batchesBefore,
      batchesAfterMerge: batchesAfter,
      fpsBeforeMerge: fpsBefore,
      fpsAfterMerge: fpsAfter,
      note: `${label}；合并 ${mergeRes.groups} 个同色系组，节省 ${mergeRes.batchesSaved} 个绘制批次`,
    };
    this.fire('perf', result);
    return result;
  }

  // ---------- 增删 ----------
  addBlock(blockId: string, x?: number, y?: number): string | null {
    const sp = SPRITE_MAP[blockId];
    if (!sp) return null;
    if (this.decorationCount() >= MAX_DECORATIONS) {
      this.pushToast(`已达同屏装饰上限 ${MAX_DECORATIONS} 个`, 'error');
      return null;
    }
    const w = Math.max(...sp.map.map((r) => r.length));
    const h = sp.map.length;
    const px = x ?? Math.round(220 + (this.decorationCount() % 10) * 14);
    const py = y ?? Math.round(210 + (this.decorationCount() % 6) * 8);
    const deco: Decoration = {
      id: uid('deco'), blockId, name: sp.name, family: sp.family,
      x: Math.max(0, Math.min(480 - w, px)), y: Math.max(0, Math.min(270 - h, py)), scale: 1,
    };
    return this.registerDecoration(deco);
  }

  addColorTile(hex: string, x?: number, y?: number): string | null {
    if (this.decorationCount() >= MAX_DECORATIONS) {
      this.pushToast(`已达同屏装饰上限 ${MAX_DECORATIONS} 个`, 'error');
      return null;
    }
    const tile = makeColorTileSprite(hex);
    const deco: Decoration = {
      id: uid('deco'), blockId: tile.id, name: `色板块 ${hex}`,
      family: familyOfHex(hex), x: x ?? 200, y: y ?? 220, scale: 1, tint: hex,
    };
    return this.registerDecoration(deco);
  }

  private registerDecoration(deco: Decoration): string {
    this.state.decorations[deco.id] = deco;
    const layerId = `lyr_${deco.id}`;
    const idx = Object.keys(this.state.decorations).length;
    const entry: LayerEntry = {
      id: layerId,
      name: `${deco.name} #${String(idx).padStart(2, '0')}`,
      kind: 'deco',
      decorationId: deco.id,
      visible: true, locked: false, opacity: 1,
    };
    this.state.layers[layerId] = entry;
    this.state.order.unshift(layerId); // 新拖入的块在最前
    this.state.selectedLayerId = layerId;
    this.state.selectedDecoId = deco.id;
    this.state.lastAction = `放入「${deco.name}」于 (${deco.x}, ${deco.y})`;
    this.renderer?.renderAll(this.state);
    this.emit();
    this.fire('deco:added', { layerId, decoId: deco.id });
    return layerId;
  }

  addParticleLayer(preset?: ParticleLayer['preset']): string | null {
    const existing = this.particleLayers();
    if (existing.length >= MAX_PARTICLE_LAYERS) {
      this.pushToast(`粒子层最多 ${MAX_PARTICLE_LAYERS} 层`, 'error');
      return null;
    }
    const usedPresets = new Set(existing.map((l) => l.preset));
    const order: ParticleLayer['preset'][] = ['firefly', 'ember', 'snow', 'dust', 'leaf', 'petal', 'rain', 'sparkle'];
    const p = preset ?? order.find((x) => !usedPresets.has(x)) ?? order[existing.length % order.length];
    const cfg = presetConfig(p);
    const id = `fx_${p}_${uid('x')}`;
    const layer: ParticleLayer = {
      id, name: `${cfg.name}粒子层`, kind: 'particle', preset: p,
      density: cfg.density, spread: cfg.spread, speed: cfg.speed, colors: cfg.colors, shape: cfg.shape,
      cx: 240, cy: 170 + (existing.length % 3) * 24, visible: true, locked: false, opacity: 1,
    };
    this.state.layers[id] = layer;
    this.state.order.unshift(id);
    this.particleSys.sync(layer);
    this.state.selectedLayerId = id;
    this.state.lastAction = `新增粒子层「${layer.name}」`;
    this.renderer?.renderAll(this.state);
    this.emit();
    this.pushToast(`已添加粒子层：${layer.name}（可调密度/扩散）`, 'ok');
    return id;
  }

  removeLayer(id: string) {
    const entry = this.state.layers[id];
    if (!entry) return;
    if (entry.kind === 'group') {
      this.splitGroup(id, true);
      return;
    }
    this.state.order = this.state.order.filter((x) => x !== id);
    delete this.state.layers[id];
    this.checked.delete(id);
    if (entry.kind === 'deco') {
      const d = (entry as Extract<LayerEntry, { kind: 'deco' }>).decorationId;
      delete this.state.decorations[d];
    }
    if (entry.kind === 'particle') this.particleSys.delete(id);
    if (this.state.selectedLayerId === id) this.state.selectedLayerId = null;
    this.renderer?.renderAll(this.state);
    this.emit();
    this.pushToast(`已删除图层「${entry.name}」`, 'info');
  }

  // ---------- 绘制顺序 ----------
  /** 把 id 移动到 beforeId 之前（面板上方）；beforeId=null 移到最底（最后渲染） */
  reorderLayer(id: string, beforeId: string | null) {
    if (id === beforeId) return;
    const order = this.state.order;
    const i = order.indexOf(id);
    if (i < 0) return;
    order.splice(i, 1);
    if (beforeId == null) order.push(id);
    else {
      const j = order.indexOf(beforeId);
      if (j < 0) order.push(id);
      else order.splice(j, 0, id);
    }
    this.state.lastAction = `调整绘制顺序：${this.state.layers[id]?.name ?? id} → ${beforeId ? '移到 ' + (this.state.layers[beforeId]?.name ?? beforeId) + ' 上方' : '最底层'}`;
    this.renderer?.renderAll(this.state);
    this.emit();
    this.fire('order:changed');
  }

  moveLayerDelta(id: string, delta: number) {
    const order = this.state.order;
    const i = order.indexOf(id);
    if (i < 0) return;
    const j = Math.max(0, Math.min(order.length - 1, i + delta));
    if (i === j) return;
    [order[i], order[j]] = [order[j], order[i]];
    this.renderer?.renderAll(this.state);
    this.emit();
  }

  /** 第37格修复：把左臂移到身体之上（面板中更靠上 = 更晚绘制 = 盖住身体） */
  fixArmOrder(): boolean {
    const order = this.state.order;
    const arm = 'char_xiaoou_left_arm';
    const body = 'char_xiaoou_body';
    if (!this.state.layers[arm] || !this.state.layers[body]) return false;
    const ai = order.indexOf(arm);
    const bi = order.indexOf(body);
    if (ai < bi) {
      this.pushToast('左臂已经在身体层之上，顺序正确', 'ok');
      return true;
    }
    order.splice(ai, 1);
    const bi2 = order.indexOf(body);
    order.splice(bi2, 0, arm); // 插到身体前面（面板上方）
    this.state.bugScenario = false;
    this.state.lastAction = '修复完成：左臂层已拖到身体层上面，第37格不再跳变';
    this.renderer?.renderAll(this.state);
    this.emit();
    this.pushToast('✅ 左臂层已置于身体层之上，第37格叠图对比正常', 'ok');
    this.fire('arm:fixed');
    return true;
  }

  isArmOrderFixed(): boolean {
    const o = this.state.order;
    return o.indexOf('char_xiaoou_left_arm') < o.indexOf('char_xiaoou_body');
  }

  // ---------- 选择 / 勾选 ----------
  selectLayer(id: string | null, decoId: string | null = null) {
    this.state.selectedLayerId = id;
    this.state.selectedDecoId = decoId;
    this.emit();
  }
  toggleCheck(id: string) {
    if (this.checked.has(id)) this.checked.delete(id);
    else this.checked.add(id);
    this.emit();
  }
  clearChecks() { this.checked.clear(); this.emit(); }

  // ---------- 同色系合并 ----------
  mergeSelected(): { groupId: string; batchesSaved: number } | null {
    const ids = [...this.checked].filter((id) => {
      const l = this.state.layers[id];
      return l?.kind === 'deco' && this.state.order.includes(id);
    });
    if (ids.length < 2) {
      this.pushToast('请在右侧勾选至少 2 个同色系装饰层再合并', 'warn');
      return null;
    }
    const res = this.mergeByIds(ids);
    if (!res) return null;
    this.pushToast(`合并完成：${res.groups} 个同色系组，减少 ${res.batchesSaved} 个绘制批次；像素颜色逐值保留`, 'ok');
    return { groupId: res.groupIds[0], batchesSaved: res.batchesSaved };
  }

  mergeAllSameFamily(silent = false): { groups: number; batchesSaved: number; groupIds: string[] } {
    const decoIds = this.state.order.filter((id) => this.state.layers[id]?.kind === 'deco');
    const byFamily = new Map<string, string[]>();
    for (const id of decoIds) {
      const entry = this.state.layers[id] as Extract<LayerEntry, { kind: 'deco' }>;
      const deco = this.state.decorations[entry.decorationId];
      const f = deco?.family ?? 'neutral';
      if (!byFamily.has(f)) byFamily.set(f, []);
      byFamily.get(f)!.push(id);
    }
    const allIds = [...byFamily.values()].filter((g) => g.length >= 2).flat();
    if (!allIds.length) {
      if (!silent) this.pushToast('没有可合并的同色系装饰层', 'info');
      return { groups: 0, batchesSaved: 0, groupIds: [] };
    }
    const res = this.mergeByIds(allIds);
    if (!silent) this.pushToast(`一键合并：${res?.groups ?? 0} 个同色系组，减少 ${res?.batchesSaved ?? 0} 批次`, 'ok');
    return { groups: res?.groups ?? 0, batchesSaved: res?.batchesSaved ?? 0, groupIds: res?.groupIds ?? [] };
  }

  private mergeByIds(ids: string[]): { groups: number; batchesSaved: number; groupIds: string[] } | null {
    // 按家族分组（保持 order 中的相对顺序）
    const byFamily = new Map<string, string[]>();
    for (const id of ids) {
      const entry = this.state.layers[id];
      if (entry?.kind !== 'deco') continue;
      const deco = this.state.decorations[(entry as Extract<LayerEntry, { kind: 'deco' }>).decorationId];
      const f = deco?.family ?? 'neutral';
      if (!byFamily.has(f)) byFamily.set(f, []);
      byFamily.get(f)!.push(id);
    }
    const groupIds: string[] = [];
    let mergedMembers = 0;
    for (const [family, memberIds] of byFamily) {
      if (memberIds.length < 2) continue;
      const gid = `grp_${family}_${uid('g')}`;
      // 颜色审计快照（合并前逐像素色值）
      const colorAudit: MergeGroup['colorAudit'] = {};
      for (const mid of memberIds) {
        const entry = this.state.layers[mid] as Extract<LayerEntry, { kind: 'deco' }>;
        colorAudit[entry.decorationId] = auditDecorationColors(this.state.decorations[entry.decorationId]);
      }
      const group: MergeGroup = {
        id: gid,
        name: `${FAMILY_META[family as keyof typeof FAMILY_META]?.label ?? family}合并组 ×${memberIds.length}`,
        kind: 'group',
        family: family as MergeGroup['family'],
        memberLayerIds: memberIds,
        visible: true, locked: false, opacity: 1, colorAudit,
      };
      this.state.layers[gid] = group;
      this.state.groups[gid] = group;
      // 用组替换最靠前成员的位置，其余成员从 order 移除（实体层保留在 layers 中供导出/拆分）
      const order = this.state.order;
      const positions = memberIds.map((m) => order.indexOf(m)).filter((p) => p >= 0);
      const insertAt = Math.min(...positions);
      for (const m of memberIds) {
        const i = order.indexOf(m);
        if (i >= 0) order.splice(i, 1);
      }
      order.splice(Math.min(insertAt, order.length), 0, gid);
      this.checked.clear();
      groupIds.push(gid);
      mergedMembers += memberIds.length;
      this.fire('group:merged', { groupId: gid, family, members: memberIds.length });
    }
    if (!groupIds.length) return null;
    this.state.lastAction = `同色系合并 ${groupIds.length} 组：${mergedMembers} 层 → ${groupIds.length} 批次，颜色审计已记录`;
    this.renderer?.renderAll(this.state);
    this.emit();
    return { groups: groupIds.length, batchesSaved: mergedMembers - groupIds.length, groupIds };
  }

  splitGroup(groupId: string, asDelete = false) {
    const g = this.state.groups[groupId];
    if (!g) return;
    const order = this.state.order;
    const gi = order.indexOf(groupId);
    order.splice(gi, 1);
    delete this.state.layers[groupId];
    delete this.state.groups[groupId];
    if (!asDelete) {
      // 成员按合并时顺序插回组位置
      g.memberLayerIds.forEach((mid, i) => {
        if (this.state.layers[mid]) order.splice(gi + i, 0, mid);
      });
      this.pushToast(`已拆分「${g.name}」，${g.memberLayerIds.length} 个装饰层恢复独立`, 'info');
    } else {
      g.memberLayerIds.forEach((mid) => { if (this.state.layers[mid]) order.push(mid); });
      this.pushToast('合并组已删除，成员图层已恢复', 'info');
    }
    if (this.state.selectedLayerId === groupId) this.state.selectedLayerId = null;
    this.renderer?.renderAll(this.state);
    this.emit();
  }

  /** 校验合并组颜色与合并前审计逐值一致（颜色不串） */
  verifyGroupColors(groupId: string): { ok: boolean; diffs: string[] } {
    const g = this.state.groups[groupId];
    if (!g) return { ok: false, diffs: ['组不存在'] };
    const diffs: string[] = [];
    for (const [decoId, snapshot] of Object.entries(g.colorAudit)) {
      const deco = this.state.decorations[decoId];
      if (!deco) { diffs.push(`装饰 ${decoId} 丢失`); continue; }
      const now = auditDecorationColors(deco);
      const a = JSON.stringify(snapshot);
      const b = JSON.stringify(now);
      if (a !== b) diffs.push(`装饰 ${deco.name} 像素色值发生变化`);
    }
    return { ok: diffs.length === 0, diffs };
  }

  // ---------- 粒子参数 ----------
  setParticleDensity(id: string, density: number) {
    const l = this.state.layers[id];
    if (!l || l.kind !== 'particle') return;
    l.density = Math.max(0, Math.min(260, Math.round(density)));
    this.particleSys.sync(l);
    // 静默更新：滑杆拖动时面板不重渲染，渲染循环每帧读取运行时
  }
  setParticleSpread(id: string, spread: number) {
    const l = this.state.layers[id];
    if (!l || l.kind !== 'particle') return;
    l.spread = Math.max(0, Math.min(240, Math.round(spread)));
  }
  setParticleSpeed(id: string, speed: number) {
    const l = this.state.layers[id];
    if (!l || l.kind !== 'particle') return;
    l.speed = Math.max(0.1, Math.min(3, Math.round(speed * 10) / 10));
  }
  setLayerOpacity(id: string, opacity: number) {
    const l = this.state.layers[id];
    if (!l) return;
    l.opacity = Math.max(0.1, Math.min(1, opacity));
    this.renderer?.renderAll(this.state);
    this.emit();
  }
  toggleVisible(id: string) {
    const l = this.state.layers[id];
    if (!l) return;
    l.visible = !l.visible;
    this.renderer?.renderAll(this.state);
    this.emit();
  }
  toggleLock(id: string) {
    const l = this.state.layers[id];
    if (!l) return;
    l.locked = !l.locked;
    this.emit();
  }

  // ---------- 帧 / 镜头辅助 ----------
  setFrame(f: number, silent = false) {
    this.state.currentFrame = Math.max(1, Math.min(40, Math.round(f)));
    this.renderer?.refreshFrame(this.state);
    if (!silent) this.emit();
    else this.fire('frame:changed', this.state.currentFrame);
  }
  togglePlay() {
    this.state.playing = !this.state.playing;
    if (this.state.playing) {
      this.playTimer = window.setInterval(() => {
        this.setFrame(this.state.currentFrame >= 40 ? 1 : this.state.currentFrame + 1);
      }, 1000 / 12); // 12 fps 格动画
    } else this.stopPlay();
    this.emit();
  }
  stopPlay() {
    this.state.playing = false;
    if (this.playTimer !== null) { window.clearInterval(this.playTimer); this.playTimer = null; }
  }
  setOverlay(on: boolean) { this.state.overlayPrev = on; this.renderer?.refreshFrame(this.state); this.emit(); }
  setGuide(on: boolean) { this.state.showGuide = on; this.emit(); }
  setActiveColor(hex: string) { this.state.activeColor = hex; this.emit(); }

  // ---------- 画布拖拽移动（实时，不走全量 emit） ----------
  moveDecorationTo(decoId: string, x: number, y: number) {
    const d = this.state.decorations[decoId];
    if (!d) return;
    const sp = d.blockId.startsWith('tile_') && d.tint ? makeColorTileSprite(d.tint) : SPRITE_MAP[d.blockId];
    if (!sp) return;
    const w = Math.max(...sp.map.map((r) => r.length));
    const h = sp.map.length;
    d.x = Math.max(0, Math.min(480 - w, Math.round(x)));
    d.y = Math.max(0, Math.min(270 - h, Math.round(y)));
    this.renderer?.refreshDeco(this.state, decoId);
  }

  getSelectionBounds(): { x: number; y: number; w: number; h: number; label: string } | null {
    const id = this.state.selectedLayerId;
    if (!id) return null;
    const entry = this.state.layers[id];
    if (!entry) return null;
    const frame = this.state.currentFrame;
    if (entry.kind === 'deco') {
      const d = this.state.decorations[entry.decorationId];
      if (!d) return null;
      const sp = d.blockId.startsWith('tile_') && d.tint ? makeColorTileSprite(d.tint) : SPRITE_MAP[d.blockId];
      if (!sp) return null;
      return { x: d.x, y: d.y, w: Math.max(...sp.map.map((r) => r.length)), h: sp.map.length, label: entry.name };
    }
    if (entry.kind === 'group') {
      const g = this.state.groups[id];
      if (!g) return null;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const mid of g.memberLayerIds) {
        const ml = this.state.layers[mid] as Extract<LayerEntry, { kind: 'deco' }> | undefined;
        const d = ml && this.state.decorations[ml.decorationId];
        if (!d) continue;
        const sp = SPRITE_MAP[d.blockId];
        if (!sp) continue;
        x0 = Math.min(x0, d.x); y0 = Math.min(y0, d.y);
        x1 = Math.max(x1, d.x + Math.max(...sp.map.map((r) => r.length)));
        y1 = Math.max(y1, d.y + sp.map.length);
      }
      if (x0 > 1e8) return null;
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, label: g.name };
    }
    if (entry.kind === 'character') {
      const c = entry;
      const sp = SPRITE_MAP[c.spriteId];
      if (!sp) return null;
      const pose = poseForFrame(frame)[c.id as keyof ReturnType<typeof poseForFrame>] ?? { dx: 0, dy: 0 };
      const w = Math.max(...sp.map.map((r) => r.length));
      const h = sp.map.length;
      return { x: c.offsetX + pose.dx, y: c.offsetY + pose.dy, w, h, label: c.name };
    }
    if (entry.kind === 'particle') {
      return { x: entry.cx - entry.spread, y: entry.cy - entry.spread * 0.7, w: entry.spread * 2, h: entry.spread * 1.4, label: entry.name };
    }
    return null;
  }

  getBatchCount(): number {
    if (this.renderer) return this.renderer.batchCount;
    return this.state.order.filter((id) => this.state.layers[id]?.visible).length;
  }
  getFps(): number { return this.renderer?.fps ?? this.fps; }

  // ---------- 自查 / 导出 / API ----------
  async runSelfCheck(): Promise<CheckReport> {
    return runAcceptanceChecks(this);
  }
  async buildExportFiles(): Promise<Record<string, string>> {
    return buildExportFiles(this);
  }

  toAPI(): PixelStudioAPI {
    const self = this;
    return {
      version: '1.0.0',
      getState: () => structuredClone(self.state),
      addBlock: (b, x, y) => self.addBlock(b, x, y),
      addColorTile: (h, x, y) => self.addColorTile(h, x, y),
      addParticleLayer: (p) => self.addParticleLayer(p),
      removeLayer: (id) => self.removeLayer(id),
      reorderLayer: (id, before) => self.reorderLayer(id, before),
      moveLayer: (id, d) => self.moveLayerDelta(id, d),
      mergeSelected: () => self.mergeSelected(),
      mergeAllSameFamily: () => self.mergeAllSameFamily(),
      splitGroup: (id) => self.splitGroup(id),
      setParticleDensity: (id, n) => self.setParticleDensity(id, n),
      setParticleSpread: (id, n) => self.setParticleSpread(id, n),
      setFrame: (f) => self.setFrame(f),
      setOverlay: (on) => self.setOverlay(on),
      setGuide: (on) => self.setGuide(on),
      loadCuratedScene: () => self.loadCuratedScene(),
      loadBugScenario: () => self.loadBugScenario(),
      fixArmOrder: () => self.fixArmOrder(),
      loadStressScene: () => self.loadStressScene(),
      runSelfCheck: () => self.runSelfCheck(),
      buildExportFiles: () => self.buildExportFiles(),
      getBatchCount: () => self.getBatchCount(),
      getFps: () => self.getFps(),
      on: (evt, cb) => self.on(evt, cb),
    };
  }
}

export interface PerfResultLike {
  decorations: number; particleLayers: number; particles: number;
  batchesBeforeMerge: number; batchesAfterMerge: number;
  fpsBeforeMerge: number; fpsAfterMerge: number;
  note: string;
}

function familyOfHex(hex: string): Decoration['family'] {
  return colorFamily(hex);
}

export const studio = new Studio();
