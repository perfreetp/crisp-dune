// 全局应用状态：视图模式、两套方案各自的图层显隐 / 高度覆盖 / 聚焦 / 干涉过滤
import { createStore } from 'solid-js/store'
import type { SchemeId, ViewMode } from './types'
import { SCHEMES } from './data/layouts'
import { analyzeScheme } from './lib/analysis'
import type { LayoutScene } from './pixi/LayoutScene'

export interface SchemeRuntime {
  /** robotId -> 底座高度覆盖 mm（缺省取方案数据默认值） */
  heights: Record<string, number>
  /** equipmentId -> 设备高度覆盖 mm */
  equipHeights: Record<string, number>
  /** 图层显隐，key 见 layerKeyEnv / 固定 key */
  visible: Record<string, boolean>
  /** 干涉层过滤 */
  interferenceFilter: 'all' | 'structure'
  /** 当前聚焦的机械臂 id */
  focusRobotId: string | null
}

export interface AppState {
  mode: ViewMode
  /** 单方案模式下当前展示的方案 */
  activeScheme: SchemeId
  /** 并排模式下两面板的方案（固定 A/B，保留字段便于扩展） */
  compareLeft: SchemeId
  compareRight: SchemeId
  /** 并排时两视角联动 */
  syncCamera: boolean
  schemes: Record<SchemeId, SchemeRuntime>
  /** 最近一次用户操作提示（状态栏） */
  hint: string
}

function defaultVisible(schemeId: SchemeId): Record<string, boolean> {
  const s = SCHEMES[schemeId]
  const v: Record<string, boolean> = {
    grid: true,
    datum: true,
    equipment: true,
    interference: true,
  }
  for (const r of s.robots) v[`env:${r.id}`] = true
  return v
}

function defaultHeights(schemeId: SchemeId): Record<string, number> {
  const h: Record<string, number> = {}
  for (const r of SCHEMES[schemeId].robots) h[r.id] = r.baseHeight
  return h
}

function defaultEquipHeights(schemeId: SchemeId): Record<string, number> {
  const h: Record<string, number> = {}
  for (const e of SCHEMES[schemeId].equipment) h[e.id] = e.height
  return h
}

export const [appState, setAppState] = createStore<AppState>({
  mode: 'compare',
  activeScheme: 'A',
  compareLeft: 'A',
  compareRight: 'B',
  syncCamera: true,
  hint: '滚轮缩放 · 拖拽平移 · 点击机械臂聚焦其可达域',
  schemes: {
    A: {
      heights: defaultHeights('A'),
      equipHeights: defaultEquipHeights('A'),
      visible: defaultVisible('A'),
      interferenceFilter: 'all',
      focusRobotId: null,
    },
    B: {
      heights: defaultHeights('B'),
      equipHeights: defaultEquipHeights('B'),
      visible: defaultVisible('B'),
      interferenceFilter: 'all',
      focusRobotId: null,
    },
  },
})

// ---- 场景控制器注册表（面板挂载时注册，卸载时移除） ----
const sceneRegistry = new Map<string, LayoutScene>()

export function registerScene(panelId: string, scene: LayoutScene | null) {
  if (scene) sceneRegistry.set(panelId, scene)
  else sceneRegistry.delete(panelId)
}

export function getScene(panelId: string): LayoutScene | undefined {
  return sceneRegistry.get(panelId)
}

export function allScenes(): LayoutScene[] {
  return [...sceneRegistry.values()]
}

/** 并排模式下另一块面板的 id */
export function siblingPanel(panelId: string): string | null {
  if (appState.mode !== 'compare') return null
  if (panelId === 'left') return 'right'
  if (panelId === 'right') return 'left'
  return null
}

// ---- 动作 ----
export function setMode(mode: ViewMode) {
  setAppState('mode', mode)
  setAppState('hint', mode === 'compare' ? '并排比选：左方案 A / 右方案 B，视角可联动' : '单方案检视：切换 A/B 时层结构整体替换')
  // 模式切换后等面板挂载/尺寸变化再适应整线
  requestAnimationFrame(() => {
    if (mode === 'compare') {
      getScene('left')?.fitView()
      getScene('right')?.fitView()
    } else {
      getScene('main')?.fitView()
    }
  })
}

export function setActiveScheme(id: SchemeId) {
  setAppState('activeScheme', id)
  setAppState('hint', `已切换到方案 ${id}：图层结构整体重建，安装基准保持一致`)
}

export function toggleLayer(schemeId: SchemeId, key: string) {
  const cur = appState.schemes[schemeId].visible[key] ?? true
  setAppState('schemes', schemeId, 'visible', key, !cur)
}

export function setLayerVisible(schemeId: SchemeId, key: string, value: boolean) {
  setAppState('schemes', schemeId, 'visible', key, value)
}

export function setHeight(schemeId: SchemeId, robotId: string, height: number) {
  const robot = SCHEMES[schemeId].robots.find((r) => r.id === robotId)
  if (!robot) return
  const step = robot.heightStep
  const clamped = Math.min(robot.heightMax, Math.max(robot.heightMin, Math.round(height / step) * step))
  setAppState('schemes', schemeId, 'heights', robotId, clamped)
}

export function nudgeHeight(schemeId: SchemeId, robotId: string, delta: number) {
  const cur = appState.schemes[schemeId].heights[robotId]
  setHeight(schemeId, robotId, cur + delta)
}

export function setEquipHeight(schemeId: SchemeId, equipId: string, height: number) {
  setAppState('schemes', schemeId, 'equipHeights', equipId, Math.max(0, Math.round(height)))
}

export function resetHeights(schemeId: SchemeId) {
  setAppState('schemes', schemeId, 'heights', defaultHeights(schemeId))
  setAppState('schemes', schemeId, 'equipHeights', defaultEquipHeights(schemeId))
  setAppState('hint', `方案 ${schemeId} 所有型号底座高度已恢复默认，包络已重画`)
}

export function focusRobot(schemeId: SchemeId, robotId: string | null) {
  const cur = appState.schemes[schemeId].focusRobotId
  const next = robotId === null || cur === robotId ? null : robotId
  setAppState('schemes', schemeId, 'focusRobotId', next)
  if (next) {
    const r = SCHEMES[schemeId].robots.find((x) => x.id === next)
    setAppState('hint', `聚焦 ${r?.name ?? next}：仅高亮其可达域，其余层压暗但仍按基准对位；点击空白或再次点击退出`)
  } else {
    setAppState('hint', '已退出聚焦：全部图层恢复正常亮度')
  }
}

export function setInterferenceFilter(schemeId: SchemeId, filter: 'all' | 'structure') {
  setAppState('schemes', schemeId, 'interferenceFilter', filter)
}

export function toggleSyncCamera() {
  setAppState('syncCamera', !appState.syncCamera)
  setAppState('hint', appState.syncCamera ? '已关闭视角联动：两面板可独立平移缩放' : '已开启视角联动：一侧平移缩放，另一侧同步')
  if (appState.syncCamera) {
    // 开启时以左侧为准对齐
    const left = getScene('left')
    const right = getScene('right')
    if (left && right) right.setCamera(left.getCamera())
  }
}

export function fitPanel(panelId: string) {
  getScene(panelId)?.fitView()
}

export function fitAll() {
  for (const s of allScenes()) s.fitView()
  setAppState('hint', '已复位到整线适应视图：包络与轮廓按矢量渲染保持清晰')
}

/** 当前某方案的干涉记录（供侧栏清单与 window API 使用） */
export function currentInterferences(schemeId: SchemeId) {
  return analyzeScheme(SCHEMES[schemeId], appState.schemes[schemeId].heights)
}

// ---- 对外调试 / 自动化验收口 ----
declare global {
  interface Window {
    __lineLayout?: LineLayoutApi
  }
}

export interface LineLayoutApi {
  version: number
  getState: () => unknown
  getSchemes: () => typeof SCHEMES
  getInterferences: (schemeId?: SchemeId) => unknown
  setMode: (m: ViewMode) => void
  setActiveScheme: (id: SchemeId) => void
  toggleLayer: (schemeId: SchemeId, key: string) => void
  setHeight: (schemeId: SchemeId, robotId: string, h: number) => void
  focus: (schemeId: SchemeId, robotId: string | null) => void
  setInterferenceFilter: (schemeId: SchemeId, f: 'all' | 'structure') => void
  fit: (panelId?: string) => void
  getCameras: () => Record<string, unknown>
}

if (typeof window !== 'undefined') {
  window.__lineLayout = {
    version: 1,
    getState: () => JSON.parse(JSON.stringify(appState)),
    getSchemes: () => SCHEMES,
    getInterferences: (schemeId) => {
      if (schemeId) return currentInterferences(schemeId).map((r) => ({ ...r, polygon: undefined }))
      return {
        A: currentInterferences('A').map((r) => ({ key: r.key, category: r.category, areaMm2: r.areaMm2 })),
        B: currentInterferences('B').map((r) => ({ key: r.key, category: r.category, areaMm2: r.areaMm2 })),
      }
    },
    setMode,
    setActiveScheme,
    toggleLayer,
    setHeight,
    focus: focusRobot,
    setInterferenceFilter,
    fit: (panelId?: string) => (panelId ? fitPanel(panelId) : fitAll()),
    getCameras: () => {
      const out: Record<string, unknown> = {}
      for (const [id, sc] of sceneRegistry) out[id] = sc.getCamera()
      return out
    },
  }
}
