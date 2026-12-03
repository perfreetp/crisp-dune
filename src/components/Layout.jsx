import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMemo } from 'react'
import { useCalendarStore } from '../store/useCalendarStore.js'
import SaveBar from './SaveBar.jsx'

const NAV = [
  { to: '/calendar', label: '日历主视图', icon: '📅' },
  { to: '/plan', label: '作业计划单', icon: '📋' },
  { to: '/ledger', label: '资源台账', icon: '🗂️' },
  { to: '/conflicts', label: '冲突处理', icon: '⚠️' }
]

export default function Layout() {
  const settings = useCalendarStore((s) => s.settings)
  const settingsDraft = useCalendarStore((s) => s.settingsDraft)
  const setTimezone = useCalendarStore((s) => s.setTimezone)
  const tz = settingsDraft?.orchardTimeZone || settings.orchardTimeZone
  const loc = useLocation()
  // 角标用冲突数：从稳定的原始 state 派生，避免在 selector 中反复构造新对象
  const jobs = useCalendarStore((s) => s.jobs)
  const jobDrafts = useCalendarStore((s) => s.jobDrafts)
  const resources = useCalendarStore((s) => s.resources)
  const weekAnchorMs = useCalendarStore((s) => s.weekAnchorMs)
  const conflictCount = useMemo(() => {
    if (loc.pathname === '/conflicts' || !resources.length) return 0
    try {
      return useCalendarStore.getState().selectWeekView().conflictGroups.filter((g) => g.severity !== 'soft').length
    } catch {
      return 0
    }
    // jobs/jobDrafts/周锚点/资源变化时重算
  }, [jobs, jobDrafts, resources, weekAnchorMs, loc.pathname, settingsDraft, settings])

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo">🍊</span>
          <div>
            <h1>果园农事资源日历</h1>
            <p>地块 · 打药机 · 采果队 协同排期</p>
          </div>
        </div>
        <nav className="mainnav">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) => `navitem ${isActive ? 'active' : ''}`}
            >
              <span className="navicon">{n.icon}</span>
              <span>{n.label}</span>
              {n.to === '/conflicts' && conflictCount > 0 && (
                <span className="nav-badge">{conflictCount}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="tz-switcher">
          <label htmlFor="tz-select">果园时区</label>
          <select
            id="tz-select"
            value={tz}
            onChange={(e) => setTimezone(e.target.value)}
          >
            {['Asia/Shanghai', 'Asia/Urumqi', 'Asia/Tokyo', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Dubai', 'Europe/London', 'UTC', 'Australia/Sydney', 'America/Los_Angeles', 'America/New_York'].map((z) => (
              <option key={z} value={z}>{z}</option>
            ))}
          </select>
          {settingsDraft && <span className="tz-dirty" title="时区改动尚未保存">● 未保存</span>}
        </div>
      </header>

      <main className="page-body">
        <Outlet />
      </main>

      <SaveBar />
    </div>
  )
}
