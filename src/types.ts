// 产线布局分层叠加视图 —— 领域类型
// 世界坐标单位统一为毫米(mm)，x 沿产线方向，y 沿跨线方向（屏幕向下为 +y）。
// 两套方案共用同一安装基准原点与坐标框架，保证叠加/并排时严格对位。

export type SchemeId = 'A' | 'B'
export type PanelId = 'left' | 'right' | 'main'
export type ViewMode = 'compare' | 'single'

/** 机械臂（每台对应一个独立可达域图层） */
export interface RobotSpec {
  id: string
  /** 面板/图层上的短名，如 1# 焊接机器人 */
  name: string
  /** 型号，如 ABB IRB 6700-235/2.65 */
  model: string
  /** 画布紧凑标签用短型号，如 IRB 6700 */
  shortModel: string
  /** 厂家 */
  vendor: string
  /** 安装基准位置（底座中心），mm */
  x: number
  y: number
  /** 朝向角（度）：0 = +X，90 = +Y（屏幕下方） */
  rotation: number
  /** 底座高度（立柱/基座）默认值，mm，可在界面编辑 */
  baseHeight: number
  heightMin: number
  heightMax: number
  heightStep: number
  /** 臂展（肩轴到腕点最大臂长），mm */
  armLength: number
  /** 肩轴相对底座安装面的高度，mm */
  shoulderOffset: number
  /** 工装/工件平面高度（可达域按该高度切片计算），mm */
  workZ: number
  /** 底座占地半径，mm */
  baseRadius: number
  /** 图层主题色（Pixi 数字色值） */
  color: number
  /** CSS 十六进制色，用于 HTML 标签/UI */
  colorCss: string
  /** 画布标签挂在底座锚点的哪一侧（避开臂展方向） */
  labelAt?: 'top' | 'bottom'
}

export type EquipmentKind =
  | 'conveyor' // 输送线
  | 'fixture' // 工装/变位夹具（工艺内、处于可达域内是预期）
  | 'rack' // 料架/工具架/工作台
  | 'fence' // 安全围栏/侧墙（结构件，与包络重叠属于碰撞风险）
  | 'cabinet' // 电气控制柜
  | 'inspect' // 质检工位

/** 周边设备与工装轮廓（统一成“设备轮廓层”） */
export interface EquipmentSpec {
  id: string
  name: string
  model: string
  kind: EquipmentKind
  /** 轮廓中心，mm */
  x: number
  y: number
  /** 矩形轮廓宽/高，mm（shape='rect'） */
  w: number
  h: number
  /** 矩形旋转角（度） */
  rotation: number
  shape: 'rect' | 'circle' | 'polygon'
  /** polygon 时的本地坐标点（相对中心），mm */
  points?: Array<[number, number]>
  /** 设备高度，mm（标签展示，可编辑） */
  height: number
  /** process = 工艺设备（包络覆盖其轮廓属正常工艺覆盖）；structure = 结构/安全件（重叠即干涉风险） */
  category: 'process' | 'structure'
  /** 轮廓主题色（留空则用统一设备色） */
  color?: number
}

export interface DatumSpec {
  x: number
  y: number
  label: string
}

export interface LayoutScheme {
  id: SchemeId
  title: string
  subtitle: string
  /** 方案结论标签（比选用） */
  verdict: string
  recommended?: boolean
  datum: DatumSpec
  /** 世界内容包围盒（含留白），用于初始适应整线 */
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  robots: RobotSpec[]
  equipment: EquipmentSpec[]
}

/** 一条干涉记录：某机械臂可达域 ∩ 某设备轮廓 */
export interface InterferenceRecord {
  key: string
  schemeId: SchemeId
  robotId: string
  equipmentId: string
  robotName: string
  equipmentName: string
  category: 'process' | 'structure'
  /** 交集多边形（世界坐标 mm） */
  polygon: Array<[number, number]>
  /** 重叠面积，mm² */
  areaMm2: number
}

export interface CameraTransform {
  x: number
  y: number
  scale: number
}

/** 传给 Pixi 场景控制器的只读视图状态 */
export interface SceneViewState {
  scheme: LayoutScheme
  /** robotId -> 底座高度覆盖值（mm） */
  heights: Record<string, number>
  /** equipmentId -> 设备高度覆盖值（mm） */
  equipHeights: Record<string, number>
  /** 图层显隐：grid / datum / equipment / interference / env:<robotId> */
  layerVisible: (key: string) => boolean
  /** 聚焦的机械臂 id（null = 无聚焦） */
  focusRobotId: string | null
  /** 干涉层过滤：all = 全部标出；structure = 只标结构碰撞 */
  interferenceFilter: 'all' | 'structure'
}
