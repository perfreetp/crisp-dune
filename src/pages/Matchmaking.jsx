import React, { useEffect, useRef, useState } from 'react'
import { Button, Select, Steps, App as AntApp } from 'antd'
import { api } from '../api.js'
import { subscribe } from '../push.js'
import { useApp } from '../store.jsx'

// 匹配等待页:状态完全由 SSE 推送驱动(queuing -> matched -> playing -> finished)
export default function Matchmaking() {
  const { meta } = useApp()
  const { message } = AntApp.useApp()
  const [game, setGame] = useState()
  const [mode, setMode] = useState()
  const [state, setState] = useState(null) // { status, size, need, etaSec, result, pointsDelta }
  const keyRef = useRef(null)

  useEffect(() => {
    if (meta && !game) { setGame(meta.games[0]); setMode(meta.modes[0]) }
  }, [meta])

  useEffect(() => subscribe('queue', (d) => {
    if (!keyRef.current || d.key !== keyRef.current) return
    setState(d)
    if (d.status === 'matched') message.success('匹配成功,正在进入对战!')
    if (d.status === 'finished') {
      message.info(`比赛结束:${d.result === 'win' ? '胜利' : '惜败'} (积分 ${d.pointsDelta > 0 ? '+' : ''}${d.pointsDelta})`)
    }
  }), [])

  const join = async () => {
    const d = await api.joinQueue(game, mode)
    keyRef.current = d.key
    setState(d)
  }
  const leave = async () => {
    if (keyRef.current) await api.leaveQueue(game, mode)
    keyRef.current = null
    setState(null)
  }
  const reset = () => { keyRef.current = null; setState(null) }

  const step = !state ? 0 : state.status === 'queuing' ? 1 : state.status === 'matched' ? 2 : 3
  const inQueue = state && (state.status === 'queuing' || state.status === 'matched' || state.status === 'playing')

  return (
    <div className="match-wrap">
      <div className="page-title" style={{ textAlign: 'center' }}>快速匹配</div>
      <Steps
        size="small"
        current={step}
        items={[{ title: '选择模式' }, { title: '排队中' }, { title: '匹配成功' }, { title: '对战中' }]}
      />

      {!state && (
        <div style={{ marginTop: 32, display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Select value={game} onChange={setGame} style={{ width: 140 }}
            options={(meta?.games || []).map((g) => ({ value: g, label: g }))} />
          <Select value={mode} onChange={setMode} style={{ width: 110 }}
            options={(meta?.modes || []).map((m) => ({ value: m, label: m }))} />
          <Button type="primary" size="large" onClick={join}>开始匹配</Button>
        </div>
      )}

      {state && (
        <>
          <div className={`match-ring ${state.status === 'queuing' ? 'pulse' : ''}`}>
            <div className="num">{state.size}<span style={{ fontSize: 16, color: 'var(--muted)' }}>/{state.need}</span></div>
            <div className="label">
              {state.status === 'queuing' && '排队人数'}
              {state.status === 'matched' && '匹配成功'}
              {state.status === 'playing' && '对战中'}
              {state.status === 'finished' && '已结束'}
            </div>
          </div>
          <div className="match-stats">
            <div className="match-stat">
              <div className="v">{state.etaSec ?? 0}s</div>
              <div className="k">预计等待时长</div>
            </div>
            <div className="match-stat">
              <div className="v">{state.game}</div>
              <div className="k">游戏</div>
            </div>
            <div className="match-stat">
              <div className="v">{state.mode}</div>
              <div className="k">模式</div>
            </div>
          </div>
          {state.status === 'finished' && (
            <div style={{ marginBottom: 16, fontSize: 16 }}>
              {state.result === 'win' ? '🏆 胜利' : '💪 惜败'}
              <span style={{ color: state.pointsDelta > 0 ? 'var(--win)' : 'var(--lose)', marginLeft: 8, fontWeight: 700 }}>
                {state.pointsDelta > 0 ? '+' : ''}{state.pointsDelta} 积分
              </span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            {state.status === 'queuing' && <Button danger onClick={leave}>取消排队</Button>}
            {state.status === 'finished' && <Button type="primary" onClick={reset}>再来一局</Button>}
            {inQueue && state.status !== 'queuing' && <span style={{ color: 'var(--muted)', fontSize: 13 }}>状态由服务端推送实时推进…</span>}
          </div>
        </>
      )}
    </div>
  )
}
