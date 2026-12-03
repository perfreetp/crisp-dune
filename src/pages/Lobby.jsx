import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Modal, Form, Input, Select, App as AntApp } from 'antd'
import { PlusOutlined, TeamOutlined } from '@ant-design/icons'
import { api } from '../api.js'
import { subscribe } from '../push.js'
import { useApp } from '../store.jsx'

const STATUS_TEXT = { open: '招募中', full: '已满员', playing: '对战中', finished: '已结束' }

export function RoomCard({ room, onClick }) {
  return (
    <div className="room-card" onClick={onClick}>
      <div className="room-title">{room.title}</div>
      <div className="room-tags">
        <span className="rank-chip">{room.game}</span>
        <span className="rank-chip">{room.mode}</span>
        <span className={`status-chip status-${room.status}`}>{STATUS_TEXT[room.status]}</span>
      </div>
      <div className="room-owner">
        <TeamOutlined /> {room.owner_name} · {room.owner_team}
      </div>
      <div className="room-foot">
        <span className="rank-chip">房主段位 {room.owner_rank}</span>
        <span className="member-bar">
          <span className="member-dots">
            {Array.from({ length: room.capacity }).map((_, i) => (
              <i key={i} className={i < room.joined ? 'on' : ''} />
            ))}
          </span>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{room.joined}/{room.capacity}</span>
        </span>
      </div>
    </div>
  )
}

export default function Lobby() {
  const { meta, currentUser } = useApp()
  const { message } = AntApp.useApp()
  const nav = useNavigate()
  const [filters, setFilters] = useState({ game: '', mode: '' })
  const [rooms, setRooms] = useState([])
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm()

  const load = () => api.rooms(filters).then(setRooms).catch((e) => message.error(e.message))
  useEffect(() => { load() }, [filters.game, filters.mode])

  // 推送:房间创建/审核/开赛时实时刷新大厅,不轮询
  useEffect(() => subscribe('room', () => load()), [filters])

  const create = async () => {
    const values = await form.validateFields()
    const room = await api.createRoom({ ...values, ownerId: currentUser.id })
    message.success('房间已创建')
    setOpen(false)
    nav(`/rooms/${room.id}`)
  }

  return (
    <div>
      <div className="page-title">对战大厅</div>
      <div className="filter-bar">
        <Select
          allowClear placeholder="游戏" style={{ width: 140 }}
          value={filters.game || undefined}
          onChange={(v) => setFilters((f) => ({ ...f, game: v || '' }))}
          options={(meta?.games || []).map((g) => ({ value: g, label: g }))}
        />
        <Select
          allowClear placeholder="模式" style={{ width: 120 }}
          value={filters.mode || undefined}
          onChange={(v) => setFilters((f) => ({ ...f, mode: v || '' }))}
          options={(meta?.modes || []).map((m) => ({ value: m, label: m }))}
        />
        <span style={{ color: 'var(--muted)', fontSize: 13 }}>共 {rooms.length} 个房间</span>
        <span className="spacer" />
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>创建房间</Button>
      </div>

      {rooms.length === 0 ? (
        <div className="empty-tip">暂无符合条件的房间,换一个筛选条件试试</div>
      ) : (
        <div className="room-grid">
          {rooms.map((r) => <RoomCard key={r.id} room={r} onClick={() => nav(`/rooms/${r.id}`)} />)}
        </div>
      )}

      <Modal title="创建房间" open={open} onOk={create} onCancel={() => setOpen(false)} okText="创建" cancelText="取消">
        <Form form={form} layout="vertical" initialValues={{ game: meta?.games?.[0], mode: meta?.modes?.[0] }}>
          <Form.Item name="title" label="房间标题" rules={[{ required: true, message: '请输入标题' }]}>
            <Input placeholder="例如:上分车队来人" maxLength={30} />
          </Form.Item>
          <Form.Item name="game" label="游戏" rules={[{ required: true }]}>
            <Select options={(meta?.games || []).map((g) => ({ value: g, label: g }))} />
          </Form.Item>
          <Form.Item name="mode" label="模式" rules={[{ required: true }]}>
            <Select options={(meta?.modes || []).map((m) => ({ value: m, label: m }))} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
