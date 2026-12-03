import React, { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Button, Tag, Timeline, App as AntApp, Popconfirm, Empty } from 'antd'
import { CheckOutlined, CloseOutlined, PlayCircleOutlined, UserAddOutlined } from '@ant-design/icons'
import { api } from '../api.js'
import { subscribe } from '../push.js'
import { useApp } from '../store.jsx'

const EVENT_TEXT = {
  created: '创建房间', applied: '提交申请', approved: '通过申请',
  rejected: '拒绝申请', full: '房间满员', started: '确认开赛', finished: '比赛结束',
}
const STATUS_TEXT = { open: '招募中', full: '已满员', playing: '对战中', finished: '已结束' }

export default function RoomDetail() {
  const { id } = useParams()
  const { roleInfo, currentUser } = useApp()
  const { message } = AntApp.useApp()
  const [data, setData] = useState(null)

  const load = () => api.room(id).then(setData).catch((e) => message.error(e.message))
  useEffect(() => { setData(null); load() }, [id])
  // 推送驱动刷新:申请/审核/开赛都会推 room 事件
  useEffect(() => subscribe('room', (d) => { if (String(d.roomId) === String(id) || d.room?.id === Number(id)) load() }), [id])

  if (!data) return <div className="empty-tip">加载中…</div>
  const { room, applications, events, members } = data
  const pending = applications.filter((a) => a.status === 'pending')
  const canReview = roleInfo.key !== 'player' // 管理员/运营可审核
  const canStart = roleInfo.key === 'ops' || roleInfo.key === 'admin'

  const doApply = async () => {
    try {
      await api.apply(room.id, currentUser.id)
      message.success('申请已提交,等待审核')
    } catch (e) { message.warning(e.message) }
  }
  const doReview = async (appId, action) => {
    await api.review(appId, action, roleInfo.operator)
    message.success(action === 'approve' ? '已通过' : '已拒绝')
  }
  const doStart = async () => {
    try {
      await api.startRoom(room.id, roleInfo.operator || currentUser.name)
      message.success('已开赛,状态推送至所有在线客户端')
    } catch (e) { message.warning(e.message) }
  }

  return (
    <div>
      <div className="page-title">
        {room.title} <Tag color="var(--brand)" style={{ marginLeft: 8 }}>{STATUS_TEXT[room.status]}</Tag>
      </div>
      <div className="detail-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel">
            <h3>对阵信息</h3>
            <div className="vs-row">
              <div className="vs-side">
                <span className="rank-chip">{room.owner_rank}</span>
                <div className="vs-name">{room.owner_name}</div>
                <div style={{ color: 'var(--muted)', fontSize: 12 }}>{room.owner_team} · 房主</div>
              </div>
              <div className="vs-badge">VS</div>
              <div className="vs-side">
                <span className="rank-chip">{room.mode}</span>
                <div className="vs-name">{room.joined}/{room.capacity} 人</div>
                <div style={{ color: 'var(--muted)', fontSize: 12 }}>{room.game} · {room.mode}</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {members.map((m) => <Tag key={m.id}>{m.name} · {m.rank}</Tag>)}
              {members.length === 0 && <span style={{ color: 'var(--muted)', fontSize: 13 }}>暂无已通过审核的成员</span>}
            </div>
            <div style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button type="primary" icon={<UserAddOutlined />} disabled={room.status !== 'open'} onClick={doApply}>
                申请加入
              </Button>
              {canStart && (
                <Popconfirm title="确认开赛?状态将推送给所有在线客户端" onConfirm={doStart}>
                  <Button icon={<PlayCircleOutlined />} disabled={room.status === 'playing' || room.status === 'finished'}>
                    开赛
                  </Button>
                </Popconfirm>
              )}
            </div>
          </div>

          <div className="panel">
            <h3>加入申请 ({pending.length} 待审核)</h3>
            {applications.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无申请" /> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {applications.map((a) => (
                  <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600 }}>{a.player_name}</span>
                    <span className="rank-chip">{a.player_rank}</span>
                    <span style={{ color: 'var(--muted)', fontSize: 12 }}>{a.player_team} · {a.created_at}</span>
                    <span style={{ flex: 1 }} />
                    {a.status === 'pending' ? (
                      canReview ? (
                        <span style={{ display: 'flex', gap: 6 }}>
                          <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => doReview(a.id, 'approve')}>通过</Button>
                          <Button size="small" danger icon={<CloseOutlined />} onClick={() => doReview(a.id, 'reject')}>拒绝</Button>
                        </span>
                      ) : <Tag>待审核</Tag>
                    ) : (
                      <Tag color={a.status === 'approved' ? 'success' : 'error'}>
                        {a.status === 'approved' ? '已通过' : '已拒绝'} · {a.reviewed_by} · {a.reviewed_at}
                      </Tag>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <h3>状态流转(操作人 / 时间)</h3>
          <Timeline
            items={events.map((e) => ({
              color: e.action === 'started' ? 'var(--brand)' : e.action === 'rejected' ? 'red' : 'green',
              children: (
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{EVENT_TEXT[e.action] || e.action}</div>
                  <div style={{ color: 'var(--muted)', fontSize: 12 }}>{e.operator} · {e.created_at}</div>
                </div>
              ),
            }))}
          />
        </div>
      </div>
    </div>
  )
}
