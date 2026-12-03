import React from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { Segmented, Select, Switch, Tooltip } from 'antd'
import { MoonOutlined, SunOutlined } from '@ant-design/icons'
import { useApp, ROLES } from './store.jsx'
import { BRANDS } from './theme.js'
import Lobby from './pages/Lobby.jsx'
import RoomDetail from './pages/RoomDetail.jsx'
import Matchmaking from './pages/Matchmaking.jsx'
import Records from './pages/Records.jsx'
import Leaderboard from './pages/Leaderboard.jsx'

export default function App() {
  const { theme, setTheme, role, setRole, currentUser } = useApp()

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-logo">
          <span className="logo-dot">⚔</span> 星轨对战大厅
        </div>
        <nav className="app-nav">
          <NavLink to="/" end>大厅</NavLink>
          <NavLink to="/matchmaking">匹配</NavLink>
          <NavLink to="/records">战绩</NavLink>
          <NavLink to="/leaderboard">赛季榜单</NavLink>
        </nav>
        <div className="app-tools">
          <Segmented
            size="small"
            value={role}
            onChange={setRole}
            options={ROLES.map((r) => ({ label: r.name, value: r.key }))}
          />
          <Tooltip title="战队品牌色">
            <Select
              size="small"
              value={theme.brand}
              style={{ width: 96 }}
              onChange={(brand) => setTheme((t) => ({ ...t, brand }))}
              options={Object.entries(BRANDS).map(([k, b]) => ({
                value: k,
                label: (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <i style={{ width: 10, height: 10, borderRadius: 3, background: b.color, display: 'inline-block' }} />
                    {b.name}
                  </span>
                ),
              }))}
            />
          </Tooltip>
          <Switch
            checked={theme.mode === 'dark'}
            checkedChildren={<MoonOutlined />}
            unCheckedChildren={<SunOutlined />}
            onChange={(dark) => setTheme((t) => ({ ...t, mode: dark ? 'dark' : 'light' }))}
          />
          {currentUser && <span style={{ color: 'var(--muted)', fontSize: 13 }}>{currentUser.name} · {currentUser.rank}</span>}
        </div>
      </header>
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Lobby />} />
          <Route path="/rooms/:id" element={<RoomDetail />} />
          <Route path="/matchmaking" element={<Matchmaking />} />
          <Route path="/records" element={<Records />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
        </Routes>
      </main>
    </div>
  )
}
