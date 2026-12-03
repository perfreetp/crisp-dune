import { useMemo, useState } from 'react'
import { useCalendarStore } from '../store/useCalendarStore.js'
import { fmtTime, dayKey } from '../lib/datetime.js'

// 资源台账：地块/打药机/采果队分组展示，附本周占用统计
export default function LedgerPage() {
  const resources = useCalendarStore((s) => s.resources)
  const settings = useCalendarStore((s) => s.settings)
  const settingsDraft = useCalendarStore((s) => s.settingsDraft)
  const jobs = useCalendarStore((s) => s.jobs)
  const jobDrafts = useCalendarStore((s) => s.jobDrafts)
  const weekAnchorMs = useCalendarStore((s) => s.weekAnchorMs)
  const liveDrag = useCalendarStore((s) => s.liveDrag)
  const [q, setQ] = useState('')

  const tz = settingsDraft?.orchardTimeZone || settings.orchardTimeZone
  const view = useMemo(
    () => useCalendarStore.getState().selectWeekView(),
    [jobs, jobDrafts, resources, weekAnchorMs, settings, settingsDraft, liveDrag]
  )

  const stats = useMemo(() => {
    const m = new Map()
    for (const o of view.occurrences) {
      const cur = m.get(o.resourceId) || { count: 0, minutes: 0, conflicts: 0, plots: new Set() }
      cur.count += 1
      cur.minutes += Math.round((o.endMs - o.startMs) / 60000)
      if (o.hasConflict) cur.conflicts += 1
      cur.plots.add(o.plotNo)
      m.set(o.resourceId, cur)
    }
    return m
  }, [view.occurrences])

  const groups = [
    { key: 'plot', title: '地块', icon: '🟫' },
    { key: 'sprayer', title: '打药机', icon: '🚜' },
    { key: 'team', title: '采果队', icon: '🧺' }
  ]

  const filtered = resources.filter((r) => {
    if (!q.trim()) return true
    const text = `${r.name} ${JSON.stringify(r.meta)}`.toLowerCase()
    return text.includes(q.toLowerCase())
  })

  return (
    <div>
      <div className="page-head">
        <h2>🗂️ 资源台账</h2>
        <span className="pill ok">共 {resources.length} 项资源</span>
        <span className="spacer" />
        <input placeholder="搜索资源名称 / 参数" value={q} onChange={(e) => setQ(e.target.value)} style={{ border: '1px solid var(--gray-300)', borderRadius: 8, padding: '7px 11px', minWidth: 220 }} />
      </div>

      {groups.map((g) => {
        const list = filtered.filter((r) => r.type === g.key)
        if (!list.length) return null
        return (
          <section key={g.key} className="ledger-group">
            <h3>{g.icon} {g.title} <span className="count">{list.length} 项</span></h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 60 }}>编号</th>
                  <th>名称</th>
                  <th>参数 / 配置</th>
                  {g.key === 'plot' && <th>作物 / 位置</th>}
                  <th>本周作业次数</th>
                  <th>本周占用时长</th>
                  <th>服务地块</th>
                  <th>冲突</th>
                  <th>本周排期预览</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => {
                  const st = stats.get(r.id)
                  const occs = view.occurrences
                    .filter((o) => o.resourceId === r.id)
                    .sort((a, b) => a.startMs - b.startMs)
                  return (
                    <tr key={r.id}>
                      <td><span className={`pill ${r.type}`}>{r.id.split('-').slice(-1)[0]}</span></td>
                      <td><b>{r.name}</b></td>
                      <td style={{ fontSize: 12.5, color: 'var(--gray-700)' }}>
                        {r.type === 'plot'
                          ? `面积 ${r.meta?.area || '—'}`
                          : r.type === 'sprayer'
                            ? `${r.meta?.model || ''}｜药箱 ${r.meta?.tank || '—'}`
                            : `人数 ${r.meta?.workers || '—'}｜${r.meta?.vehicle || ''}`}
                      </td>
                      {g.key === 'plot' && <td>{r.meta?.crop} ｜ {r.meta?.location}</td>}
                      <td>{st?.count || 0}</td>
                      <td>{st ? `${Math.floor(st.minutes / 60)}h${st.minutes % 60 ? `${st.minutes % 60}m` : ''}` : '—'}</td>
                      <td>{st ? [...st.plots].sort().map((p) => `#${p}`).join(' ') : '—'}</td>
                      <td>{st?.conflicts ? <span className="pill hard">{st.conflicts} 次冲突</span> : <span className="pill ok">无</span>}</td>
                      <td style={{ maxWidth: 320 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          {occs.slice(0, 4).map((o) => (
                            <span key={o.occurrenceId} style={{ fontSize: 11.5, color: o.hasConflict ? 'var(--red-700)' : 'var(--gray-700)' }}>
                              {dayKey(o.startMs, tz).slice(5)} {fmtTime(o.startMs, tz)} 地块{o.plotNo} {o.taskType}
                              {o.hasConflict && ' ⚠'}
                            </span>
                          ))}
                          {occs.length > 4 && <span style={{ fontSize: 11, color: 'var(--gray-500)' }}>…另有 {occs.length - 4} 项，见日历主视图</span>}
                          {!occs.length && <span style={{ fontSize: 11.5, color: 'var(--gray-500)' }}>本周暂无排期</span>}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )
      })}
    </div>
  )
}
