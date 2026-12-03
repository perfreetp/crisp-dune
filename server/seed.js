import { db, GAMES, MODES, RANKS, REGIONS, SEASON, logEvent } from './db.js'

const SURNAMES = '夜风雷云星月寒烈岚霜晨暮凌霄墨青'
const GIVEN = ['之翼', '无痕', '斩月', '听潮', '破晓', '逐浪', '惊鸿', '孤鸿', '揽星', '踏雪', '问天', '拾光', '临渊', '栖迟', '照野', '扶苏']
const TEAMS = ['苍穹战队', '破晓电竞', '星轨俱乐部', '凌云阁', '赤霄军', '听潮坞', '北冥公会', '南屿联队', '惊雷堂', '逐日者']

function pick(arr, i) { return arr[i % arr.length] }
// 确定性伪随机,保证每次全新初始化得到同一批数据
let s = 42
function rand() { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff }
function ri(n) { return Math.floor(rand() * n) }

export function seedIfEmpty() {
  const has = db.prepare('SELECT COUNT(*) AS c FROM players').get().c
  if (has > 0) return false

  const insPlayer = db.prepare('INSERT INTO players (id,name,team,rank,region,points,wins,losses,streak) VALUES (?,?,?,?,?,?,?,?,?)')
  const insRoom = db.prepare('INSERT INTO rooms (title,game,mode,owner_id,owner_rank,capacity,joined,status,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
  const insApp = db.prepare('INSERT INTO applications (room_id,player_id,status,created_at,reviewed_by,reviewed_at) VALUES (?,?,?,?,?,?)')
  const insRec = db.prepare('INSERT INTO match_records (player_id,game,mode,result,streak_after,points_delta,points_after,created_at) VALUES (?,?,?,?,?,?,?,?)')
  const insSeason = db.prepare('INSERT INTO season_records (season,player_name,team,region,rank,points,wins,losses) VALUES (?,?,?,?,?,?,?,?)')

  db.exec('BEGIN')
  try {
    // 200 名玩家,id=1 为当前登录玩家
    for (let i = 1; i <= 200; i++) {
      const name = i === 1 ? '揽星' : pick(SURNAMES, ri(SURNAMES.length)) + pick(GIVEN, ri(GIVEN.length)) + (ri(3) === 0 ? String(ri(99)) : '')
      const rank = pick(RANKS, Math.min(RANKS.length - 1, Math.floor(Math.pow(rand(), 1.4) * RANKS.length)))
      const wins = ri(120), losses = ri(100)
      insPlayer.run(i, name, pick(TEAMS, ri(TEAMS.length)), rank, pick(REGIONS, ri(REGIONS.length)),
        800 + ri(2400), wins, losses, ri(9) - 3)
    }

    // 40 个大厅房间
    const roomTitles = ['上分车队来人', '训练赛约战', '娱乐局随便玩', '冲榜高强度', '新队磨合局', '周末杯预选', '战队考核局', '友谊第一局']
    for (let i = 0; i < 40; i++) {
      const ownerId = 1 + ri(200)
      const owner = db.prepare('SELECT * FROM players WHERE id=?').get(ownerId)
      const mode = pick(MODES, ri(MODES.length))
      const capacity = mode === '1v1' ? 2 : mode === '3v3' ? 6 : 10
      const joined = 1 + ri(capacity)
      const status = joined >= capacity ? 'full' : (ri(10) === 0 ? 'playing' : 'open')
      const createdAt = `2026-12-0${1 + ri(4)} ${String(8 + ri(14)).padStart(2, '0')}:${String(ri(60)).padStart(2, '0')}:00`
      const r = insRoom.run(`${pick(roomTitles, ri(roomTitles.length))} · ${owner.team}`, pick(GAMES, ri(GAMES.length)),
        mode, ownerId, owner.rank, capacity, joined, status, createdAt)
      const roomId = Number(r.lastInsertRowid)
      logEvent(roomId, 'created', owner.name, '创建了房间')
      // 每房 0~4 条申请,部分已审核
      const appCount = ri(5)
      for (let a = 0; a < appCount; a++) {
        const pid = 1 + ri(200)
        const st = pick(['pending', 'pending', 'approved', 'rejected'], ri(4))
        const reviewed = st === 'pending' ? [null, null] : ['战队管理员·临渊', `2026-12-0${1 + ri(4)} ${10 + ri(12)}:${String(ri(60)).padStart(2, '0')}:00`]
        insApp.run(roomId, pid, st, `2026-12-0${1 + ri(4)} 0${9 + ri(9)}:${String(ri(60)).padStart(2, '0')}:00`, reviewed[0], reviewed[1])
        logEvent(roomId, st === 'pending' ? 'applied' : st, reviewed[0] || db.prepare('SELECT name FROM players WHERE id=?').get(pid).name,
          st === 'pending' ? '提交了加入申请' : st === 'approved' ? '通过了加入申请' : '拒绝了加入申请')
      }
      if (status === 'playing') logEvent(roomId, 'started', '平台运营·照野', '房间人满,确认开赛')
    }

    // 当前玩家(id=1)的对战战绩 40 条
    let pts = 1500, streak = 0
    for (let i = 0; i < 40; i++) {
      const win = rand() > 0.42
      streak = win ? (streak > 0 ? streak + 1 : 1) : (streak < 0 ? streak - 1 : -1)
      const delta = win ? 18 + ri(20) : -(12 + ri(16))
      pts += delta
      insRec.run(1, pick(GAMES, ri(GAMES.length)), pick(MODES, ri(MODES.length)), win ? 'win' : 'loss',
        streak, delta, pts, `2026-11-${String(1 + ri(29)).padStart(2, '0')} ${String(ri(24)).padStart(2, '0')}:${String(ri(60)).padStart(2, '0')}:00`)
    }

    // 赛季榜单:三个赛季 x 上千条
    const seasons = ['2026 秋季赛', '2026 夏季赛', '2026 春季赛']
    for (const season of seasons) {
      const n = season === SEASON ? 1600 : 900
      for (let i = 0; i < n; i++) {
        const rank = pick(RANKS, Math.min(RANKS.length - 1, Math.floor(Math.pow(rand(), 1.3) * RANKS.length)))
        const wins = ri(200), losses = ri(180)
        insSeason.run(season,
          pick(SURNAMES, ri(SURNAMES.length)) + pick(GIVEN, ri(GIVEN.length)) + '_' + i,
          pick(TEAMS, ri(TEAMS.length)), pick(REGIONS, ri(REGIONS.length)), rank,
          600 + ri(3000), wins, losses)
      }
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  console.log('[seed] 初始化完成:200 玩家 / 40 房间 / 40 战绩 / 3400 赛季记录')
  return true
}

// 直接运行:node server/seed.js
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const done = seedIfEmpty()
  console.log(done ? '[seed] 已写入种子数据' : '[seed] 数据库非空,跳过')
}
