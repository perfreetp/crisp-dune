import { onCleanup, onMount, createSignal, createMemo, createEffect } from 'solid-js'
import { LayoutScene } from '../pixi/LayoutScene'
import { SCHEMES } from '../data/layouts'
import type { PanelId, SchemeId } from '../types'
import { appState, focusRobot, registerScene, getScene, siblingPanel, setHeight } from '../state'

interface ScenePanelProps {
  panelId: PanelId
  /** 当前应展示的方案 id（单方案模式下随页签变化） */
  schemeId: () => SchemeId
}

export default function ScenePanel(props: ScenePanelProps) {
  let stageRef: HTMLDivElement | null = null
  let labelRef: HTMLDivElement | null = null
  let hudRef: HTMLDivElement | null = null
  let scene: LayoutScene | null = null
  const [ready, setReady] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)

  const scheme = createMemo(() => SCHEMES[props.schemeId()])
  const focusId = () => appState.schemes[props.schemeId()].focusRobotId
  const focusName = () => scheme().robots.find((r) => r.id === focusId())?.name ?? ''
  const focusColor = () => scheme().robots.find((r) => r.id === focusId())?.colorCss ?? '#fff'

  // store / 方案页签变化 → 整体替换层结构或刷新状态
  createEffect(() => {
    const currentSid = props.schemeId()
    const rt = appState.schemes[currentSid]
    if (!ready() || !scene) return
    if (scene.schemeId !== currentSid) scene.loadScheme(SCHEMES[currentSid])
    scene.applyState(rt)
  })

  onMount(async () => {
    if (!stageRef || !labelRef || !hudRef) return
    const sid = props.schemeId()
    const s = new LayoutScene(stageRef, labelRef, hudRef, {
      panelId: props.panelId,
      scheme: SCHEMES[sid],
      runtime: appState.schemes[sid],
      onPickRobot: (rid) => focusRobot(props.schemeId(), rid),
      onHeightChange: (rid, h) => setHeight(props.schemeId(), rid, h),
      onCamera: (t) => {
        if (!appState.syncCamera || appState.mode !== 'compare') return
        const sib = siblingPanel(props.panelId)
        if (sib) getScene(sib)?.setCamera(t)
      },
    })
    scene = s
    registerScene(props.panelId, s)
    try {
      await s.init()
      s.applyState(appState.schemes[props.schemeId()])
      setReady(true)
    } catch (err) {
      console.error('[LayoutScene] init failed', err)
      setError('Pixi/WebGL 初始化失败：请使用支持 WebGL 的现代浏览器并启用硬件加速。')
      registerScene(props.panelId, null)
    }
  })

  onCleanup(() => {
    scene?.destroy()
    registerScene(props.panelId, null)
    scene = null
  })

  const zoomIn = () => scene?.zoomBy(1.3)
  const zoomOut = () => scene?.zoomBy(1 / 1.3)
  const fit = () => scene?.fitView()
  const exitFocus = () => focusRobot(props.schemeId(), null)

  return (
    <section class="scene-panel" data-testid={`scene-panel-${props.panelId}`}>
      <header class="scene-head">
        <span
          class="scheme-badge"
          data-testid={`scheme-badge-${props.panelId}`}
          style={{
            background:
              scheme().id === 'A'
                ? 'linear-gradient(135deg,#0ea5e9,#22d3ee)'
                : 'linear-gradient(135deg,#059669,#34d399)',
          }}
        >
          {scheme().id}
        </span>
        <div class="scene-head-text">
          <strong data-testid={`scene-title-${props.panelId}`}>{scheme().title}</strong>
          <span>{scheme().subtitle}</span>
        </div>
        <div class="scene-head-actions">
          {focusId() && (
            <button
              type="button"
              class="focus-chip"
              data-testid={`focus-exit-${props.panelId}`}
              onClick={exitFocus}
              title="退出聚焦，恢复全部图层亮度"
            >
              <span class="focus-chip-dot" style={{ background: focusColor() }} />
              聚焦 {focusName()}
              <i class="focus-x">✕</i>
            </button>
          )}
          <button type="button" class="tool-btn" data-testid={`fit-${props.panelId}`} onClick={fit} title="适应整线（复位视角）">
            <span class="tool-ico">⤢</span> 适应整线
          </button>
        </div>
      </header>

      <div class="scene-stage" ref={(el) => (stageRef = el)} data-testid={`stage-${props.panelId}`}>
        <div class="label-layer" ref={(el) => (labelRef = el)} data-testid={`labels-${props.panelId}`} />
        <div class="hud" ref={(el) => (hudRef = el)} data-testid={`hud-${props.panelId}`} />
        <div class="zoom-ctl" data-testid={`zoom-ctl-${props.panelId}`}>
          <button type="button" class="zoom-btn" data-testid={`zoom-in-${props.panelId}`} onClick={zoomIn} aria-label="放大">
            ＋
          </button>
          <button type="button" class="zoom-btn" data-testid={`zoom-out-${props.panelId}`} onClick={zoomOut} aria-label="缩小">
            －
          </button>
          <button type="button" class="zoom-btn zoom-fit" data-testid={`zoom-fit-${props.panelId}`} onClick={fit} aria-label="适应整线">
            ⤢
          </button>
        </div>
        <div class="stage-tip">拖拽平移 · 滚轮缩放 · 点击机械臂聚焦</div>
        {error() && (
          <div class="stage-error" data-testid={`scene-error-${props.panelId}`}>
            <b>视图初始化失败</b>
            <span>{error()}</span>
          </div>
        )}
      </div>
    </section>
  )
}
