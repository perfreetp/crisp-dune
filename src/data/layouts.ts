// 两套产线布局方案数据。
// 约定：世界坐标 mm，原点 = 安装基准 O（输送线左端、产线中心线交点），
// x 沿产线流向，y 跨线方向（屏幕向下为 +y）。两套方案共用同一基准框架。
import type { LayoutScheme, RobotSpec, EquipmentSpec, SchemeId } from '../types'

/** 四台机械臂的机型模板（两套方案复用同一机队，便于同机对比） */
const ROBOT_TEMPLATES: Record<string, Omit<RobotSpec, 'x' | 'y' | 'rotation' | 'baseHeight' | 'labelAt'>> = {
  R1: {
    id: 'R1',
    name: '1# 焊接机器人',
    model: 'ABB IRB 6700-235/2.65',
    shortModel: 'IRB 6700',
    vendor: 'ABB',
    heightMin: 0,
    heightMax: 1500,
    heightStep: 50,
    armLength: 2650,
    shoulderOffset: 700,
    workZ: 900,
    baseRadius: 430,
    color: 0x22d3ee,
    colorCss: '#22d3ee',
  },
  R2: {
    id: 'R2',
    name: '2# 搬运机器人',
    model: 'KUKA KR 210 R2700-2',
    shortModel: 'KR 210',
    vendor: 'KUKA',
    heightMin: 0,
    heightMax: 1500,
    heightStep: 50,
    armLength: 2700,
    shoulderOffset: 760,
    workZ: 1000,
    baseRadius: 460,
    color: 0xa78bfa,
    colorCss: '#a78bfa',
  },
  R3: {
    id: 'R3',
    name: '3# 焊接机器人',
    model: 'FANUC R-2000iC/210F',
    shortModel: 'R-2000iC',
    vendor: 'FANUC',
    heightMin: 0,
    heightMax: 1500,
    heightStep: 50,
    armLength: 2655,
    shoulderOffset: 680,
    workZ: 950,
    baseRadius: 420,
    color: 0x34d399,
    colorCss: '#34d399',
  },
  R4: {
    id: 'R4',
    name: '4# 码垛机器人',
    model: 'YASKAWA GP180',
    shortModel: 'GP180',
    vendor: 'YASKAWA',
    heightMin: 0,
    heightMax: 1500,
    heightStep: 50,
    armLength: 2150,
    shoulderOffset: 620,
    workZ: 850,
    baseRadius: 380,
    color: 0xfbbf24,
    colorCss: '#fbbf24',
  },
}

function placeRobot(
  id: string,
  x: number,
  y: number,
  rotation: number,
  baseHeight: number,
  labelAt: 'top' | 'bottom',
): RobotSpec {
  return { ...ROBOT_TEMPLATES[id], x, y, rotation, baseHeight, labelAt }
}

const eq = (e: EquipmentSpec): EquipmentSpec => e

/** 方案 A：直线贯通 —— 四台机械臂同侧（跨线北侧）一字排开 */
const schemeA: LayoutScheme = {
  id: 'A',
  title: '方案 A · 直线贯通',
  subtitle: '四机同侧一字排开，输送线贯通',
  verdict: '动线短、维护面集中；后侧围栏与控制柜存在结构干涉',
  datum: { x: 0, y: 0, label: '安装基准 O · 产线中心线' },
  bounds: { minX: -1500, minY: -5000, maxX: 13600, maxY: 3400 },
  robots: [
    placeRobot('R1', 1700, -2300, 90, 300, 'top'),
    placeRobot('R2', 4500, -2300, 90, 450, 'top'),
    placeRobot('R3', 7300, -2300, 90, 250, 'top'),
    placeRobot('R4', 10100, -2300, 90, 600, 'top'),
  ],
  equipment: [
    eq({
      id: 'CV1', name: '主线辊筒输送线', model: 'CV-1200 × 11.2m', kind: 'conveyor',
      x: 5600, y: 0, w: 11200, h: 1200, rotation: 0, shape: 'rect', height: 850,
      category: 'process',
    }),
    eq({
      id: 'FX1', name: '1# 焊接变位机', model: 'WP-200 双轴变位', kind: 'fixture',
      x: 1700, y: 650, w: 1600, h: 1200, rotation: 0, shape: 'rect', height: 1150,
      category: 'process',
    }),
    eq({
      id: 'FX2', name: '2# 抓取工装台', model: 'GT-180 夹具工作台', kind: 'fixture',
      x: 4500, y: 700, w: 1800, h: 1300, rotation: 0, shape: 'rect', height: 950,
      category: 'process',
    }),
    eq({
      id: 'FX3', name: '3# 焊接变位机', model: 'WP-200 双轴变位', kind: 'fixture',
      x: 7300, y: 650, w: 1600, h: 1200, rotation: 0, shape: 'rect', height: 1150,
      category: 'process',
    }),
    eq({
      id: 'FX4', name: '4# 码垛工装', model: 'PL-140 码垛台', kind: 'fixture',
      x: 10100, y: 300, w: 1600, h: 1200, rotation: 0, shape: 'rect', height: 900,
      category: 'process',
    }),
    eq({
      id: 'RK1', name: '双层上料料架', model: 'RK-200 / 2.0m', kind: 'rack',
      x: 3000, y: -3900, w: 2200, h: 900, rotation: 0, shape: 'rect', height: 1800,
      category: 'process',
    }),
    eq({
      id: 'TK1', name: '工具快换架', model: 'TK-08 八工位', kind: 'rack',
      x: 6000, y: -3900, w: 1800, h: 800, rotation: 0, shape: 'rect', height: 1500,
      category: 'process',
    }),
    eq({
      id: 'QC1', name: '视觉质检站', model: 'QC-01 双目视觉', kind: 'inspect',
      x: 5900, y: 550, w: 1500, h: 900, rotation: 0, shape: 'rect', height: 1600,
      category: 'process',
    }),
    eq({
      id: 'ST1', name: '成品缓存区', model: 'ST-3000 缓存位', kind: 'rack',
      x: 5900, y: 2300, w: 3200, h: 1300, rotation: 0, shape: 'rect', height: 650,
      category: 'process',
    }),
    eq({
      id: 'CAB1', name: '电气控制柜', model: 'EC-2200 控制柜', kind: 'cabinet',
      x: 11800, y: -2700, w: 1200, h: 900, rotation: 0, shape: 'rect', height: 2200,
      category: 'structure',
    }),
    eq({
      id: 'FNC-B', name: '后侧安全围栏', model: 'SF-H2000 网格围栏', kind: 'fence',
      x: 6000, y: -4550, w: 13600, h: 140, rotation: 0, shape: 'rect', height: 2000,
      category: 'structure',
    }),
    eq({
      id: 'FNC-R', name: '端部安全围栏', model: 'SF-H2000 网格围栏', kind: 'fence',
      x: 12900, y: 0, w: 140, h: 8200, rotation: 0, shape: 'rect', height: 2000,
      category: 'structure',
    }),
  ],
}

/** 方案 B：双列错列 —— 机械臂分布在输送线两侧、工位交错 */
const schemeB: LayoutScheme = {
  id: 'B',
  title: '方案 B · 双列错列',
  subtitle: '四机分列两侧、工位交错布置',
  verdict: '两侧覆盖均衡、单台节拍短；两侧围栏均需按包络外移复核',
  recommended: true,
  datum: { x: 0, y: 0, label: '安装基准 O · 产线中心线' },
  bounds: { minX: -1500, minY: -5000, maxX: 13600, maxY: 5000 },
  robots: [
    placeRobot('R1', 2100, 2500, -90, 300, 'bottom'),
    placeRobot('R2', 5000, -2500, 90, 500, 'top'),
    placeRobot('R3', 7900, 2500, -90, 200, 'bottom'),
    placeRobot('R4', 10700, -2500, 90, 700, 'top'),
  ],
  equipment: [
    eq({
      id: 'CV1', name: '主线辊筒输送线', model: 'CV-1200 × 11.2m', kind: 'conveyor',
      x: 5600, y: 0, w: 11200, h: 1200, rotation: 0, shape: 'rect', height: 850,
      category: 'process',
    }),
    eq({
      id: 'FX1', name: '1# 焊接变位机', model: 'WP-200 双轴变位', kind: 'fixture',
      x: 2100, y: 1050, w: 1600, h: 1100, rotation: 0, shape: 'rect', height: 1150,
      category: 'process',
    }),
    eq({
      id: 'FX2', name: '2# 抓取工装台', model: 'GT-180 夹具工作台', kind: 'fixture',
      x: 5000, y: -1050, w: 1800, h: 1200, rotation: 0, shape: 'rect', height: 950,
      category: 'process',
    }),
    eq({
      id: 'FX3', name: '3# 焊接变位机', model: 'WP-200 双轴变位', kind: 'fixture',
      x: 7900, y: 1050, w: 1600, h: 1100, rotation: 0, shape: 'rect', height: 1150,
      category: 'process',
    }),
    eq({
      id: 'FX4', name: '4# 码垛工装', model: 'PL-140 码垛台', kind: 'fixture',
      x: 10700, y: -1050, w: 1600, h: 1200, rotation: 0, shape: 'rect', height: 900,
      category: 'process',
    }),
    eq({
      id: 'RK1', name: '双层上料料架', model: 'RK-200 / 2.0m', kind: 'rack',
      x: 3500, y: 4000, w: 2200, h: 900, rotation: 0, shape: 'rect', height: 1800,
      category: 'process',
    }),
    eq({
      id: 'RK2', name: '双层上料料架', model: 'RK-200 / 2.0m', kind: 'rack',
      x: 6500, y: -4000, w: 2200, h: 900, rotation: 0, shape: 'rect', height: 1800,
      category: 'process',
    }),
    eq({
      id: 'TB1', name: '工具维修台', model: 'TB-12 维修工作台', kind: 'rack',
      x: 9000, y: 4000, w: 1800, h: 800, rotation: 0, shape: 'rect', height: 1200,
      category: 'process',
    }),
    eq({
      id: 'QC1', name: '视觉质检站', model: 'QC-01 双目视觉', kind: 'inspect',
      x: 6400, y: 1500, w: 1500, h: 900, rotation: 0, shape: 'rect', height: 1600,
      category: 'process',
    }),
    eq({
      id: 'ST1', name: '成品缓存区', model: 'ST-3000 缓存位', kind: 'rack',
      x: 6000, y: 3200, w: 2800, h: 1100, rotation: 0, shape: 'rect', height: 650,
      category: 'process',
    }),
    eq({
      id: 'CAB1', name: '电气控制柜', model: 'EC-2200 控制柜', kind: 'cabinet',
      x: 12000, y: -2700, w: 1200, h: 900, rotation: 0, shape: 'rect', height: 2200,
      category: 'structure',
    }),
    eq({
      id: 'FNC-B', name: '北侧安全围栏', model: 'SF-H2000 网格围栏', kind: 'fence',
      x: 6000, y: -4550, w: 13800, h: 140, rotation: 0, shape: 'rect', height: 2000,
      category: 'structure',
    }),
    eq({
      id: 'FNC-F', name: '南侧安全围栏', model: 'SF-H2000 网格围栏', kind: 'fence',
      x: 6000, y: 4550, w: 13800, h: 140, rotation: 0, shape: 'rect', height: 2000,
      category: 'structure',
    }),
    eq({
      id: 'FNC-R', name: '端部安全围栏', model: 'SF-H2000 网格围栏', kind: 'fence',
      x: 13000, y: 0, w: 140, h: 9000, rotation: 0, shape: 'rect', height: 2000,
      category: 'structure',
    }),
  ],
}

export const SCHEMES: Record<SchemeId, LayoutScheme> = { A: schemeA, B: schemeB }
export const SCHEME_ORDER: SchemeId[] = ['A', 'B']

/** 图层 key 约定：grid / datum / equipment / interference / env:<robotId> */
export const layerKeyEnv = (robotId: string) => `env:${robotId}`
