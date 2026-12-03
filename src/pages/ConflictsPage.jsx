import { useMemo, useState } from 'react'
import { useCalendarStore } from '../store/useCalendarStore.js'
import { fmtDateTime, fmtTime } from '../lib/datetime.js'
import { findLiveConflicts } from '../lib/conflicts.js'

// 冲突处理：硬冲突（同机械同时段两块地）+ 软冲突（同地块并行）
export default function ConflictsPage() {
  const resources = useCalendarStore((s) => s.resources)
  const settings = useCalendarStore((s) => s.settings)
  const settingsDraft = useCalendarStore((s) => s.settingsDraft)
  const jobs = useCalendarStore((s) => s.jobs)
  const jobDrafts = useCalendarStore((s) => s.jobDrafts)
  const weekAnchorMs = useCalendarStore((s) => s.weekAnchorMs)
  const liveDrag = useCalendarStore((s) => s.liveDrag)
  const openEdit = useCalendarStore((s) => s.openEdit)
  const moveOccurrence = useCalendarStore((s) => s.moveOccurrence)
  const reassignOccurrence = useCalendarStore((s) => s.reassignOccurrence)
  const setFailMode = useCalendarStore((s) => s.setFailMode)
  const [severity, setSeverity] = useState('all')

  const tz = settingsDraft?.orchardTimeZone || settings.orchardTimeZone
  const view = useMemo(
    () => useCalendarStore.getState().selectWeekView(),
    [jobs, jobDrafts, resources, weekAnchorMs, settings, settingsDraft, liveDrag]
  )
  const resMap = useMemo(() => new Map(resources.map((r) => [r.id, r])), [resources])

  // 可协调的备选资源：同类型且该时段空闲
  function alternatives(occ) {
    const sameType = resources.filter((r) => r.type === occ.resourceType && r.id !== occ.resourceId)
    return sameType.filter((r) => {
      const probe = { ...occ, resourceId: r.id, occurrenceId: `probe-${r.id}` }
      return findLiveConflicts(probe, view.occurrences).length === 0
    })
  }

  // 顺延建议：在同资源上找该作业之后第一个可用的 30 分钟整点
  function suggestDelay(occ) {
    const duration = occ.endMs - occ.startMs
    const step = 30 * 60000
    let candidate = Math.ceil((occ.startMs + step) / step) * step
    const sameRes = view.occurrences.filter((o) => o.resourceId === occ.resourceId && o.occurrenceId !== occ.occurrenceId)
    for (let i = 0; i < 48; i++) {
      const probe = { ...occ, startMs: candidate, endMs: candidate + duration, occurrenceId: 'probe-delay' }
      const hit = sameRes.some((o) => Math.min(probe.endMs, o.endMs) - Math.max(probe.startMs, o.startMs) > 0)
      if (!hit) return candidate
      candidate += step
    }
    return null
  }

  const groups = view.conflictGroups
    .filter((g) => severity === 'all' || g.severity === severity)
    .sort((a, b) => (a.severity === 'hard' ? -1 : 1) - (b.severity === 'hard' ? -1 : 1) || a.items[0].startMs - b.items[0].startMs)

  const hardCount = view.conflictGroups.filter((g) => g.severity === 'hard').length
  const softCount = view.conflictGroups.filter((g) => g.severity !== 'hard').length

  function occOf(item) {
    return view.occurrences.find((o) => o.occurrenceId === item.occurrenceId)
  }

  return (
    <div>
      <div className="page-head">
        <h2>⚠️ 冲突处理</h2>
        <span className="pill hard">硬冲突 {hardCount}</span>
        <span className="pill soft">软冲突 {softCount}</span>
        <span className="spacer" />
        <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
          <option value="all">全部冲突</option>
          <option value="hard">仅硬冲突（机械占用）</option>
          <option value="soft">仅软冲突（地块并行）</option>
        </select>
      </div>

      <div className="card" style={{ padding: '12px 16px', marginBottom: 16, fontSize: 12.5, color: 'var(--gray-700)', lineHeight: 1.8 }}>
        <b>判定规则：</b>
        ① 同一台打药机/采果队在同一时间段被两块地占用 → <b style={{ color: 'var(--red-700)' }}>硬冲突，日历当场标红</b>；
        ② 同一地块同时段有两项不同资源的作业 → 软冲突，需确认能否同时进场。
        所有协调动作先写入本地草稿，在底部保存栏批量提交，失败条目会注明日期与地块。
      </div>

      {groups.length === 0 && (
        <div className="state-box card">
          <div className="big">✅</div>
          本周视图内没有冲突，资源排期清爽
        </div>
      )}

      {groups.map((g) => (
        <div key={g.key} className={`conflict-card ${g.severity === 'hard' ? '' : 'soft'}`}>
          <div className="cc-reason">
            {g.severity === 'hard' ? '🚜 机械占用冲突' : '🟫 地块并行提醒'}
            {g.resourceName ? ` · ${g.resourceName}` : ''}
            <span style={{ fontWeight: 400, marginLeft: 8 }}>{g.reason}</span>
          </div>
          <div className="cc-items">
            {g.items.map((it) => {
              const occ = occOf(it)
              const alts = occ ? alternatives(occ) : []
              const delay = occ ? suggestDelay(occ) : null
              return (
                <div key={it.occurrenceId} className="cc-item">
                  <div><b>地块 {it.plotNo} · {it.taskType}</b></div>
                  <div>📅 {fmtDateTime(it.startMs, tz)} – {fmtTime(it.endMs, tz)}</div>
                  <div>👤 {it.operator}</div>
                  <div>🧪 {occ?.productName} {occ?.dose}{occ?.doseUnit}</div>
                  {occ?.isRecurring && <div style={{ color: 'var(--green-700)' }}>↻ 重复作业{occ.isException ? '（本次已是单次例外）' : ''}</div>}
                  {occ && (
                    <div className="cc-actions">
                      <button className="btn sm" onClick={() => openEdit(occ)}>打开编辑</button>
                      {alts.length > 0 && (
                        <button
                          className="btn sm primary"
                          title={`改派到空闲的${occ.resourceTypeName}`}
                          onClick={() => {
                            const altResource = alts[0]
                            if (occ.isRecurring && !window.confirm(`这是重复作业。确定把本次改派到「${altResource.name}」吗？\n（仅作用于这一次，生成单次例外）`)) return
                            reassignOccurrence(occ, altResource.id, 'once')
                          }}
                        >
                          改派 → {alts[0].name}
                        </button>
                      )}
                      {delay && (
                        <button
                          className="btn sm"
                          title={`顺延到 ${fmtDateTime(delay, tz)}`}
                          onClick={() => {
                            if (occ.isRecurring && !window.confirm('这是重复作业，顺延仅作用于这一次（生成单次例外）。继续？')) return
                            moveOccurrence(occ, delay, 'once')
                          }}
                        >
                          顺延至 {fmtTime(delay, tz)}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}

      <div className="debug-bar">
        <b>🧪 接口失败演练：</b>
        <button className="btn sm" onClick={async () => { await setFailMode('once', 'batch'); window.alert('已注入故障：下一次批量保存返回 500。\n请到日历制造改动后点击底部“批量保存”，观察重试与本地改动保留。') }}>
          模拟下次批量保存 500
        </button>
        <button className="btn sm" onClick={async () => { await setFailMode('off') }}>关闭故障</button>
        <span>服务端按 X-Request-Seq 幂等：重试同一请求序号不会产生重复作业</span>
      </div>
    </div>
  )
}
