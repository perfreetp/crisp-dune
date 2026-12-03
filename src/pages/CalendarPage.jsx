import { useMemo, useRef, useState } from 'react'
import { useCalendarStore } from '../store/useCalendarStore.js'
import {
  HOUR_MS, fmtTime, fmtDayLabel, yToUtc, isSameLocalDay,
  zonedParts, isTomorrowLocal
} from '../lib/datetime.js'
import { findLiveConflicts } from '../lib/conflicts.js'
import PoolPanel from '../components/PoolPanel.jsx'
import JobModal from '../components/JobModal.jsx'

const HOUR_H = 44

function useWeekView() {
  // 订阅稳定的原始 state，派生视图用 useMemo（避免 selector 返回新对象导致的额外渲染）
  const jobs = useCalendarStore((s) => s.jobs)
  const jobDrafts = useCalendarStore((s) => s.jobDrafts)
  const resources = useCalendarStore((s) => s.resources)
  const weekAnchorMs = useCalendarStore((s) => s.weekAnchorMs)
  const settings = useCalendarStore((s) => s.settings)
  const settingsDraft = useCalendarStore((s) => s.settingsDraft)
  const liveDrag = useCalendarStore((s) => s.liveDrag)
  return useMemo(
    () => useCalendarStore.getState().selectWeekView(),
    [jobs, jobDrafts, resources, weekAnchorMs, settings, settingsDraft, liveDrag]
  )
}

// 根据设置与实际作业，计算网格展示的小时窗（保证窗外作业不被裁掉）
function useHourWindow(occurrences, settings, settingsDraft) {
  return useMemo(() => {
    const tz = settingsDraft?.orchardTimeZone || settings.orchardTimeZone
    let lo = settings.workdayStart ?? 6
    let hi = settings.workdayEnd ?? 20
    for (const o of occurrences) {
      const p1 = zonedParts(o.startMs, tz)
      const p2 = zonedParts(o.endMs, tz)
      lo = Math.min(lo, p1.hour)
      hi = Math.max(hi, p2.hour + (p2.minute > 0 ? 1 : 0))
    }
    return { startHour: Math.max(0, lo), endHour: Math.min(24, Math.max(hi, lo + 1)) }
  }, [occurrences, settings, settingsDraft])
}

export default function CalendarPage() {
  const resources = useCalendarStore((s) => s.resources)
  const weekLoading = useCalendarStore((s) => s.weekLoading)
  const weekError = useCalendarStore((s) => s.weekError)
  const skeletonWeekKey = useCalendarStore((s) => s.skeletonWeekKey)
  const weekAnchorMs = useCalendarStore((s) => s.weekAnchorMs)
  const settings = useCalendarStore((s) => s.settings)
  const settingsDraft = useCalendarStore((s) => s.settingsDraft)
  const goPrevWeek = useCalendarStore((s) => s.goPrevWeek)
  const goNextWeek = useCalendarStore((s) => s.goNextWeek)
  const goThisWeek = useCalendarStore((s) => s.goThisWeek)
  const retryLoadWeek = useCalendarStore((s) => s.retryLoadWeek)
  const moveOccurrence = useCalendarStore((s) => s.moveOccurrence)
  const reassignOccurrence = useCalendarStore((s) => s.reassignOccurrence)
  const setLiveDrag = useCalendarStore((s) => s.setLiveDrag)
  const openEdit = useCalendarStore((s) => s.openEdit)
  const openCreate = useCalendarStore((s) => s.openCreate)
  const editingJob = useCalendarStore((s) => s.editingJob)
  const expandedSeries = useCalendarStore((s) => s.expandedSeries)
  const toggleSeries = useCalendarStore((s) => s.toggleSeries)
  const setFailMode = useCalendarStore((s) => s.setFailMode)
  const resetAll = useCalendarStore((s) => s.resetAll)

  const view = useWeekView()
  const [expandAll, setExpandAll] = useState(true)
  const [dragTip, setDragTip] = useState(null) // {x,y,bad,title,lines}
  const [hoverCell, setHoverCell] = useState(null)
  const [pendingDrop, setPendingDrop] = useState(null) // 重复作业落点后的 本次/整串 选择
  const [dropScope, setDropScope] = useState('once')
  const gridRef = useRef(null)

  const tz = settingsDraft?.orchardTimeZone || settings.orchardTimeZone
  const { startHour, endHour } = useHourWindow(view.occurrences, settings, settingsDraft)
  const windowMs = (endHour - startHour) * HOUR_MS
  const pxPerMs = HOUR_H / HOUR_MS
  const rowHeight = (endHour - startHour) * HOUR_H

  const schedulable = resources.filter((r) => r.type === 'sprayer' || r.type === 'team')

  // 折叠重复系列：每个 seriesId 在本周只保留首个 occurrence
  const visibleOccurrences = useMemo(() => {
    const firstOfSeries = new Map()
    const countOfSeries = new Map()
    for (const o of view.occurrences) {
      if (!o.isRecurring) continue
      countOfSeries.set(o.seriesId, (countOfSeries.get(o.seriesId) || 0) + 1)
      if (!firstOfSeries.has(o.seriesId)) firstOfSeries.set(o.seriesId, o)
    }
    return view.occurrences.filter((o) => {
      if (!o.isRecurring) return true
      if (expandAll) return true
      if (expandedSeries[o.seriesId]) return true
      return firstOfSeries.get(o.seriesId)?.occurrenceId === o.occurrenceId
    }).map((o) => ({ ...o, seriesWeekCount: countOfSeries.get(o.seriesId) || 0 }))
  }, [view.occurrences, expandAll, expandedSeries])

  const weekTitle = useMemo(() => {
    const a = fmtDayLabel(view.days[0], tz)
    const b = fmtDayLabel(view.days[6], tz)
    return `${a.full} ~ ${b.full}（${tz}）`
  }, [view.days, tz])

  function blockStyle(o, dayStartMs) {
    const top = (o.startMs - (dayStartMs + startHour * HOUR_MS)) * pxPerMs
    const height = Math.max(22, (o.endMs - o.startMs) * pxPerMs - 2)
    return { top, height }
  }

  function cellDayStart(resourceId, dayMs) {
    // 拖拽经过时实时计算预览
    return { resourceId, dayStartMs: dayMs }
  }

  function onCellDragOver(e, resourceId, dayMs) {
    e.preventDefault()
    e.dataTransfer.dropEffect = e.dataTransfer.types.includes('application/x-pool-task') ? 'copy' : 'move'
    const rect = e.currentTarget.getBoundingClientRect()
    setHoverCell(`${resourceId}|${dayMs}`)

    const occJson = e.dataTransfer.getData('application/x-occurrence')
    if (!occJson) {
      setDragTip({ x: e.clientX + 14, y: e.clientY + 14, good: true, title: '松开以排到此格', lines: ['待排任务将打开表单补全机手等信息'] })
      return
    }
    const occ = JSON.parse(occJson)
    const y = e.clientY - rect.top
    const newStart = yToUtc(dayMs + startHour * HOUR_MS, y, pxPerMs, tz)
    const duration = occ.endMs - occ.startMs
    const preview = {
      ...occ,
      resourceId,
      startMs: newStart,
      endMs: newStart + duration,
      startUtc: new Date(newStart).toISOString(),
      endUtc: new Date(newStart + duration).toISOString()
    }
    setLiveDrag(preview)
    const conflicts = findLiveConflicts(preview, visibleOccurrences.filter((x) => x.occurrenceId !== occ.occurrenceId))
    const newDay = zonedParts(newStart, tz)
    if (conflicts.length) {
      setDragTip({
        x: e.clientX + 14, y: e.clientY + 14, bad: true,
        title: `⚠ 实时冲突 ${conflicts.length} 项`,
        lines: conflicts.map((c) => `${c.with.resourceName} · 地块${c.with.plotNo}：${c.reason}`)
      })
    } else {
      setDragTip({
        x: e.clientX + 14, y: e.clientY + 14, good: true,
        title: '✓ 该时段可用',
        lines: [`${newDay.month}/${newDay.day} ${fmtTime(newStart, tz)} – ${fmtTime(newStart + duration, tz)}`, resourceId !== occ.resourceId ? `资源变更：${occ.resourceName} → 此行` : '同资源内平移时间']
      })
    }
  }

  function onCellDrop(e, resourceId, dayMs, isTempRow = false) {
    e.preventDefault()
    setHoverCell(null)
    setDragTip(null)
    setLiveDrag(null)
    const rect = e.currentTarget.getBoundingClientRect()
    const y = e.clientY - rect.top

    const poolJson = e.dataTransfer.getData('application/x-pool-task')
    if (poolJson) {
      const task = JSON.parse(poolJson)
      const startMs = yToUtc(dayMs + startHour * HOUR_MS, y, pxPerMs, tz)
      const preferred = resources.find((r) => r.id === resourceId)
      openCreate({
        ...task,
        resourceId: isTempRow ? '' : resourceId,
        anchorDayMs: startMs,
        durationMin: 120,
        poolTaskId: task.id,
        preferredResourceType: task.preferredResourceType,
        _preferredName: preferred?.name
      })
      return
    }

    const occJson = e.dataTransfer.getData('application/x-occurrence')
    if (!occJson) return
    const occ = JSON.parse(occJson)
    const newStart = yToUtc(dayMs + startHour * HOUR_MS, y, pxPerMs, tz)

    const apply = (scope) => {
      if (resourceId !== occ.resourceId) {
        reassignOccurrence(occ, resourceId, scope)
      }
      // reassign 后仍需平移时间：用一份改了 resourceId 的副本走 moveOccurrence
      moveOccurrence(resourceId !== occ.resourceId ? { ...occ, resourceId } : occ, newStart, scope)
      setPendingDrop(null)
    }

    if (occ.isRecurring) {
      setDropScope('once')
      setPendingDrop({ occ, newStart, resourceId, apply })
    } else {
      apply('once')
    }
  }

  function onDragLeaveCell(e) {
    // 只在真正离开格子时清（离开子元素不闪）
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setHoverCell(null)
      setDragTip(null)
      setLiveDrag(null)
    }
  }

  const nowMs = Date.now()

  return (
    <div>
      <div className="cal-toolbar">
        <button className="btn" onClick={goPrevWeek} disabled={weekLoading}>← 上一周</button>
        <button className="btn" onClick={goThisWeek}>回到本周</button>
        <button className="btn" onClick={goNextWeek} disabled={weekLoading}>下一周 →</button>
        <span className="week-title">{weekTitle}</span>
        <span className="spacer" />
        <label style={{ fontSize: 12.5, color: 'var(--gray-700)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={expandAll} onChange={(e) => setExpandAll(e.target.checked)} />
          展开重复作业（按周 / 每 N 日）
        </label>
        <div className="legend">
          <span><i className="lg-conflict" />冲突标红</span>
          <span><i className="lg-tomorrow" />明日到期</span>
          <span><i className="lg-recur" />重复作业</span>
          <span><i className="lg-draft" />本地未保存</span>
        </div>
      </div>

      {weekError && (
        <div className="error-box">
          <div>
            <b>周数据加载失败（按周增量拉取）：</b>{weekError.message}
            <div style={{ fontSize: 12, marginTop: 4 }}>本地未保存的改动不受影响，仍可在底部保存栏重试提交。</div>
          </div>
          <button className="btn primary" onClick={retryLoadWeek}>重试加载</button>
        </div>
      )}

      <div className="calendar-wrap" ref={gridRef}>
        <div className="cal-side">
          <div className="corner">资源 / 日期</div>
          {schedulable.map((r) => (
            <div key={r.id} className="row-label" style={{ height: rowHeight }}>
              <span className={`pill ${r.type}`}>{r.type === 'team' ? '采果队' : '打药机'}</span>
              <span className="rname">{r.name}</span>
              <span className="rmeta">{r.meta?.model || ''}{r.meta?.workers ? `${r.meta.workers} 人` : ''}</span>
            </div>
          ))}
          <div className="row-label temp-row" style={{ height: rowHeight }}>
            <span className="pill soft">临时行</span>
            <span className="rname">临时排期行</span>
            <span className="rmeta">投放待排池任务，先补全信息再指定资源</span>
          </div>
        </div>

        <div className="cal-grid">
          {/* 日期表头 */}
          {view.days.map((dMs) => {
            const lbl = fmtDayLabel(dMs, tz)
            const weekend = ['Sat', 'Sun'].includes(zonedParts(dMs, tz).weekday)
            const tomorrow = isTomorrowLocal(dMs, nowMs, tz)
            return (
              <div key={dMs} className={`day-head ${weekend ? 'weekend' : ''} ${tomorrow ? 'tomorrow-col' : ''}`}>
                <span className="dow">{lbl.title}</span>
                <span className="dod">{lbl.date}</span>
              </div>
            )
          })}

          {weekLoading
            ? <SkeletonGrid rowHeight={rowHeight} />
            : schedulable.map((r) => (
              <div key={r.id} className="resource-row">
                {view.days.map((dMs) => (
                  <DayCell
                    key={dMs}
                    dayMs={dMs}
                    resourceId={r.id}
                    rowHeight={rowHeight}
                    tz={tz}
                    nowMs={nowMs}
                    startHour={startHour}
                    pxPerMs={pxPerMs}
                    hover={hoverCell === `${r.id}|${dMs}`}
                    occurrences={visibleOccurrences.filter((o) => o.resourceId === r.id && isSameLocalDay(o.startMs, dMs, tz))}
                    blockStyle={blockStyle}
                    onDragOverCell={onCellDragOver}
                    onDropCell={onCellDrop}
                    onDragLeaveCell={onDragLeaveCell}
                    onBlockClick={openEdit}
                    onToggleSeries={toggleSeries}
                    expandAll={expandAll}
                  />
                ))}
              </div>
            ))}

          {/* 临时排期行 */}
          {!weekLoading && (
            <div className="resource-row">
              {view.days.map((dMs) => (
                <div
                  key={dMs}
                  className={`day-cell temp ${hoverCell === `temp|${dMs}` ? 'drop-hover' : ''}`}
                  style={{ height: rowHeight }}
                  onDragOver={(e) => {
                    if (!e.dataTransfer.types.includes('application/x-pool-task')) return
                    e.preventDefault()
                    setHoverCell(`temp|${dMs}`)
                    setDragTip({ x: e.clientX + 14, y: e.clientY + 14, good: true, title: '松开投放到临时行', lines: ['将打开表单：地块编号、作业类型、机手、药剂、用量'] })
                  }}
                  onDragLeave={() => { setHoverCell(null); setDragTip(null) }}
                  onDrop={(e) => onCellDrop(e, '', dMs, true)}
                >
                  <div className="temp-drop-hint">＋ 待排任务投放区</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 拖拽实时提示 */}
      {dragTip && (
        <div className={`drag-tip ${dragTip.bad ? 'bad' : dragTip.good ? 'good' : ''}`} style={{ left: Math.min(dragTip.x, window.innerWidth - 340), top: Math.min(dragTip.y, window.innerHeight - 160) }}>
          <b>{dragTip.title}</b>
          {dragTip.lines.map((l, i) => <div key={i} style={{ opacity: 0.92, marginTop: 2 }}>· {l}</div>)}
        </div>
      )}

      {/* 重复作业作用域选择 */}
      {pendingDrop && (
        <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && setPendingDrop(null)}>
          <div className="modal" style={{ width: 460 }}>
            <div className="modal-head"><h3>↻ 这条重复作业怎么改？</h3></div>
            <div className="modal-body">
              <p style={{ fontSize: 13, color: 'var(--gray-700)', lineHeight: 1.7 }}>
                拖动的是重复系列中的一次（{fmtDayLabel(view.days.find((d) => isSameLocalDay(pendingDrop.newStart, d, tz)) || pendingDrop.newStart, tz)?.full} {fmtTime(pendingDrop.newStart, tz)}）。
              </p>
              <div className="scope-box">
                <label style={{ display: 'flex', gap: 8, marginBottom: 10, cursor: 'pointer' }}>
                  <input type="radio" name="drop-scope" checked={dropScope === 'once'} onChange={() => setDropScope('once')} />
                  <span><b>只改这一次</b><br /><small style={{ color: 'var(--gray-500)' }}>生成单次例外，其他日期的重复安排保持不变</small></span>
                </label>
                <label style={{ display: 'flex', gap: 8, cursor: 'pointer' }}>
                  <input type="radio" name="drop-scope" checked={dropScope === 'series'} onChange={() => setDropScope('series')} />
                  <span><b>改整串</b><br /><small style={{ color: 'var(--gray-500)' }}>整串按本次拖动的位移/资源一起平移，历史单次例外将清除</small></span>
                </label>
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setPendingDrop(null)}>取消</button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" onClick={() => pendingDrop.apply(dropScope)}>
                  {dropScope === 'series' ? '改整串' : '只改这一次'}
                </button>
                <button className="btn primary" onClick={() => pendingDrop.apply(dropScope)}>确认拖动</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <PoolPanel />
      {editingJob && <JobModal key={editingJob.mode + (editingJob.occurrence?.occurrenceId || editingJob.job?.poolTaskId || 'blank')} />}

      <div className="debug-bar">
        <b>🧪 联调工具：</b>
        <button className="btn sm" onClick={async () => { await setFailMode('once', 'batch'); window.alert('已注入：下一次批量保存将返回 500，可验证重试与本地改动保留') }}>模拟下次保存失败</button>
        <button className="btn sm" onClick={async () => { await setFailMode('off'); window.alert('已关闭故障注入') }}>关闭故障注入</button>
        <button className="btn sm danger" onClick={async () => { if (window.confirm('重置为演示数据并清空本地草稿？')) { await resetAll(); window.alert('已重置') } }}>重置演示数据</button>
        <span>骨架屏：切换周时触发；请求序号 X-Request-Seq 保证批量接口幂等</span>
        {skeletonWeekKey && <span className="pill ok">正在增量加载周 {skeletonWeekKey}…</span>}
      </div>
    </div>
  )
}

function DayCell({
  dayMs, resourceId, rowHeight, tz, nowMs, startHour, pxPerMs,
  hover, occurrences, blockStyle, onDragOverCell, onDropCell, onDragLeaveCell,
  onBlockClick, onToggleSeries, expandAll
}) {
  const z = zonedParts(dayMs, tz)
  const weekend = ['Sat', 'Sun'].includes(z.weekday)
  const tomorrow = isTomorrowLocal(dayMs, nowMs, tz)
  const cellStart = dayMs + startHour * HOUR_MS
  const cellEnd = dayMs + 24 * HOUR_MS
  const showNow = nowMs >= cellStart && nowMs <= cellEnd
  const nowTop = (nowMs - cellStart) * pxPerMs

  return (
    <div
      className={`day-cell ${weekend ? 'weekend' : ''} ${tomorrow ? 'tomorrow-col' : ''} ${hover ? 'drop-hover' : ''}`}
      style={{ height: rowHeight }}
      onDragOver={(e) => onDragOverCell(e, resourceId, dayMs)}
      onDrop={(e) => onDropCell(e, resourceId, dayMs, false)}
      onDragLeave={onDragLeaveCell}
    >
      {/* 小时刻度 */}
      {Array.from({ length: Math.round((cellEnd - cellStart) / HOUR_MS) }, (_, i) => (
        <span key={i} style={{ position: 'absolute', left: 3, top: i * HOUR_H + 1, fontSize: 9.5, color: 'var(--gray-300)', pointerEvents: 'none' }}>
          {String((startHour + i) % 24).padStart(2, '0')}
        </span>
      ))}
      {showNow && <div className="now-line" style={{ top: nowTop }} />}
      {occurrences.map((o) => {
        const st = blockStyle(o, dayMs)
        const collapsedBadge = !expandAll && o.isRecurring && o.seriesWeekCount > 1
        return (
          <div
            key={o.occurrenceId}
            draggable
            className={[
              'job-block',
              `type-${o.taskType}`,
              o.hasConflict ? 'conflict' : '',
              o.isTomorrow ? 'tomorrow' : '',
              o.isRecurring ? 'recurring' : '',
              o.jobId.startsWith('local-') || o.isException ? 'draft' : '',
              o.isException ? 'exception' : ''
            ].join(' ')}
            style={st}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-occurrence', JSON.stringify(o))
              e.dataTransfer.effectAllowed = 'move'
              e.currentTarget.classList.add('dragging')
            }}
            onDragEnd={(e) => {
              e.currentTarget.classList.remove('dragging')
              useCalendarStore.getState().setLiveDrag(null)
            }}
            onClick={(e) => { e.stopPropagation(); onBlockClick(o) }}
            title={`${o.plotNo} · ${o.taskType} · ${fmtTime(o.startMs, tz)}-${fmtTime(o.endMs, tz)}${o.hasConflict ? '（冲突）' : ''}${o.isException ? '（单次例外）' : ''}`}
          >
            <div className="jb-title">地块{o.plotNo} · {o.taskType}{collapsedBadge ? ` ↻×${o.seriesWeekCount}` : ''}</div>
            <div className="jb-sub">{o.operator}｜{o.productName}</div>
            <div className="jb-time">{fmtTime(o.startMs, tz)}–{fmtTime(o.endMs, tz)}{o.dose ? ` · ${o.dose}${o.doseUnit}` : ''}</div>
            {collapsedBadge && (
              <button
                className="btn sm"
                style={{ position: 'absolute', right: 4, bottom: 3, padding: '1px 7px', fontSize: 10.5 }}
                onClick={(e) => { e.stopPropagation(); onToggleSeries(o.seriesId) }}
              >展开本串</button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function SkeletonGrid({ rowHeight }) {
  const resources = useCalendarStore((s) => s.resources).filter((r) => r.type === 'sprayer' || r.type === 'team')
  const rows = [...resources, { id: 'temp' }]
  return (
    <>
      {rows.map((r) => (
        <div key={r.id} className="resource-row">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="sk-cell" style={{ height: rowHeight }}>
              <div className="skeleton sk-block" style={{ height: 46, marginTop: (i % 3) * 24 }} />
              <div className="skeleton sk-block" style={{ height: 38, width: '70%' }} />
            </div>
          ))}
        </div>
      ))}
    </>
  )
}
