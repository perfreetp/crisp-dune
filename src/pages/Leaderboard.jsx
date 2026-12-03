import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Select, App as AntApp } from 'antd'
import { FixedSizeList } from 'react-window'
import { api } from '../api.js'
import { useApp } from '../store.jsx'

const ROW_H = 44
const PAGE = 50

// 赛季榜单:游标分页 + react-window 虚拟滚动,上千条滚动也流畅
export default function Leaderboard() {
  const { meta } = useApp()
  const { message } = AntApp.useApp()
  const [filters, setFilters] = useState({ region: '', rank: '' })
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [nextCursor, setNextCursor] = useState(null)
  const [loading, setLoading] = useState(false)
  const cursorRef = useRef(null)

  const loadPage = useCallback(async (reset) => {
    if (loading) return
    setLoading(true)
    try {
      const cursor = reset ? 0 : cursorRef.current
      if (!reset && cursor == null) return
      const d = await api.leaderboard({ ...filters, cursor, limit: PAGE })
      setRows((r) => (reset ? d.rows : [...r, ...d.rows]))
      setTotal(d.total)
      cursorRef.current = d.nextCursor
      setNextCursor(d.nextCursor)
    } catch (e) {
      message.error(e.message)
    } finally {
      setLoading(false)
    }
  }, [filters, loading])

  useEffect(() => {
    cursorRef.current = 0
    setRows([])
    loadPage(true)
  }, [filters.region, filters.rank])

  const onScroll = ({ scrollOffset, scrollUpdateWasRequested }) => {
    if (scrollUpdateWasRequested) return
    const listEl = listRef.current
    if (!listEl) return
    const { scrollHeight, clientHeight } = listEl
    if (scrollHeight - scrollOffset - clientHeight < ROW_H * 8 && nextCursor != null && !loading) {
      loadPage(false)
    }
  }
  const listRef = useRef(null)

  const Row = ({ index, style }) => {
    const r = rows[index]
    if (!r) return <div style={style} className="lb-row"><span className="lb-pos">…</span></div>
    const winRate = r.wins + r.losses ? Math.round((r.wins / (r.wins + r.losses)) * 100) : 0
    return (
      <div style={style} className="lb-row">
        <span className={`lb-pos ${r.pos <= 3 ? 'top' : ''}`}>#{r.pos}</span>
        <span className="lb-name">{r.player_name} <span style={{ color: 'var(--muted)', fontSize: 12 }}>{r.team}</span></span>
        <span className="lb-cell hide-sm">{r.region}</span>
        <span className="lb-cell"><span className="rank-chip">{r.rank}</span></span>
        <span className="lb-cell hide-sm">{winRate}% 胜率</span>
        <span className="lb-points">{r.points}</span>
      </div>
    )
  }

  return (
    <div>
      <div className="page-title">赛季榜单 · {meta?.season}</div>
      <div className="filter-bar">
        <Select allowClear placeholder="赛区" style={{ width: 120 }}
          value={filters.region || undefined}
          onChange={(v) => setFilters((f) => ({ ...f, region: v || '' }))}
          options={(meta?.regions || []).map((r) => ({ value: r, label: r }))} />
        <Select allowClear placeholder="段位" style={{ width: 120 }}
          value={filters.rank || undefined}
          onChange={(v) => setFilters((f) => ({ ...f, rank: v || '' }))}
          options={(meta?.ranks || []).map((r) => ({ value: r, label: r }))} />
        <span style={{ color: 'var(--muted)', fontSize: 13 }}>
          共 {total} 条,已加载 {rows.length} 条{loading ? ' · 加载中…' : ''}
        </span>
      </div>

      <div className="lb-wrap">
        <div className="lb-row lb-head" style={{ height: 36, display: 'flex', alignItems: 'center' }}>
          <span className="lb-pos">名次</span>
          <span className="lb-name">选手 / 战队</span>
          <span className="lb-cell hide-sm">赛区</span>
          <span className="lb-cell">段位</span>
          <span className="lb-cell hide-sm">胜率</span>
          <span className="lb-points">积分</span>
        </div>
        <FixedSizeList
          height={560}
          itemCount={rows.length + (nextCursor != null ? 1 : 0)}
          itemSize={ROW_H}
          width="100%"
          onScroll={onScroll}
          outerRef={listRef}
        >
          {Row}
        </FixedSizeList>
      </div>
    </div>
  )
}
