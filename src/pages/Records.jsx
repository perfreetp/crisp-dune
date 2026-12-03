import React, { useEffect, useRef, useState } from 'react'
import { Button, Modal, Statistic, App as AntApp } from 'antd'
import { ShareAltOutlined } from '@ant-design/icons'
import html2canvas from 'html2canvas'
import { api } from '../api.js'
import { subscribe } from '../push.js'
import { useApp } from '../store.jsx'

function RecordCard({ rec, innerRef }) {
  const win = rec.result === 'win'
  return (
    <div className={`record-card ${win ? '' : 'loss'}`} ref={innerRef}>
      <div className="rc-head">
        <div>
          <div className="rc-result">{win ? '胜利' : '失败'}</div>
          <div className="rc-meta">{rec.game} · {rec.mode} · {rec.created_at}</div>
        </div>
        <div style={{ fontSize: 28 }}>{win ? '🏆' : '💔'}</div>
      </div>
      <div className="rc-stats">
        <div className="rc-stat">
          <div className="v">{rec.streak_after > 0 ? `${rec.streak_after} 连胜` : `${-rec.streak_after} 连败`}</div>
          <div className="k">当前连胜</div>
        </div>
        <div className="rc-stat">
          <div className="v">{rec.points_delta > 0 ? '+' : ''}{rec.points_delta}</div>
          <div className="k">积分变化</div>
        </div>
        <div className="rc-stat">
          <div className="v">{rec.points_after}</div>
          <div className="k">赛后积分</div>
        </div>
      </div>
      <div className="rc-bg">{win ? 'WIN' : 'GG'}</div>
    </div>
  )
}

export default function Records() {
  const { currentUser } = useApp()
  const { message } = AntApp.useApp()
  const [data, setData] = useState(null)
  const [shareImg, setShareImg] = useState(null)
  const sharingRef = useRef(null)

  const load = () => currentUser && api.records(currentUser.id).then(setData).catch((e) => message.error(e.message))
  useEffect(() => { load() }, [currentUser])
  // 推送:匹配结算后自动生成新战绩
  useEffect(() => subscribe('record', () => load()), [currentUser])

  const share = async () => {
    if (!sharingRef.current) return
    const canvas = await html2canvas(sharingRef.current, { backgroundColor: null, scale: 2 })
    setShareImg(canvas.toDataURL('image/png'))
  }

  if (!data) return <div className="empty-tip">加载中…</div>
  const { player, records } = data
  const latest = records[0]

  return (
    <div>
      <div className="page-title">我的战绩</div>
      <div className="panel" style={{ marginBottom: 16, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
        <Statistic title="当前积分" value={player.points} />
        <Statistic title="胜场" value={player.wins} />
        <Statistic title="负场" value={player.losses} />
        <Statistic
          title="当前连胜"
          value={player.streak > 0 ? player.streak : 0}
          suffix="场"
          valueStyle={{ color: 'var(--brand)' }}
        />
        <span style={{ flex: 1 }} />
        <Button type="primary" icon={<ShareAltOutlined />} onClick={share} disabled={!latest}>
          分享最新战绩
        </Button>
      </div>

      {/* 隐藏渲染一份用于生成分享图 */}
      <div style={{ position: 'fixed', left: -9999, top: 0, width: 420 }}>
        {latest && (
          <div ref={sharingRef} style={{ padding: 12, background: 'var(--bg)' }}>
            <RecordCard rec={latest} />
            <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 12, marginTop: 8 }}>
              {player.name} · {player.team} · 来自星轨对战大厅
            </div>
          </div>
        )}
      </div>

      <div className="record-grid">
        {records.map((r) => <RecordCard key={r.id} rec={r} />)}
      </div>

      <Modal title="分享战绩" open={!!shareImg} footer={null} onCancel={() => setShareImg(null)}>
        <div className="share-preview">
          {shareImg && <img src={shareImg} alt="战绩分享图" />}
        </div>
        <div style={{ textAlign: 'center', marginTop: 12 }}>
          <a href={shareImg} download="战绩.png">
            <Button type="primary">保存图片</Button>
          </a>
        </div>
      </Modal>
    </div>
  )
}
