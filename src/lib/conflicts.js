// 冲突检测：同一资源（打药机/采果队）同一时段被两块地占用
// 规则：同 resourceId、时间区间相交、且地块编号不同 → 冲突
// 地块行（plot 类型）不参与机械占用冲突：一块地同一时段理论上只排一种作业，
// 若同地块同时段多作业，提示为“同地块并行”告警（软冲突）

export function detectConflicts(occurrences) {
  const conflictSet = new Set() // occurrenceId
  const groups = [] // { key, ids, reason, items }
  const pairIndex = new Map() // key -> group

  const hard = occurrences.filter((o) => o.resourceType !== 'plot')
  for (let i = 0; i < hard.length; i++) {
    for (let j = i + 1; j < hard.length; j++) {
      const a = hard[i]
      const b = hard[j]
      if (a.resourceId !== b.resourceId) continue
      const overlap = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs)
      if (overlap <= 0) continue

      const samePlot = String(a.plotNo) === String(b.plotNo)
      const key = `${a.resourceId}|${[a.occurrenceId, b.occurrenceId].sort().join('~')}`
      const overlapMin = Math.round(overlap / 60000)
      const reason = samePlot
        ? `同一资源在同一地块并行作业，时间重叠 ${overlapMin} 分钟`
        : `同一台${a.resourceTypeName || '资源'}在 ${fmtRange(a, b)} 同时被地块 ${a.plotNo} 与 ${b.plotNo} 占用，时间重叠 ${overlapMin} 分钟`

      const group = {
        key,
        severity: samePlot ? 'warn' : 'hard',
        reason,
        resourceId: a.resourceId,
        resourceName: a.resourceName,
        overlapMin,
        items: [a, b].map((x) => ({
          occurrenceId: x.occurrenceId,
          jobId: x.jobId,
          plotNo: x.plotNo,
          taskType: x.taskType,
          operator: x.operator,
          startMs: x.startMs,
          endMs: x.endMs,
          localDayKey: x.localDayKey
        }))
      }
      pairIndex.set(key, group)
      conflictSet.add(a.occurrenceId)
      conflictSet.add(b.occurrenceId)
    }
  }

  // 软冲突：同一地块同时段不同资源并行（如打药和采果撞在一起）
  const byDayPlot = new Map()
  for (const o of occurrences) {
    const k = `${o.localDayKey}|${o.plotNo}`
    if (!byDayPlot.has(k)) byDayPlot.set(k, [])
    byDayPlot.get(k).push(o)
  }
  for (const [k, list] of byDayPlot) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]
        const b = list[j]
        if (a.resourceId === b.resourceId) continue
        const overlap = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs)
        if (overlap <= 0) continue
        const key = `plot|${[a.occurrenceId, b.occurrenceId].sort().join('~')}`
        pairIndex.set(key, {
          key,
          severity: 'soft',
          reason: `地块 ${a.plotNo} 在 ${fmtRange(a, b)} 有两项并行作业（${a.taskType}/${b.taskType}），重叠 ${Math.round(overlap / 60000)} 分钟，请确认能否同时进场`,
          resourceId: null,
          resourceName: `地块 ${a.plotNo}`,
          overlapMin: Math.round(overlap / 60000),
          items: [a, b].map((x) => ({
            occurrenceId: x.occurrenceId,
            jobId: x.jobId,
            plotNo: x.plotNo,
            taskType: x.taskType,
            operator: x.operator,
            startMs: x.startMs,
            endMs: x.endMs,
            localDayKey: x.localDayKey
          }))
        })
        conflictSet.add(a.occurrenceId)
        conflictSet.add(b.occurrenceId)
      }
    }
  }

  for (const g of pairIndex.values()) groups.push(g)
  return { conflictIds: conflictSet, groups }
}

function fmtRange(a, b) {
  const s = new Date(Math.max(a.startMs, b.startMs))
  const e = new Date(Math.min(a.endMs, b.endMs))
  const p = (d) => {
    const x = new Date(d)
    return `${String(x.getUTCHours()).padStart(2, '0')}:${String(x.getUTCMinutes()).padStart(2, '0')}`
  }
  // 仅作冲突原因里的粗展示（精确时区格式化在组件层做），这里用 UTC 部件兜底
  return `${p(s)}–${p(e)}（UTC）`
}

// 拖动时的轻量实时检测：只判断目标 occurrence 与同资源其他 occurrence
export function findLiveConflicts(target, allOccurrences) {
  const out = []
  for (const o of allOccurrences) {
    if (o.occurrenceId === target.occurrenceId) continue
    if (o.resourceId !== target.resourceId) continue
    const overlap = Math.min(target.endMs, o.endMs) - Math.max(target.startMs, o.startMs)
    if (overlap > 0) {
      out.push({
        with: o,
        overlapMin: Math.round(overlap / 60000),
        reason: String(o.plotNo) === String(target.plotNo)
          ? `与本地块另一项作业重叠 ${Math.round(overlap / 60000)} 分钟`
          : `该资源同时段已被地块 ${o.plotNo} 的「${o.taskType}」占用，重叠 ${Math.round(overlap / 60000)} 分钟`
      })
    }
  }
  return out
}
