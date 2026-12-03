// 重复作业展开：把作业“定义”在指定时间窗内展开为具体 occurrence
// freq: 'weekly'（按周，interval=周间隔）| 'days'（每 N 天）
// 单条修改（只改这一次）：父级保留 recurrence，生成 exception 作业（exceptionOf 指向父 id + occurrenceStartUtc）
import { DAY_MS, HOUR_MS, dayKey, zonedParts } from './datetime.js'

let occSeq = 0
export function makeOccurrenceId(jobId, startUtc) {
  occSeq += 1
  return `${jobId}@${startUtc}#${occSeq}`
}

// 计算某作业在窗口内的所有重复起点（UTC 毫秒）
function seriesStartTimes(job, winFromMs, winToMs) {
  const startMs = Date.parse(job.startUtc)
  const duration = Date.parse(job.endUtc) - startMs
  const untilMs = job.recurrence?.untilUtc ? Date.parse(job.recurrence.untilUtc) : startMs + 365 * DAY_MS
  const interval = Math.max(1, Number(job.recurrence?.interval || 1))
  const out = []

  if (job.recurrence?.freq === 'weekly') {
    // 周重复：起点直接 +7*interval 天。UTC 固定偏移时区下与“每自然周”一致；
    // DST 时区下墙钟可能漂移 1 小时，这里以绝对时刻为准（作业开始的 UTC 时刻不变）
    const step = 7 * interval * DAY_MS
    for (let t = startMs; t <= untilMs; t += step) {
      if (t + duration >= winFromMs && t <= winToMs) out.push(t)
    }
  } else if (job.recurrence?.freq === 'days') {
    const step = interval * DAY_MS
    for (let t = startMs; t <= untilMs; t += step) {
      if (t + duration >= winFromMs && t <= winToMs) out.push(t)
    }
  } else {
    if (startMs + duration >= winFromMs && startMs <= winToMs) out.push(startMs)
  }
  return out
}

/**
 * 展开窗口内的所有 occurrence
 * @param {Array} jobs 作业定义（含 exception 作业）
 * @param {number} winFromMs / winToMs UTC 窗口
 * @param {string} timeZone 果园时区（用于 occurrence 的 localDayKey）
 */
export function expandOccurrences(jobs, winFromMs, winToMs, timeZone) {
  const parents = jobs.filter((j) => !j.exceptionOf)
  const exceptions = jobs.filter((j) => j.exceptionOf)

  // 索引：exceptionOf -> Map(occurrenceStartUtc -> exceptionJob)
  const exIndex = new Map()
  for (const ex of exceptions) {
    if (!exIndex.has(ex.exceptionOf)) exIndex.set(ex.exceptionOf, new Map())
    exIndex.get(ex.exceptionOf).set(ex.exceptionOfStartUtc, ex)
  }

  const occurrences = []
  for (const job of parents) {
    const starts = seriesStartTimes(job, winFromMs, winToMs)
    for (const startMs of starts) {
      const startUtc = new Date(startMs).toISOString()
      const ex = exIndex.get(job.id)?.get(startUtc)
      if (ex && ex.status === 'cancelled') continue // 本次被单独删除
      const source = ex || job
      const s = ex ? Date.parse(ex.startUtc) : startMs
      const e = ex ? Date.parse(ex.endUtc) : startMs + (Date.parse(job.endUtc) - Date.parse(job.startUtc))
      occurrences.push({
        occurrenceId: makeOccurrenceId(source.id, new Date(s).toISOString()),
        jobId: source.id,
        parentId: job.id,
        isException: Boolean(ex),
        seriesId: job.seriesId,
        recurrence: job.recurrence,
        resourceId: source.resourceId,
        plotNo: source.plotNo,
        taskType: source.taskType,
        operator: source.operator,
        productName: source.productName,
        dose: source.dose,
        doseUnit: source.doseUnit,
        note: source.note,
        startMs: s,
        endMs: e,
        startUtc: new Date(s).toISOString(),
        endUtc: new Date(e).toISOString(),
        localDayKey: dayKey(s, timeZone),
        isRecurring: Boolean(job.recurrence),
        originalStartUtc: startUtc
      })
    }
  }
  return occurrences
}

// 生成整串未来 occurrence 的起点列表（编辑整串/删除整串时预览用）
export function listSeriesStarts(job, fromMs = Date.now(), limit = 60) {
  return seriesStartTimes(job, fromMs, Infinity).slice(0, limit)
}

export function describeRecurrence(recurrence, timeZone) {
  if (!recurrence) return '单次作业'
  const until = recurrence.untilUtc ? zonedParts(Date.parse(recurrence.untilUtc), timeZone) : null
  const untilText = until ? `至 ${until.year}/${String(until.month).padStart(2, '0')}/${String(until.day).padStart(2, '0')}` : '长期'
  if (recurrence.freq === 'weekly') {
    return recurrence.interval === 1 ? `每周重复 ${untilText}` : `每 ${recurrence.interval} 周重复 ${untilText}`
  }
  if (recurrence.freq === 'days') {
    return `每 ${recurrence.interval} 天重复 ${untilText}`
  }
  return '单次作业'
}

export { HOUR_MS }
