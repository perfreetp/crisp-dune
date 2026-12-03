import { useMemo, useState } from 'react'
import { useCalendarStore } from '../store/useCalendarStore.js'
import { fmtDateTime, fmtTime, dayKey, isTomorrowLocal, zonedParts, wallToUtc } from '../lib/datetime.js'
import { describeRecurrence } from '../lib/recurrence.js'
import JobModal from '../components/JobModal.jsx'

// 作业计划单：把当前周（可扩大到已加载全部周）的 occurrence 拉成清单
export default function PlanPage() {
  const resources = useCalendarStore((s) => s.resources)
  const settings = useCalendarStore((s) => s.settings)
  const settingsDraft = useCalendarStore((s) => s.settingsDraft)
  const jobs = useCalendarStore((s) => s.jobs)
  const jobDrafts = useCalendarStore((s) => s.jobDrafts)
  const weekAnchorMs = useCalendarStore((s) => s.weekAnchorMs)
  const editingJob = useCalendarStore((s) => s.editingJob)
  const openEdit = useCalendarStore((s) => s.openEdit)
  const openCreate = useCalendarStore((s) => s.openCreate)
  const effectiveJobs = useMemo(() => useCalendarStore.getState().effectiveJobs(), [jobs, jobDrafts])
  const [typeFilter, setTypeFilter] = useState('全部')
  const [plotFilter, setPlotFilter] = useState('')
  const [onlyTomorrow, setOnlyTomorrow] = useState(false)
  const [onlyRecurring, setOnlyRecurring] = useState(false)

  const tz = settingsDraft?.orchardTimeZone || settings.orchardTimeZone
  const resMap = useMemo(() => new Map(resources.map((r) => [r.id, r])), [resources])

  // 直接从作业定义生成“计划行”：重复作业显示规则 + 未来三次展开预览
  const rows = useMemo(() => {
    const draftIds = new Set(jobDrafts.filter((d) => d.op !== 'delete').map((d) => d.job?.id))
    const deletedIds = new Set(jobDrafts.filter((d) => d.op === 'delete').map((d) => d.id))
    const list = effectiveJobs
      .filter((j) => !j.exceptionOf) // 计划单只列主定义，单次例外在下方“改动记录”体现
      .filter((j) => !deletedIds.has(j.id))
      .map((j) => {
        const r = resMap.get(j.resourceId)
        const anchorDay = dayKey(Date.parse(j.startUtc), tz)
        return { job: j, resource: r, anchorDay, isDraft: draftIds.has(j.id) || j.id.startsWith('local-') }
      })
      .sort((a, b) => Date.parse(a.job.startUtc) - Date.parse(b.job.startUtc))

    return list.filter((row) => {
      if (typeFilter !== '全部' && row.job.taskType !== typeFilter) return false
      if (plotFilter && !String(row.job.plotNo).toLowerCase().includes(plotFilter.toLowerCase())) return false
      if (onlyRecurring && !row.job.recurrence) return false
      if (onlyTomorrow) {
        // 单次作业：开始时刻落在果园时区的“明天”
        if (!row.job.recurrence) return isTomorrowLocal(Date.parse(row.job.startUtc), Date.now(), tz)
        // 重复系列：按间隔取模，判断明天 00:00（墙钟转 UTC）之后 24h 内是否存在系列起点
        const start = Date.parse(row.job.startUtc)
        const intervalMs = row.job.recurrence.freq === 'weekly'
          ? 7 * row.job.recurrence.interval * 86400000
          : row.job.recurrence.interval * 86400000
        const nowParts = zonedParts(Date.now() + 86400000, tz)
        const tomorrowStartUtc = wallToUtc(nowParts.year, nowParts.month, nowParts.day, 0, 0, tz)
        const offset = tomorrowStartUtc - start
        const until = row.job.recurrence.untilUtc ? Date.parse(row.job.recurrence.untilUtc) : Infinity
        return offset >= 0 && offset % intervalMs === 0 && start + offset <= until
      }
      return true
    })
  }, [effectiveJobs, resMap, tz, typeFilter, plotFilter, onlyTomorrow, onlyRecurring, jobDrafts])

  const exceptions = useMemo(() => effectiveJobs.filter((j) => j.exceptionOf && j.status !== 'cancelled'), [effectiveJobs])
  const cancelled = useMemo(() => effectiveJobs.filter((j) => j.status === 'cancelled'), [effectiveJobs])

  return (
    <div>
      <div className="page-head">
        <h2>📋 周作业计划单</h2>
        <span className="pill ok">锚点周：{dayKey(weekAnchorMs, tz)} 起</span>
        <span className="spacer" />
        <button className="btn primary" onClick={() => openCreate()}>＋ 新建计划作业</button>
      </div>

      <div className="filter-bar" style={{ marginBottom: 14 }}>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          {['全部', '打药', '施肥', '采果', '除草'].map((t) => <option key={t}>{t}</option>)}
        </select>
        <input placeholder="按地块编号筛选" value={plotFilter} onChange={(e) => setPlotFilter(e.target.value)} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13 }}>
          <input type="checkbox" checked={onlyTomorrow} onChange={(e) => setOnlyTomorrow(e.target.checked)} /> 仅看明日到期
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13 }}>
          <input type="checkbox" checked={onlyRecurring} onChange={(e) => setOnlyRecurring(e.target.checked)} /> 仅看重复作业
        </label>
      </div>

      <table className="data-table">
        <thead>
          <tr>
            <th>开始（{tz}）</th>
            <th>地块</th>
            <th>作业类型</th>
            <th>资源</th>
            <th>机手/负责人</th>
            <th>药剂/肥料</th>
            <th>用量</th>
            <th>重复规则</th>
            <th>状态</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ job, resource, anchorDay, isDraft }) => {
            const tomorrow = isTomorrowLocal(Date.parse(job.startUtc), Date.now(), tz)
            return (
              <tr key={job.id} className={tomorrow ? 'tomorrow-row' : ''}>
                <td>
                  {fmtDateTime(Date.parse(job.startUtc), tz)}
                  <div style={{ color: 'var(--gray-500)', fontSize: 11.5 }}>至 {fmtTime(Date.parse(job.endUtc), tz)} ｜ {anchorDay}</div>
                </td>
                <td><b>{job.plotNo}</b></td>
                <td><span className={`pill ${job.taskType === '采果' ? 'team' : 'sprayer'}`}>{job.taskType}</span></td>
                <td>{resource?.name || job.resourceId}<div style={{ fontSize: 11, color: 'var(--gray-500)' }}>{resource?.type === 'team' ? '采果队' : '打药机'}</div></td>
                <td>{job.operator}</td>
                <td>{job.productName}</td>
                <td>{job.dose} {job.doseUnit}</td>
                <td style={{ fontSize: 12 }}>{describeRecurrence(job.recurrence, tz)}</td>
                <td>
                  {isDraft ? <span className="pill soft">本地未保存</span> : <span className="pill ok">已入库</span>}
                  {tomorrow && <div style={{ marginTop: 4 }}><span className="pill soft">明日到期</span></div>}
                  {job.note && <div style={{ fontSize: 11.5, color: 'var(--gray-500)', marginTop: 3 }}>📝 {job.note}</div>}
                </td>
                <td>
                  <button
                    className="btn sm"
                    onClick={() => openEdit({
                      occurrenceId: job.id,
                      jobId: job.id,
                      parentId: job.id,
                      isRecurring: Boolean(job.recurrence),
                      recurrence: job.recurrence,
                      seriesId: job.seriesId,
                      resourceId: job.resourceId,
                      plotNo: job.plotNo,
                      taskType: job.taskType,
                      operator: job.operator,
                      productName: job.productName,
                      dose: job.dose,
                      doseUnit: job.doseUnit,
                      note: job.note,
                      startMs: Date.parse(job.startUtc),
                      endMs: Date.parse(job.endUtc),
                      startUtc: job.startUtc,
                      endUtc: job.endUtc,
                      originalStartUtc: job.startUtc,
                      isException: false
                    })}
                  >编辑</button>
                </td>
              </tr>
            )
          })}
          {rows.length === 0 && (
            <tr><td colSpan={10}><div className="state-box"><div className="big">🍃</div>没有符合筛选条件的计划作业</div></td></tr>
          )}
        </tbody>
      </table>

      {(exceptions.length > 0 || cancelled.length > 0) && (
        <div className="card" style={{ marginTop: 18, padding: '14px 18px' }}>
          <h3 className="section-title" style={{ marginBottom: 10 }}>🔁 重复作业的单次改动记录</h3>
          {exceptions.map((ex) => (
            <div key={ex.id} style={{ fontSize: 12.5, padding: '5px 0', borderBottom: '1px dashed var(--gray-200)' }}>
              例外：系列 {ex.exceptionOf} 的 {dayKey(Date.parse(ex.exceptionOfStartUtc), tz)} 单次改为
              「{ex.taskType} · 地块{ex.plotNo} · {fmtTime(Date.parse(ex.startUtc), tz)}」
            </div>
          ))}
          {cancelled.map((ex) => (
            <div key={ex.id} style={{ fontSize: 12.5, padding: '5px 0', color: 'var(--red-700)' }}>
              取消：系列 {ex.exceptionOf} 的 {dayKey(Date.parse(ex.exceptionOfStartUtc), tz)} 这一次不再执行
            </div>
          ))}
        </div>
      )}

      {editingJob && <JobModal key={editingJob.mode + (editingJob.occurrence?.occurrenceId || 'blank')} />}
    </div>
  )
}
