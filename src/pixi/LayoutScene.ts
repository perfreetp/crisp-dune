// PixiJS + pixi-viewport 场景控制器：
// 一个面板 = 一个 Application + 一个 Viewport；所有图层（基准网格 / 设备轮廓 /
// 每台机械臂独立可达域层 / 干涉区 / 机械臂本体）都挂在同一个 world 容器下，
// 因此拖拽平移、滚轮缩放时各层由同一相机变换驱动，包络与轮廓严格对位不错位。
import { Application, Container, Graphics } from 'pixi.js'
import { Viewport, type ClickedEvent } from 'pixi-viewport'
import type {
  CameraTransform,
  InterferenceRecord,
  LayoutScheme,
  RobotSpec,
} from '../types'
import {
  clipSegmentToPolygon,
  equipmentPolygon,
  polygonCentroid,
  reachEnvelope,
  rad,
  type Pt,
} from '../lib/geometry'
import { analyzeScheme } from '../lib/analysis'
import type { SchemeRuntime } from '../state'

const INTERF_FILL = 0xff4d4f
const INTERF_STROKE = 0xff8a8a
const INTERF_HATCH = 0xff6b6b
const EQUIP_LINE = 0xb3c4e6
const EQUIP_FILL = 0x8ea6d8
const STRUCT_LINE = 0xe7a1a1
const STRUCT_FILL = 0xff7a7a
const GRID_MINOR = 0x22345a
const GRID_MAJOR = 0x33507f
const DATUM_COLOR = 0x38bdf8

interface ZoneView {
  root: Container
  fill: Graphics
  hatch: Graphics
  mark: Graphics
}

interface RobotView {
  group: Container
  envG: Graphics
  bodyG: Graphics
  ringG: Graphics
  tag: HTMLDivElement
}

export interface LayoutSceneOptions {
  panelId: string
  scheme: LayoutScheme
  runtime: SchemeRuntime
  onPickRobot: (robotId: string | null) => void
  onHeightChange: (robotId: string, height: number) => void
  onCamera?: (t: CameraTransform) => void
  onHud?: (text: string) => void
}

export class LayoutScene {
  readonly panelId: string
  private host: HTMLElement
  private labelLayer: HTMLElement
  private hudEl: HTMLElement | null
  private opts: LayoutSceneOptions
  private runtime: SchemeRuntime

  private app: Application | null = null
  private vp: Viewport | null = null
  private world: Container | null = null

  private scheme: LayoutScheme

  // 图层容器
  private gridLayer = new Container()
  private datumLayer = new Container()
  private equipmentLayer = new Container()
  private interfLayer = new Container()
  private envelopeLayer = new Container()
  private robotLayer = new Container()

  private gridG = new Graphics()
  private datumG = new Graphics()
  private equipFillG = new Graphics()
  private equipLineG = new Graphics()

  private robotViews = new Map<string, RobotView>()
  private zoneViews = new Map<string, ZoneView>()
  private equipTags = new Map<string, HTMLDivElement>()
  private datumTag: HTMLDivElement | null = null

  private records: InterferenceRecord[] = []
  private envRadii = new Map<string, { outer: number; inner: number; reachable: boolean }>()

  private ro: ResizeObserver | null = null
  private raf = 0
  private disposed = false
  private strokeScale = 0
  private camSig = ''
  private applyingCamera = false
  private hoverRobotId: string | null = null
  private lastHudAt = 0
  private pointerWorld: Pt | null = null
  private readonly onLabelClickBound: (e: Event) => void
  private readonly onPointerMoveBound: (e: PointerEvent) => void
  private readonly onPointerLeaveBound: () => void

  constructor(host: HTMLElement, labelLayer: HTMLElement, hudEl: HTMLElement | null, opts: LayoutSceneOptions) {
    this.host = host
    this.labelLayer = labelLayer
    this.hudEl = hudEl
    this.opts = opts
    this.panelId = opts.panelId
    this.scheme = opts.scheme
    this.runtime = opts.runtime
    this.onLabelClickBound = (e) => this.handleLabelClick(e)
    this.onPointerMoveBound = (e) => this.handlePointerMove(e)
    this.onPointerLeaveBound = () => {
      this.pointerWorld = null
      this.hoverRobotId = null
      if (this.app?.canvas) this.app.canvas.style.cursor = 'grab'
    }
  }

  async init(): Promise<void> {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)

    const app = new Application()
    await app.init({
      width: w,
      height: h,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      antialias: true,
      backgroundAlpha: 0,
      preference: 'webgl',
      powerPreference: 'high-performance',
    })
    this.app = app
    app.canvas.className = 'pixi-canvas'
    app.canvas.style.position = 'absolute'
    app.canvas.style.inset = '0'
    app.canvas.style.display = 'block'
    app.canvas.style.cursor = 'grab'
    this.host.appendChild(app.canvas)

    const vp = new Viewport({
      screenWidth: w,
      screenHeight: h,
      worldWidth: 16000,
      worldHeight: 10000,
      events: app.renderer.events,
      threshold: 6,
    })
    this.vp = vp
    vp.drag()
    vp.wheel({ percent: 0.12 })
    vp.pinch()
    vp.decelerate()
    vp.clampZoom({ minScale: 0.012, maxScale: 3.2 })
    app.stage.addChild(vp)

    const world = new Container()
    this.world = world
    vp.addChild(world)
    // 堆叠顺序：基准网格 → 安装基准 → 设备填充 → 可达域层 → 设备轮廓 → 干涉区 → 机械臂本体
    this.equipmentLayer.addChild(this.equipFillG)
    this.gridLayer.addChild(this.gridG)
    this.datumLayer.addChild(this.datumG)
    world.addChild(
      this.gridLayer,
      this.datumLayer,
      this.equipmentLayer,
      this.envelopeLayer,
      this.equipLineG,
      this.interfLayer,
      this.robotLayer,
    )
    this.equipLineG.label = 'equipment-outline'

    vp.on('clicked', (e: ClickedEvent) => this.handleClicked(e))
    app.canvas.addEventListener('pointermove', this.onPointerMoveBound)
    app.canvas.addEventListener('pointerleave', this.onPointerLeaveBound)
    this.labelLayer.addEventListener('click', this.onLabelClickBound)

    this.ro = new ResizeObserver(() => this.handleResize())
    this.ro.observe(this.host)

    this.buildRobotViews()
    this.recomputeRecords()
    this.drawAll()
    this.fitView()

    const loop = (t: number) => {
      if (this.disposed) return
      this.frame(t)
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  // ---------- 方案切换：层结构整体重建 ----------
  loadScheme(scheme: LayoutScheme) {
    if (scheme.id === this.scheme.id && this.robotViews.size > 0) {
      this.applyState(this.runtime)
      return
    }
    this.scheme = scheme
    // 清空 Pixi 图层内容并重建每机视图
    this.robotLayer.removeChildren().forEach((c) => c.destroy({ children: true }))
    this.envelopeLayer.removeChildren().forEach((c) => c.destroy({ children: true }))
    this.interfLayer.removeChildren().forEach((c) => c.destroy({ children: true }))
    this.gridG.clear()
    this.datumG.clear()
    this.equipFillG.clear()
    this.equipLineG.clear()
    this.robotViews.clear()
    this.zoneViews.clear()
    this.envRadii.clear()
    // 清空 HTML 标签
    this.labelLayer.innerHTML = ''
    this.equipTags.clear()
    this.datumTag = null

    this.buildRobotViews()
    this.recomputeRecords()
    this.drawAll()
    this.fitView()
  }

  /** 当前场景对应的方案 id（切换方案时面板据此判断是否重建） */
  get schemeId(): string {
    return this.scheme.id
  }

  applyState(runtime: SchemeRuntime) {
    this.runtime = runtime
    this.recomputeRecords()
    this.applyVisibility()
    this.drawAll()
    this.updateTagContents()
    this.applyFocusDimming()
  }

  // ---------- 相机 ----------
  getCamera(): CameraTransform {
    return { x: this.vp?.x ?? 0, y: this.vp?.y ?? 0, scale: this.vp?.scale.x ?? 1 }
  }

  setCamera(t: CameraTransform) {
    if (!this.vp) return
    this.applyingCamera = true
    this.vp.scale.set(t.scale)
    this.vp.position.set(t.x, t.y)
    this.camSig = `${t.x.toFixed(1)},${t.y.toFixed(1)},${t.scale.toFixed(5)}`
    this.strokeScale = 0
    this.applyingCamera = false
  }

  fitView() {
    const vp = this.vp
    if (!vp) return
    const b = this.contentBounds()
    const w = this.host.clientWidth || 800
    const h = this.host.clientHeight || 600
    const s = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY)) * 0.95
    const cx = (b.minX + b.maxX) / 2
    const cy = (b.minY + b.maxY) / 2
    vp.scale.set(s)
    vp.x = w / 2 - cx * s
    vp.y = h / 2 - cy * s
    this.strokeScale = 0
    this.drawAll()
    this.camSig = `${vp.x.toFixed(1)},${vp.y.toFixed(1)},${vp.scale.x.toFixed(5)}`
  }

  /** 按当前方案实际内容（设备轮廓 + 各机当前可达包络 + 标签留白）计算世界包围盒 */
  private contentBounds() {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    const ext = (x: number, y: number) => {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
    for (const eq of this.scheme.equipment) {
      for (const [x, y] of equipmentPolygon(eq)) ext(x, y)
    }
    for (const r of this.scheme.robots) {
      const h = this.runtime.heights[r.id] ?? r.baseHeight
      const env = reachEnvelope(r, h)
      const R = env.reachable ? env.outer : r.baseRadius * 2
      ext(r.x - R, r.y - R)
      ext(r.x + R, r.y + R)
      // HTML 型号/高度标签与状态环的留白
      ext(r.x - 820, r.y - 1150)
      ext(r.x + 820, r.y + 1150)
    }
    const padX = 650
    const padY = 850
    return { minX: minX - padX, minY: minY - padY, maxX: maxX + padX, maxY: maxY + padY }
  }

  zoomBy(factor: number) {
    const vp = this.vp
    if (!vp) return
    const next = Math.min(3.2, Math.max(0.012, vp.scale.x * factor))
    vp.setZoom(next, true)
  }

  // ---------- 内部：尺寸 / 帧循环 ----------
  private handleResize() {
    if (!this.app || !this.vp) return
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    this.app.renderer.resize(w, h)
    this.vp.resize(w, h)
    this.strokeScale = 0
  }

  /** 屏幕像素 → 世界毫米 的线宽补偿系数（1px 对应多少 mm） */
  private u(): number {
    return 1 / (this.vp?.scale.x || 1)
  }
  private lw(px: number): number {
    return px * this.u()
  }

  private frame(t: number) {
    if (!this.vp) return
    // 缩放变化时重画矢量线宽，保证整线时轮廓≥1px、拉近时细节不糊
    const s = this.vp.scale.x
    if (this.strokeScale === 0 || Math.abs(s - this.strokeScale) / this.strokeScale > 0.015) {
      this.strokeScale = s
      this.renderVector()
    }
    this.updateLabelPositions()
    this.updateFocusPulse(t)
    this.emitCamera()
    this.updateHud(t)
  }

  private emitCamera() {
    const vp = this.vp
    if (!vp || this.applyingCamera) return
    const sig = `${vp.x.toFixed(1)},${vp.y.toFixed(1)},${vp.scale.x.toFixed(5)}`
    if (sig === this.camSig) return
    this.camSig = sig
    this.opts.onCamera?.({ x: vp.x, y: vp.y, scale: vp.scale.x })
  }

  private updateHud(t: number) {
    if (!this.hudEl || t - this.lastHudAt < 120) return
    this.lastHudAt = t
    const s = this.vp?.scale.x ?? 1
    let coord = ''
    if (this.pointerWorld) {
      coord = ` · 光标 (${Math.round(this.pointerWorld[0] / 50) * 50}, ${Math.round(this.pointerWorld[1] / 50) * 50}) mm`
    }
    const focus = this.runtime.focusRobotId
    const focusName = focus ? this.scheme.robots.find((r) => r.id === focus)?.name ?? focus : ''
    this.hudEl.textContent =
      `缩放 ${(s * 100).toFixed(0)}% · 世界单位 mm${coord}` + (focus ? ` · 聚焦 ${focusName}` : '')
  }

  private handlePointerMove(e: PointerEvent) {
    const vp = this.vp
    const canvas = this.app?.canvas
    if (!vp || !canvas) return
    const rect = canvas.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    this.pointerWorld = [(sx - vp.x) / vp.scale.x, (sy - vp.y) / vp.scale.y]
    const hit = this.pickRobot(this.pointerWorld[0], this.pointerWorld[1])
    this.hoverRobotId = hit?.id ?? null
    canvas.style.cursor = hit ? 'pointer' : 'grab'
  }

  private handleClicked(e: ClickedEvent) {
    const w = e.world
    const hit = this.pickRobot(w.x, w.y)
    this.opts.onPickRobot(hit ? hit.id : null)
  }

  // ---------- 拾取 ----------
  private pickRobot(wx: number, wy: number): RobotSpec | null {
    let best: RobotSpec | null = null
    let bestDist = Infinity
    for (const r of this.scheme.robots) {
      const d = this.robotHitDistance(r, wx, wy)
      if (d < bestDist) {
        bestDist = d
        best = r
      }
    }
    return bestDist <= 360 ? best : null
  }

  /** 点击点到机械臂底座/臂杆的最近距离（mm） */
  private robotHitDistance(r: RobotSpec, wx: number, wy: number): number {
    const a = rad(r.rotation)
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    const px = -dy
    const py = dx
    const base: Pt = [r.x, r.y]
    const elbow: Pt = [r.x + dx * r.armLength * 0.42 + px * r.armLength * 0.05, r.y + dy * r.armLength * 0.42 + py * r.armLength * 0.05]
    const wrist: Pt = [elbow[0] + dx * r.armLength * 0.34 - px * r.armLength * 0.03, elbow[1] + dy * r.armLength * 0.34 - py * r.armLength * 0.03]
    const tip: Pt = [wrist[0] + dx * 280, wrist[1] + dy * 280]
    const dBase = Math.hypot(wx - r.x, wy - r.y) - (r.baseRadius + 140)
    const dArm = Math.min(
      pointSegDist(wx, wy, base, elbow) - 260,
      pointSegDist(wx, wy, elbow, wrist) - 220,
      pointSegDist(wx, wy, wrist, tip) - 160,
    )
    return Math.min(dBase, dArm)
  }

  // ---------- 视图构建 ----------
  private buildRobotViews() {
    for (const r of this.scheme.robots) {
      const group = new Container()
      const envG = new Graphics()
      const bodyG = new Graphics()
      const ringG = new Graphics()
      group.addChild(envG)
      this.envelopeLayer.addChild(group)

      const robotGroup = new Container()
      robotGroup.addChild(bodyG)
      robotGroup.addChild(ringG)
      this.robotLayer.addChild(robotGroup)

      const tag = this.createRobotTag(r)
      this.labelLayer.appendChild(tag)

      this.robotViews.set(r.id, { group, envG, bodyG, ringG, tag })
    }
    for (const eq of this.scheme.equipment) {
      const tag = document.createElement('div')
      tag.className = 'etag'
      tag.dataset.equip = eq.id
      tag.textContent = `${eq.name} · ${eq.model}`
      tag.title = `${eq.name}（${eq.model}）高 ${this.runtime.equipHeights[eq.id] ?? eq.height} mm`
      this.labelLayer.appendChild(tag)
      this.equipTags.set(eq.id, tag)
    }
    const datum = document.createElement('div')
    datum.className = 'datum-tag'
    datum.textContent = `◎ ${this.scheme.datum.label}`
    this.labelLayer.appendChild(datum)
    this.datumTag = datum
  }

  private createRobotTag(r: RobotSpec): HTMLDivElement {
    const tag = document.createElement('div')
    tag.className = 'rtag'
    tag.dataset.robot = r.id
    tag.dataset.Place = r.labelAt ?? 'top'
    tag.style.setProperty('--rc', r.colorCss)
    tag.innerHTML = `
      <div class="rtag-line">
        <span class="rtag-dot"></span>
        <span class="rtag-name">${r.name}</span>
      </div>
      <div class="rtag-model">${r.model}</div>
      <div class="rtag-ctl">
        <button type="button" class="rtag-btn" data-act="dec" aria-label="降低底座高度">−</button>
        <span class="rtag-h"><b class="rtag-h-val">${this.runtime.heights[r.id] ?? r.baseHeight}</b><i>mm</i></span>
        <button type="button" class="rtag-btn" data-act="inc" aria-label="升高底座高度">+</button>
        <span class="rtag-r" data-rval></span>
      </div>`
    return tag
  }

  private handleLabelClick(e: Event) {
    const btn = (e.target as HTMLElement).closest?.('button.rtag-btn') as HTMLButtonElement | null
    if (!btn) return
    e.stopPropagation()
    const tag = btn.closest('.rtag') as HTMLDivElement | null
    const rid = tag?.dataset.robot
    if (!rid) return
    const r = this.scheme.robots.find((x) => x.id === rid)
    if (!r) return
    const cur = this.runtime.heights[rid] ?? r.baseHeight
    const dir = btn.dataset.act === 'inc' ? 1 : -1
    this.opts.onHeightChange(rid, cur + dir * r.heightStep)
  }

  // ---------- 状态应用 ----------
  private recomputeRecords() {
    this.records = analyzeScheme(this.scheme, this.runtime.heights)
  }

  private applyVisibility() {
    const v = this.runtime.visible
    this.gridLayer.visible = v.grid !== false
    this.datumLayer.visible = v.datum !== false
    this.equipmentLayer.visible = v.equipment !== false
    this.equipLineG.visible = v.equipment !== false
    this.interfLayer.visible = v.interference !== false
    for (const r of this.scheme.robots) {
      const rv = this.robotViews.get(r.id)
      if (rv) rv.group.visible = v[`env:${r.id}`] !== false
    }
  }

  private applyFocusDimming() {
    const focus = this.runtime.focusRobotId
    for (const r of this.scheme.robots) {
      const rv = this.robotViews.get(r.id)
      if (!rv) continue
      rv.group.alpha = !focus || focus === r.id ? 1 : 0.1
      // 机械臂本体
      const robotGroup = rv.bodyG.parent as Container | null
      if (robotGroup) robotGroup.alpha = !focus || focus === r.id ? 1 : 0.18
      rv.tag.classList.toggle('is-focused', focus === r.id)
      rv.tag.classList.toggle('is-dim', !!focus && focus !== r.id)
    }
    this.equipmentLayer.alpha = focus ? 0.22 : 1
    this.equipLineG.alpha = focus ? 0.3 : 1
    this.gridLayer.alpha = focus ? 0.5 : 1
    this.datumLayer.alpha = focus ? 0.9 : 1
    this.labelLayer.classList.toggle('has-focus', !!focus)

    // 干涉分区按归属机器人压暗
    for (const rec of this.records) {
      const zv = this.zoneViews.get(rec.key)
      if (!zv) continue
      zv.root.alpha = !focus || focus === rec.robotId ? 1 : 0.12
    }
  }

  private updateTagContents() {
    for (const r of this.scheme.robots) {
      const rv = this.robotViews.get(r.id)
      if (!rv) continue
      const h = this.runtime.heights[r.id] ?? r.baseHeight
      const env = reachEnvelope(r, h)
      this.envRadii.set(r.id, { outer: env.outer, inner: env.inner, reachable: env.reachable })
      const val = rv.tag.querySelector('.rtag-h-val')
      if (val) val.textContent = String(h)
      const rval = rv.tag.querySelector('[data-rval]') as HTMLElement | null
      if (rval) rval.textContent = env.reachable ? `R ${Math.round(env.outer)}` : '不可达'
      rv.tag.title = `${r.model}｜底座高度 ${h}mm｜可达外半径 ${Math.round(env.outer)}mm`
    }
    for (const eq of this.scheme.equipment) {
      const tag = this.equipTags.get(eq.id)
      if (tag) tag.title = `${eq.name}（${eq.model}）高 ${this.runtime.equipHeights[eq.id] ?? eq.height} mm`
    }
  }

  // ---------- 绘制 ----------
  private drawAll() {
    this.drawGrid()
    this.drawDatum()
    this.drawEquipment()
    this.drawEnvelopes()
    this.drawInterference()
    this.drawRobots()
  }

  /** 缩放导致线宽补偿变化时重画矢量层（几何/分析结果复用） */
  private renderVector() {
    this.drawGrid()
    this.drawDatum()
    this.drawEquipment()
    this.drawEnvelopes()
    this.drawInterference()
    this.drawRobots()
  }

  private drawGrid() {
    const g = this.gridG
    g.clear()
    const b = this.contentBounds()
    const minor = 500
    const major = 2000
    const x0 = Math.floor(b.minX / minor) * minor
    const x1 = Math.ceil(b.maxX / minor) * minor
    const y0 = Math.floor(b.minY / minor) * minor
    const y1 = Math.ceil(b.maxY / minor) * minor
    for (let x = x0; x <= x1; x += minor) {
      const isMajor = Math.round(x) % major === 0
      g.moveTo(x, y0).lineTo(x, y1).stroke({
        width: this.lw(isMajor ? 1.3 : 0.8),
        color: isMajor ? GRID_MAJOR : GRID_MINOR,
        alpha: isMajor ? 0.8 : 0.55,
      })
    }
    for (let y = y0; y <= y1; y += minor) {
      const isMajor = Math.round(y) % major === 0
      g.moveTo(x0, y).lineTo(x1, y).stroke({
        width: this.lw(isMajor ? 1.3 : 0.8),
        color: isMajor ? GRID_MAJOR : GRID_MINOR,
        alpha: isMajor ? 0.8 : 0.55,
      })
    }
    // 包围盒边框
    g.rect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY).stroke({
      width: this.lw(1.4),
      color: 0x3a5a8c,
      alpha: 0.7,
    })
  }

  private drawDatum() {
    const g = this.datumG
    g.clear()
    const d = this.scheme.datum
    const L = 900
    g.moveTo(d.x - L, d.y).lineTo(d.x + L, d.y).stroke({ width: this.lw(2), color: DATUM_COLOR, alpha: 0.95 })
    g.moveTo(d.x, d.y - L).lineTo(d.x, d.y + L).stroke({ width: this.lw(2), color: DATUM_COLOR, alpha: 0.95 })
    g.circle(d.x, d.y, 460).stroke({ width: this.lw(1.6), color: DATUM_COLOR, alpha: 0.85 })
    g.circle(d.x, d.y, 70).fill({ color: DATUM_COLOR, alpha: 0.95 })
    // 基准方向箭头（+x 产线流向）
    g.moveTo(d.x + L + 120, d.y).lineTo(d.x + L - 120, d.y - 110).lineTo(d.x + L - 120, d.y + 110).closePath()
      .fill({ color: DATUM_COLOR, alpha: 0.9 })
  }

  private drawEquipment() {
    const fill = this.equipFillG
    const line = this.equipLineG
    fill.clear()
    line.clear()
    for (const eq of this.scheme.equipment) {
      const poly = equipmentPolygon(eq)
      const flat = poly.flat()
      const isStruct = eq.category === 'structure'
      fill.poly(flat).fill({ color: isStruct ? STRUCT_FILL : EQUIP_FILL, alpha: isStruct ? 0.08 : 0.1 })
      if (eq.kind === 'fence') {
        this.strokeDashedPoly(line, poly, 260, 180, this.lw(1.8), STRUCT_LINE, 0.9)
      } else {
        line.poly(flat).stroke({
          width: this.lw(eq.kind === 'cabinet' ? 2.2 : 1.8),
          color: isStruct ? STRUCT_LINE : EQUIP_LINE,
          alpha: 0.9,
          join: 'round',
        })
      }
      // 设备角点小标记（工装/设备轮廓的安装脚）
      if (eq.shape === 'rect' && eq.w > 900 && eq.h > 500) {
        for (const [px, py] of poly) {
          line.circle(px, py, this.lw(3.2)).fill({ color: isStruct ? STRUCT_LINE : EQUIP_LINE, alpha: 0.85 })
        }
      }
    }
  }

  /** 沿多边形边绘制虚线（单次 stroke 提交所有虚线段） */
  private strokeDashedPoly(
    g: Graphics,
    poly: Pt[],
    dashMm: number,
    gapMm: number,
    width: number,
    color: number,
    alpha: number,
  ) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len < 1) continue
      const ux = (b[0] - a[0]) / len
      const uy = (b[1] - a[1]) / len
      let dist = 0
      while (dist < len) {
        const d2 = Math.min(dist + dashMm, len)
        g.moveTo(a[0] + ux * dist, a[1] + uy * dist)
        g.lineTo(a[0] + ux * d2, a[1] + uy * d2)
        dist += dashMm + gapMm
      }
    }
    g.stroke({ width, color, alpha, cap: 'butt' })
  }

  private drawEnvelopes() {
    for (const r of this.scheme.robots) {
      const rv = this.robotViews.get(r.id)
      if (!rv) continue
      const g = rv.envG
      g.clear()
      const h = this.runtime.heights[r.id] ?? r.baseHeight
      const env = reachEnvelope(r, h)
      this.envRadii.set(r.id, { outer: env.outer, inner: env.inner, reachable: env.reachable })
      if (!env.reachable) {
        g.circle(r.x, r.y, r.baseRadius * 1.6).stroke({ width: this.lw(2), color: 0xff4d4f, alpha: 0.9 })
        continue
      }
      // 环带填充（用粗描边实现真正的圆环，中心死区镂空露出网格/设备）
      const mid = (env.outer + env.inner) / 2
      const bandW = Math.max(1, env.outer - env.inner)
      g.circle(r.x, r.y, mid).stroke({ width: bandW, color: r.color, alpha: 0.13 })
      // 外边界辉光 + 主边界
      g.circle(r.x, r.y, env.outer).stroke({ width: this.lw(7), color: r.color, alpha: 0.14 })
      g.circle(r.x, r.y, env.outer).stroke({ width: this.lw(2.2), color: r.color, alpha: 0.95 })
      // 内死区边界
      g.circle(r.x, r.y, env.inner).stroke({ width: this.lw(1.3), color: r.color, alpha: 0.55 })
      // 朝向径向轴
      const a = rad(r.rotation)
      g.moveTo(r.x + Math.cos(a) * env.inner, r.y + Math.sin(a) * env.inner)
        .lineTo(r.x + Math.cos(a) * env.outer * 0.96, r.y + Math.sin(a) * env.outer * 0.96)
        .stroke({ width: this.lw(1), color: r.color, alpha: 0.35 })
    }
  }

  private drawInterference() {
    const filter = this.runtime.interferenceFilter
    const seen = new Set<string>()
    for (const rec of this.records) {
      if (filter === 'structure' && rec.category !== 'structure') continue
      seen.add(rec.key)
      let zv = this.zoneViews.get(rec.key)
      if (!zv) {
        const root = new Container()
        const fill = new Graphics()
        const hatch = new Graphics()
        const mark = new Graphics()
        root.addChild(fill, hatch, mark)
        this.interfLayer.addChild(root)
        zv = { root, fill, hatch, mark }
        this.zoneViews.set(rec.key, zv)
      }
      zv.root.visible = true
      this.drawZone(zv, rec)
      // 聚焦压暗在 applyFocusDimming 中按记录设置 alpha；重画后需重新应用
      const focus = this.runtime.focusRobotId
      zv.root.alpha = !focus || focus === rec.robotId ? 1 : 0.12
    }
    // 隐藏本次过滤掉 / 已不存在的分区
    for (const [key, zv] of this.zoneViews) {
      if (!seen.has(key)) zv.root.visible = false
    }
  }

  private drawZone(zv: ZoneView, rec: InterferenceRecord) {
    const { fill, hatch, mark } = zv
    fill.clear()
    hatch.clear()
    mark.clear()
    const poly = rec.polygon
    const flat = poly.flat()
    fill.poly(flat).fill({ color: INTERF_FILL, alpha: 0.28 })
    fill.poly(flat).stroke({ width: this.lw(1.8), color: INTERF_STROKE, alpha: 0.95, join: 'round' })

    // 45° 斜线底纹，层多色杂时干涉区仍可辨识
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const [x, y] of poly) {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
    const spacing = 320
    for (let c = minY - maxX - spacing; c <= maxY - minX + spacing; c += spacing) {
      // 直线 y - x = c，取包围盒外两点
      const p1: Pt = [minX - 1200, c + (minX - 1200)]
      const p2: Pt = [maxX + 1200, c + (maxX + 1200)]
      const seg = clipSegmentToPolygon(p1, p2, poly)
      if (seg) {
        hatch.moveTo(seg[0][0], seg[0][1]).lineTo(seg[1][0], seg[1][1])
      }
    }
    hatch.stroke({ width: this.lw(1.1), color: INTERF_HATCH, alpha: 0.45, cap: 'round' })

    // 结构碰撞区加警示三角；工艺覆盖区加中心点
    const [cx, cy] = polygonCentroid(poly)
    if (rec.category === 'structure') {
      const m = this.lw(15) * 1.6 // 屏幕约 24px 的三角（世界尺寸随缩放补偿）
      const tri: Pt[] = [
        [cx, cy - m],
        [cx + m * 0.92, cy + m * 0.7],
        [cx - m * 0.92, cy + m * 0.7],
      ]
      mark.poly(tri.flat()).fill({ color: 0xff3b30, alpha: 0.95 })
      mark.poly(tri.flat()).stroke({ width: this.lw(1.6), color: 0xffe0e0, alpha: 1 })
      mark.rect(cx - this.lw(2), cy - m * 0.32, this.lw(4), m * 0.62).fill({ color: 0xffffff, alpha: 0.95 })
      mark.circle(cx, cy + m * 0.42, this.lw(2.2)).fill({ color: 0xffffff, alpha: 0.95 })
    } else {
      mark.circle(cx, cy, this.lw(4.5)).fill({ color: INTERF_STROKE, alpha: 0.9 })
    }
  }

  private drawRobots() {
    for (const r of this.scheme.robots) {
      const rv = this.robotViews.get(r.id)
      if (!rv) continue
      const g = rv.bodyG
      const ring = rv.ringG
      g.clear()
      ring.clear()
      const a = rad(r.rotation)
      const dx = Math.cos(a)
      const dy = Math.sin(a)
      const px = -dy
      const py = dx
      const R = r.baseRadius

      // 底座占地盘
      g.circle(r.x, r.y, R * 1.18).fill({ color: 0x0a1322, alpha: 0.85 })
      g.circle(r.x, r.y, R).fill({ color: 0x1b2740, alpha: 1 })
      g.circle(r.x, r.y, R).stroke({ width: this.lw(2), color: r.color, alpha: 0.95 })
      // 基座/立柱
      g.circle(r.x, r.y, R * 0.72).fill({ color: 0x2b3a5e, alpha: 1 })
      g.circle(r.x, r.y, R * 0.72).stroke({ width: this.lw(1.3), color: 0x8aa0c8, alpha: 0.8 })
      g.circle(r.x, r.y, R * 0.4).fill({ color: 0x42557f, alpha: 1 })

      // 臂杆（带轻微弯折的两连杆，物理比例填充 + 深色描边）
      const elbow: Pt = [
        r.x + dx * r.armLength * 0.42 + px * r.armLength * 0.05,
        r.y + dy * r.armLength * 0.42 + py * r.armLength * 0.05,
      ]
      const wrist: Pt = [
        elbow[0] + dx * r.armLength * 0.34 - px * r.armLength * 0.03,
        elbow[1] + dy * r.armLength * 0.34 - py * r.armLength * 0.03,
      ]
      const tip: Pt = [wrist[0] + dx * 300, wrist[1] + dy * 300]
      const link = (p1: Pt, p2: Pt, wWorld: number) => {
        g.moveTo(p1[0], p1[1]).lineTo(p2[0], p2[1]).stroke({ width: wWorld + this.lw(5), color: 0x0c1626, alpha: 0.95, cap: 'round' })
        g.moveTo(p1[0], p1[1]).lineTo(p2[0], p2[1]).stroke({ width: wWorld, color: 0xc9d7f5, alpha: 0.96, cap: 'round' })
      }
      link([r.x, r.y], elbow, 210)
      link(elbow, wrist, 165)
      link(wrist, tip, 90)
      // 关节
      g.circle(elbow[0], elbow[1], 150).fill({ color: 0x2b3a5e }).stroke({ width: this.lw(2), color: r.color, alpha: 0.95 })
      g.circle(wrist[0], wrist[1], 115).fill({ color: 0x2b3a5e }).stroke({ width: this.lw(1.8), color: r.color, alpha: 0.9 })
      g.circle(tip[0], tip[1], 70).fill({ color: r.color, alpha: 0.95 })
      // 朝向三角
      const triBase: Pt = [r.x + dx * (R + 60), r.y + dy * (R + 60)]
      const t1: Pt = [triBase[0] + dx * 260, triBase[1] + dy * 260]
      const t2: Pt = [triBase[0] - dx * 60 + px * 130, triBase[1] - dy * 60 + py * 130]
      const t3: Pt = [triBase[0] - dx * 60 - px * 130, triBase[1] - dy * 60 - py * 130]
      g.poly([t1[0], t1[1], t2[0], t2[1], t3[0], t3[1]]).fill({ color: r.color, alpha: 0.95 })

      // 选中/悬停环
      const active = this.runtime.focusRobotId === r.id || this.hoverRobotId === r.id
      if (active) {
        ring.circle(r.x, r.y, R + 300).stroke({ width: this.lw(3), color: r.color, alpha: 0.95 })
        ring.circle(r.x, r.y, R + 300).stroke({ width: this.lw(8), color: r.color, alpha: 0.18 })
      }
    }
  }

  private updateFocusPulse(t: number) {
    const focus = this.runtime.focusRobotId
    if (!focus) return
    const rv = this.robotViews.get(focus)
    if (!rv) return
    const pulse = 0.55 + 0.4 * Math.sin(t / 280)
    const ring = rv.ringG
    // 重画脉冲环（轻量）
    ring.clear()
    const r = this.scheme.robots.find((x) => x.id === focus)
    if (!r) return
    ring.circle(r.x, r.y, r.baseRadius + 300).stroke({ width: this.lw(3.2), color: r.color, alpha: pulse })
    ring.circle(r.x, r.y, r.baseRadius + 300).stroke({ width: this.lw(9), color: r.color, alpha: 0.16 * pulse })
  }

  // ---------- HTML 标签定位 ----------
  private project(wx: number, wy: number): Pt {
    const vp = this.vp!
    return [wx * vp.scale.x + vp.x, wy * vp.scale.y + vp.y]
  }

  private updateLabelPositions() {
    const vp = this.vp
    if (!vp) return
    const s = vp.scale.x
    this.host.classList.toggle('zoom-far', s < 0.075)
    this.host.classList.toggle('zoom-near', s >= 0.16)

    for (const r of this.scheme.robots) {
      const rv = this.robotViews.get(r.id)
      if (!rv) continue
      const [sx, sy] = this.project(r.x, r.y)
      const placeBottom = r.labelAt === 'bottom'
      const ty = placeBottom ? sy + 16 : sy - 14
      const anchor = placeBottom ? 'translate(-50%, 0)' : 'translate(-50%, -100%)'
      rv.tag.style.transform = `translate(${sx.toFixed(1)}px, ${ty.toFixed(1)}px) ${anchor}`
    }
    for (const eq of this.scheme.equipment) {
      const tag = this.equipTags.get(eq.id)
      if (!tag) continue
      const poly = equipmentPolygon(eq)
      const cx = poly.reduce((s2, p) => s2 + p[0], 0) / poly.length
      const cy = poly.reduce((s2, p) => s2 + p[1], 0) / poly.length
      const [sx, sy] = this.project(cx, cy)
      tag.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`
    }
    if (this.datumTag) {
      const d = this.scheme.datum
      const [sx, sy] = this.project(d.x, d.y)
      this.datumTag.style.transform = `translate(${sx.toFixed(1)}px, ${(sy + 26).toFixed(1)}px) translate(-50%, 0)`
    }
  }

  // ---------- 销毁 ----------
  destroy() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.ro?.disconnect()
    this.labelLayer.removeEventListener('click', this.onLabelClickBound)
    this.app?.canvas.removeEventListener('pointermove', this.onPointerMoveBound)
    this.app?.canvas.removeEventListener('pointerleave', this.onPointerLeaveBound)
    this.labelLayer.innerHTML = ''
    try {
      this.app?.destroy({ removeView: true }, { children: true })
    } catch {
      /* 销毁兜底 */
    }
    this.app = null
    this.vp = null
    this.world = null
    this.robotViews.clear()
    this.zoneViews.clear()
    this.equipTags.clear()
  }
}

function pointSegDist(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(px - a[0], py - a[1])
  let t = ((px - a[0]) * dx + (py - a[1]) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  const cx = a[0] + t * dx
  const cy = a[1] + t * dy
  return Math.hypot(px - cx, py - cy)
}
