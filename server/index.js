import express from 'express'
import { db, GAMES, MODES, RANKS, REGIONS, SEASON, logEvent } from './db.js'
import { seedIfEmpty } from './seed.js'

seedIfEmpty()

const app = express()
app.use(express.json())
const PORT = process.env.PORT || 3001

/* ---------------- SSE 推送中心(本地模拟推送,非轮询) ---------------- */
const sseClients = new Set()
function push(event, data) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const res of sseClients) { try { res.write(frame) } catch { /* 客户端断开 */ } }
}
app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.write(`event: hello\ndata: {"ok":true}\n\n`)
  sseClients.add(res)
  req.on('close', () => sseClients.delete(res))
})
setInterval(() => push('ping', { t: Date.now() }), 25000) // 保活

/* ---------------- 元数据 ---------------- */
app.get('/api/meta', (req, res) => {
  res.json({
    games: GAMES, modes: MODES, ranks: RANKS, regions: REGIONS, season: SEASON,
    currentUser: db.prepare('SELECT * FROM players WHERE id=1').get(),
  })
})

/* ---------------- 大厅房间 ---------------- */
app.get('/api/rooms', (req, res) => {
  const { game, mode, status } = req.query
  const cond = [], args = []
  if (game) { cond.push('r.game=?'); args.push(game) }
  if (mode) { cond.push('r.mode=?'); args.push(mode) }
  if (status) { cond.push('r.status=?'); args.push(status) }
  const where = cond.length ? 'WHERE ' + cond.join(' AND ') : ''
  const rows = db.prepare(`
    SELECT r.*, p.name AS owner_name, p.team AS owner_team
    FROM rooms r JOIN players p ON p.id = r.owner_id
    ${where} ORDER BY r.id DESC`).all(...args)
  res.json(rows)
})

app.get('/api/rooms/:id', (req, res) => {
  const room = db.prepare(`
    SELECT r.*, p.name AS owner_name, p.team AS owner_team, p.points AS owner_points
    FROM rooms r JOIN players p ON p.id = r.owner_id WHERE r.id=?`).get(req.params.id)
  if (!room) return res.status(404).json({ error: '房间不存在' })
  const applications = db.prepare(`
    SELECT a.*, p.name AS player_name, p.rank AS player_rank, p.team AS player_team
    FROM applications a JOIN players p ON p.id = a.player_id
    WHERE a.room_id=? ORDER BY a.id DESC`).all(room.id)
  const events = db.prepare('SELECT * FROM room_events WHERE room_id=? ORDER BY id DESC').all(room.id)
  const members = db.prepare(`
    SELECT p.id, p.name, p.rank, p.team FROM applications a JOIN players p ON p.id=a.player_id
    WHERE a.room_id=? AND a.status='approved'`).all(room.id)
  res.json({ room, applications, events, members })
})

app.post('/api/rooms', (req, res) => {
  const { title, game, mode, ownerId } = req.body || {}
  const owner = db.prepare('SELECT * FROM players WHERE id=?').get(ownerId || 1)
  if (!title || !GAMES.includes(game) || !MODES.includes(mode)) return res.status(400).json({ error: '参数不完整' })
  const capacity = mode === '1v1' ? 2 : mode === '3v3' ? 6 : 10
  const r = db.prepare('INSERT INTO rooms (title,game,mode,owner_id,owner_rank,capacity,joined) VALUES (?,?,?,?,?,1)')
    .run(title, game, mode, owner.id, owner.rank, capacity)
  const roomId = Number(r.lastInsertRowid)
  logEvent(roomId, 'created', owner.name, '创建了房间')
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(roomId)
  push('room', { type: 'created', room })
  res.status(201).json(room)
})

/* ---------------- 加入申请 / 审核 / 开赛 ---------------- */
app.post('/api/rooms/:id/apply', (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(req.params.id)
  if (!room) return res.status(404).json({ error: '房间不存在' })
  if (room.status !== 'open') return res.status(409).json({ error: '房间当前不可申请' })
  const playerId = req.body?.playerId || 1
  const dup = db.prepare("SELECT id FROM applications WHERE room_id=? AND player_id=? AND status='pending'").get(room.id, playerId)
  if (dup) return res.status(409).json({ error: '已有待审核的申请' })
  const r = db.prepare('INSERT INTO applications (room_id,player_id) VALUES (?,?)').run(room.id, playerId)
  const player = db.prepare('SELECT * FROM players WHERE id=?').get(playerId)
  logEvent(room.id, 'applied', player.name, '提交了加入申请')
  const appRow = db.prepare('SELECT * FROM applications WHERE id=?').get(r.lastInsertRowid)
  push('room', { type: 'applied', roomId: room.id, application: appRow })
  res.status(201).json(appRow)
})

app.post('/api/applications/:id/review', (req, res) => {
  const { action, operator } = req.body || {} // action: approve | reject
  const appRow = db.prepare('SELECT * FROM applications WHERE id=?').get(req.params.id)
  if (!appRow) return res.status(404).json({ error: '申请不存在' })
  if (appRow.status !== 'pending') return res.status(409).json({ error: '该申请已审核' })
  const op = operator || '战队管理员·临渊'
  const status = action === 'approve' ? 'approved' : 'rejected'
  db.prepare("UPDATE applications SET status=?, reviewed_by=?, reviewed_at=datetime('now','localtime') WHERE id=?")
    .run(status, op, appRow.id)
  logEvent(appRow.room_id, status, op, status === 'approved' ? '通过了加入申请' : '拒绝了加入申请')

  let room = db.prepare('SELECT * FROM rooms WHERE id=?').get(appRow.room_id)
  if (status === 'approved') {
    const joined = Math.min(room.capacity, room.joined + 1)
    const newStatus = joined >= room.capacity ? 'full' : room.status
    db.prepare('UPDATE rooms SET joined=?, status=? WHERE id=?').run(joined, newStatus, room.id)
    room = db.prepare('SELECT * FROM rooms WHERE id=?').get(room.id)
    if (newStatus === 'full') logEvent(room.id, 'full', '系统', '房间人数已满')
  }
  push('room', { type: 'reviewed', roomId: room.id, applicationId: appRow.id, status, room })
  res.json({ application: db.prepare('SELECT * FROM applications WHERE id=?').get(appRow.id), room })
})

app.post('/api/rooms/:id/start', (req, res) => {
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(req.params.id)
  if (!room) return res.status(404).json({ error: '房间不存在' })
  if (room.status === 'playing' || room.status === 'finished') return res.status(409).json({ error: '比赛已开始或结束' })
  const op = req.body?.operator || '平台运营·照野'
  db.prepare("UPDATE rooms SET status='playing' WHERE id=?").run(room.id)
  logEvent(room.id, 'started', op, '确认开赛')
  push('room', { type: 'started', roomId: room.id })
  res.json(db.prepare('SELECT * FROM rooms WHERE id=?').get(room.id))
})

/* ---------------- 匹配(模拟匹配池 + SSE 推送状态推进) ---------------- */
const queues = new Map() // key -> { game, mode, size, need, timer, matchId }
const QUEUE_NEED = 10

function queueKey(game, mode) { return `${game}::${mode}` }

function broadcastQueue(key) {
  const q = queues.get(key)
  if (!q) return
  const etaSec = Math.max(3, (q.need - q.size) * 4)
  push('queue', { key, game: q.game, mode: q.mode, size: q.size, need: q.need, etaSec, status: 'queuing' })
}

function startQueueSimulation(key) {
  const q = queues.get(key)
  q.timer = setInterval(() => {
    q.size = Math.min(q.need, q.size + 1 + Math.floor(Math.random() * 2))
    if (q.size >= q.need) {
      clearInterval(q.timer)
      // 人满:落库生成比赛,推送 matched -> playing
      const r = db.prepare('INSERT INTO matches (queue_key,game,mode,status) VALUES (?,?,?,?)').run(key, q.game, q.mode, 'playing')
      q.matchId = Number(r.lastInsertRowid)
      push('queue', { key, game: q.game, mode: q.mode, size: q.size, need: q.need, etaSec: 0, status: 'matched', matchId: q.matchId })
      setTimeout(() => {
        push('queue', { key, game: q.game, mode: q.mode, size: q.size, need: q.need, etaSec: 0, status: 'playing', matchId: q.matchId })
        // 模拟比赛结束并结算当前玩家战绩
        setTimeout(() => finishMatch(key), 12000)
      }, 4000)
    } else {
      broadcastQueue(key)
    }
  }, 1500)
}

function finishMatch(key) {
  const q = queues.get(key)
  if (!q) return
  clearInterval(q.timer)
  queues.delete(key)
  db.prepare("UPDATE matches SET status='finished' WHERE id=?").run(q.matchId)
  // 给当前玩家结算一场战绩
  const me = db.prepare('SELECT * FROM players WHERE id=1').get()
  const win = Math.random() > 0.45
  const streak = win ? (me.streak > 0 ? me.streak + 1 : 1) : (me.streak < 0 ? me.streak - 1 : -1)
  const delta = win ? 24 : -16
  const after = me.points + delta
  db.prepare('UPDATE players SET points=?, streak=?, wins=wins+?, losses=losses+? WHERE id=1')
    .run(after, streak, win ? 1 : 0, win ? 0 : 1)
  db.prepare('INSERT INTO match_records (player_id,game,mode,result,streak_after,points_delta,points_after) VALUES (?,?,?,?,?,?,?)')
    .run(1, q.game, q.mode, win ? 'win' : 'loss', streak, delta, after)
  push('queue', { key, game: q.game, mode: q.mode, status: 'finished', matchId: q.matchId, result: win ? 'win' : 'loss', pointsDelta: delta })
  push('record', { type: 'new', playerId: 1 })
}

app.post('/api/matchmaking/join', (req, res) => {
  const { game, mode } = req.body || {}
  if (!GAMES.includes(game) || !MODES.includes(mode)) return res.status(400).json({ error: '请选择游戏和模式' })
  const key = queueKey(game, mode)
  let q = queues.get(key)
  if (!q) {
    q = { game, mode, size: 0, need: QUEUE_NEED, timer: null, matchId: null }
    queues.set(key, q)
    startQueueSimulation(key)
  }
  q.size = Math.min(q.need, q.size + 1)
  broadcastQueue(key)
  const etaSec = Math.max(3, (q.need - q.size) * 4)
  res.json({ key, game, mode, size: q.size, need: q.need, etaSec, status: 'queuing' })
})

app.post('/api/matchmaking/leave', (req, res) => {
  const key = queueKey(req.body?.game, req.body?.mode)
  const q = queues.get(key)
  if (q && q.size > 0) { q.size -= 1; broadcastQueue(key) }
  res.json({ ok: true })
})

/* ---------------- 战绩 ---------------- */
app.get('/api/players/:id/records', (req, res) => {
  const rows = db.prepare('SELECT * FROM match_records WHERE player_id=? ORDER BY id DESC LIMIT 50').all(req.params.id)
  const me = db.prepare('SELECT * FROM players WHERE id=?').get(req.params.id)
  res.json({ player: me, records: rows })
})

/* ---------------- 赛季榜单(游标分页,支持上千条滚动加载) ---------------- */
app.get('/api/leaderboard', (req, res) => {
  const { season = SEASON, region, rank, cursor = '0' } = req.query
  const limit = Math.min(100, Number(req.query.limit) || 50)
  const cond = ['season=?'], args = [season]
  if (region) { cond.push('region=?'); args.push(region) }
  if (rank) { cond.push('rank=?'); args.push(rank) }
  const where = 'WHERE ' + cond.join(' AND ')
  const total = db.prepare(`SELECT COUNT(*) AS c FROM season_records ${where}`).get(...args).c
  const rows = db.prepare(`
    SELECT * FROM (SELECT *, ROW_NUMBER() OVER (ORDER BY points DESC, wins DESC) AS pos FROM season_records ${where})
    WHERE pos > ? ORDER BY pos LIMIT ?`).all(...args, Number(cursor), limit)
  const nextCursor = rows.length ? rows[rows.length - 1].pos : null
  res.json({ total, rows, nextCursor: rows.length === limit ? nextCursor : null })
})

app.listen(PORT, () => console.log(`[server] 模拟接口服务已启动: http://localhost:${PORT} (SSE: /api/events)`))
