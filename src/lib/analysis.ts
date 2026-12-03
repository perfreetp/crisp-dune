// 方案级分析：根据当前底座高度计算全部“可达域 ∩ 设备轮廓”干涉记录
import type { LayoutScheme, InterferenceRecord } from '../types'
import { equipmentPolygon, interferencePolygon } from './geometry'

export function analyzeScheme(
  scheme: LayoutScheme,
  heights: Record<string, number>,
): InterferenceRecord[] {
  const records: InterferenceRecord[] = []
  for (const robot of scheme.robots) {
    const h = heights[robot.id] ?? robot.baseHeight
    for (const eq of scheme.equipment) {
      const poly = equipmentPolygon(eq)
      const hit = interferencePolygon(robot, h, poly)
      if (!hit) continue
      records.push({
        key: `${scheme.id}:${robot.id}:${eq.id}`,
        schemeId: scheme.id,
        robotId: robot.id,
        equipmentId: eq.id,
        robotName: robot.name,
        equipmentName: eq.name,
        category: eq.category,
        polygon: hit.polygon,
        areaMm2: hit.area,
      })
    }
  }
  // 面积大的在前，便于清单与渲染稳定
  records.sort((a, b) => b.areaMm2 - a.areaMm2)
  return records
}

export function summarize(records: InterferenceRecord[]) {
  const structure = records.filter((r) => r.category === 'structure')
  const process = records.filter((r) => r.category === 'process')
  const area = records.reduce((s, r) => s + r.areaMm2, 0)
  return {
    total: records.length,
    structureCount: structure.length,
    processCount: process.length,
    totalAreaM2: area / 1e6,
  }
}
