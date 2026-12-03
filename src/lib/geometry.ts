// 几何工具：可达域包络建模、矩形/多边形变换、圆-多边形求交（干涉区）
import type { RobotSpec } from '../types'

export type Pt = [number, number]

/** 角度（度）转弧度 */
export const rad = (deg: number) => (deg * Math.PI) / 180

/**
 * 机械臂可达域包络（俯视图）。
 *
 * 建模：以底座中心为圆心的工作圆环（annulus）。
 *  - 外半径 R_out 由臂展 L 与“肩轴—工件平面”高差按勾股关系投影到水平面：
 *      R_out = sqrt(L^2 - dz^2)，dz = workZ - (baseHeight + shoulderOffset)
 *    底座加高 → 肩轴升高、与工件平面高差变大 → 水平投影半径收缩，包络即时重画。
 *  - 内半径 R_in 为底座/腰转死区（baseRadius * 1.6 + 120）。
 * 返回内外半径与是否完全不可达（高差超过臂展）。
 */
export function reachEnvelope(robot: RobotSpec, baseHeight: number) {
  const shoulderZ = baseHeight + robot.shoulderOffset
  const dz = robot.workZ - shoulderZ
  const reachSq = robot.armLength * robot.armLength - dz * dz
  const reachable = reachSq > 400 // 小于 20mm 水平半径视为不可达
  const outer = reachable ? Math.sqrt(Math.max(0, reachSq)) : robot.baseRadius
  const inner = Math.min(robot.baseRadius * 1.55 + 140, outer * 0.55)
  return { outer, inner, dz, shoulderZ, reachable }
}

/** 生成圆环多边形点（外圆 + 内圆反向，用于填充带孔环；此处返回外圆与内圆两组） */
export function circlePoints(cx: number, cy: number, r: number, segments = 96): Pt[] {
  const pts: Pt[] = []
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

/** 矩形（中心+宽高+旋转角，度）四角点，顺序顺时针 */
export function rectPoints(
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotationDeg = 0,
): Pt[] {
  const hw = w / 2
  const hh = h / 2
  const local: Pt[] = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ]
  const a = rad(rotationDeg)
  const c = Math.cos(a)
  const s = Math.sin(a)
  return local.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c] as Pt)
}

/** 设备轮廓 → 世界坐标多边形 */
export function equipmentPolygon(e: {
  x: number
  y: number
  w: number
  h: number
  rotation: number
  shape: 'rect' | 'circle' | 'polygon'
  points?: Pt[]
}): Pt[] {
  if (e.shape === 'circle') return circlePoints(e.x, e.y, Math.min(e.w, e.h) / 2, 72)
  if (e.shape === 'polygon' && e.points && e.points.length >= 3) {
    const a = rad(e.rotation)
    const c = Math.cos(a)
    const s = Math.sin(a)
    return e.points.map(([x, y]) => [e.x + x * c - y * s, e.y + x * s + y * c] as Pt)
  }
  return rectPoints(e.x, e.y, e.w, e.h, e.rotation)
}

/** 多边形面积（鞋带公式），mm² */
export function polygonArea(poly: Pt[]): number {
  if (poly.length < 3) return 0
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2
}

/** 多边形质心（用于干涉标记放置） */
export function polygonCentroid(poly: Pt[]): Pt {
  if (poly.length === 0) return [0, 0]
  let x = 0
  let y = 0
  for (const p of poly) {
    x += p[0]
    y += p[1]
  }
  return [x / poly.length, y / poly.length]
}

/**
 * Sutherland–Hodgman 多边形裁剪：用凸裁剪多边形 clip 裁剪 subject。
 * 裁剪多边形按逆时针构造（circlePoints 即 CCW，y 向下坐标系下视觉为顺时针但数学一致）。
 * 用于求“可达圆盘 ∩ 设备轮廓多边形”的干涉区。
 */
export function clipPolygon(subject: Pt[], clip: Pt[]): Pt[] {
  if (subject.length === 0 || clip.length < 3) return []
  // 保证裁剪多边形为 CCW（鞋带面积 > 0）
  const clipSign = signedArea(clip)
  const clipper = clipSign < 0 ? [...clip].reverse() : clip
  let output = subject.slice()

  for (let i = 0; i < clipper.length; i++) {
    const a = clipper[i]
    const b = clipper[(i + 1) % clipper.length]
    const input = output
    output = []
    if (input.length === 0) break
    const inside = (p: Pt) => cross(a, b, p) >= -1e-6
    for (let j = 0; j < input.length; j++) {
      const cur = input[j]
      const prev = input[(j + input.length - 1) % input.length]
      const curIn = inside(cur)
      const prevIn = inside(prev)
      if (curIn) {
        if (!prevIn) output.push(intersect(prev, cur, a, b))
        output.push(cur)
      } else if (prevIn) {
        output.push(intersect(prev, cur, a, b))
      }
    }
  }
  return dedupe(output)
}

function signedArea(poly: Pt[]): number {
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

/** 叉积 (b-a) × (p-a) */
function cross(a: Pt, b: Pt, p: Pt): number {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
}

/** 线段 p1->p2 与裁剪边 a->b 的交点 */
function intersect(p1: Pt, p2: Pt, a: Pt, b: Pt): Pt {
  const x1 = p1[0]
  const y1 = p1[1]
  const x2 = p2[0]
  const y2 = p2[1]
  const x3 = a[0]
  const y3 = a[1]
  const x4 = b[0]
  const y4 = b[1]
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
  if (Math.abs(denom) < 1e-9) return p2
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom
  return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)]
}

function dedupe(poly: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of poly) {
    const last = out[out.length - 1]
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.5) out.push(p)
  }
  if (out.length > 1) {
    const first = out[0]
    const last = out[out.length - 1]
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 0.5) out.pop()
  }
  return out
}

/** 计算单个机械臂包络与单个设备轮廓的干涉多边形（圆盘外圆 ∩ 设备多边形） */
export function interferencePolygon(
  robot: RobotSpec,
  height: number,
  equipPoly: Pt[],
): { polygon: Pt[]; area: number } | null {
  const env = reachEnvelope(robot, height)
  if (!env.reachable) return null
  const disc = circlePoints(robot.x, robot.y, env.outer, 96)
  const inter = clipPolygon(equipPoly, disc)
  if (inter.length < 3) return null
  const area = polygonArea(inter)
  // 过滤数值噪声（小于约 0.02 m² 的碎块不标）
  if (area < 20000) return null
  return { polygon: inter, area }
}

/** 数字色值 → css 十六进制 */
export function colorCss(c: number): string {
  return '#' + c.toString(16).padStart(6, '0')
}

/** 面积 mm² → 可读 m² */
export function areaM2(mm2: number): string {
  return (mm2 / 1e6).toFixed(2) + ' m²'
}

/**
 * 线段裁剪到凸多边形内部（用于干涉区斜线填充）。
 * 返回裁剪后的线段端点；不相交返回 null。poly 需为凸且顶点顺序一致。
 */
export function clipSegmentToPolygon(p1: Pt, p2: Pt, poly: Pt[]): [Pt, Pt] | null {
  if (poly.length < 3) return null
  const clipSign = signedArea(poly)
  const clipper = clipSign < 0 ? [...poly].reverse() : poly
  // 参数化 P(t) = p1 + t*(p2-p1)，t∈[0,1]
  let t0 = 0
  let t1 = 1
  const dx = p2[0] - p1[0]
  const dy = p2[1] - p1[1]
  for (let i = 0; i < clipper.length; i++) {
    const a = clipper[i]
    const b = clipper[(i + 1) % clipper.length]
    // inside: cross(b-a, P-a) >= 0
    const ex = b[0] - a[0]
    const ey = b[1] - a[1]
    const c0 = ex * (p1[1] - a[1]) - ey * (p1[0] - a[0])
    const dc = ex * dy - ey * dx
    if (Math.abs(dc) < 1e-12) {
      if (c0 < -1e-6) return null // 线段与边平行且在外侧
      continue
    }
    const t = -c0 / dc
    if (dc > 0) {
      // 进入半平面：下界
      if (t > t0) t0 = t
    } else {
      // 离开半平面：上界
      if (t < t1) t1 = t
    }
    if (t0 > t1 + 1e-9) return null
  }
  if (t1 < 0 || t0 > 1) return null
  t0 = Math.max(0, t0)
  t1 = Math.min(1, t1)
  if (t1 - t0 < 1e-6) return null
  return [
    [p1[0] + t0 * dx, p1[1] + t0 * dy],
    [p1[0] + t1 * dx, p1[1] + t1 * dy],
  ]
}
