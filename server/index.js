// 本地模拟接口服务：Express + JSON 文件持久化
// 启动：node server/index.js，默认端口 8787
import express from 'express'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { nanoid } from 'nanoid'
import { seedDatabase } from './seed.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_FILE = path.join(__dirname, 'db.json')

// ---------- 持久化 ----------
function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    const db = seedDatabase()
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8')
    return db
  }
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'))
  } catch {
    // db.json 损坏时重新播种，避免服务起不来
    const db = seedDatabase()
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8')
    return db
  }
}

let db = loadDb()
let saveTimer = null
function persist() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8')
  }, 120)
}
function persistNow() {
  clearTimeout(saveTimer)
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8')
}

// ---------- 幂等：按请求序号记录结果，重复提交直接返回上次结果 ----------
const seqCache = new Map() // requestSeq -> response body

// ---------- 可注入失败 ----------
// POST /api/_debug/fail { mode:'once'|'off', batch?:boolean }
// once：下一次写操作（或下一次批量保存）返回 500，用于验证“重试 + 本地改动保留”
let failOnce = false
let failBatchOnce = false

const app = express()
app.use(cors())
app.use(express.json({ limit: '2mb' }))

app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`)
  next()
})

// 资源台账
app.get('/api/resources', (_req, res) => {
  res.json({ data: db.resources })
})

// 待排作业池
app.get('/api/pool-tasks', (_req, res) => {
  res.json({ data: db.poolTasks })
})

// 日历按周增量拉取：传 from/to（ISO），只返回时间窗内的作业定义
// 重复作业返回“规则定义”，由前端在本地展开，减少传输与计算
app.get('/api/jobs', (req, res) => {
  const { from, to } = req.query
  const fromTs = from ? Date.parse(from) : -Infinity
  const toTs = to ? Date.parse(to) : Infinity
  if (Number.isNaN(fromTs) || Number.isNaN(toTs)) {
    return res.status(400).json({ error: { code: 'BAD_RANGE', message: 'from/to 不是合法时间' } })
  }
  // 时间窗判定：作业的任一部分（或重复区间）与窗口相交即返回
  const data = db.jobs.filter((j) => {
    const start = Date.parse(j.startUtc)
    const end = Date.parse(j.endUtc)
    const ruleEnd = j.recurrence?.untilUtc ? Date.parse(j.recurrence.untilUtc) : end
    const winStart = Math.min(start, ruleEnd)
    const winEnd = Math.max(end, ruleEnd)
    return winEnd >= fromTs && winStart <= toTs
  })
  res.json({ data, weekKey: req.query.weekKey || null })
})

// 单条作业（编辑用）
app.get('/api/jobs/:id', (req, res) => {
  const job = db.jobs.find((j) => j.id === req.params.id)
  if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '作业不存在' } })
  res.json({ data: job })
})

function validateJob(p) {
  const errors = []
  if (!p || typeof p !== 'object') errors.push('请求体必须是对象')
  if (p) {
    if (!p.resourceId) errors.push('缺少 resourceId')
    if (!p.plotNo) errors.push('缺少地块编号 plotNo')
    if (!p.taskType) errors.push('缺少作业类型 taskType')
    if (!p.operator) errors.push('缺少机手/负责人 operator')
    if (!p.productName) errors.push('缺少药剂/肥料名 productName')
    const dose = Number(p.dose)
    if (!Number.isFinite(dose) || dose <= 0) errors.push('用量 dose 必须为正数')
    const s = Date.parse(p.startUtc || '')
    const e = Date.parse(p.endUtc || '')
    if (!Number.isFinite(s)) errors.push('startUtc 非法')
    if (!Number.isFinite(e)) errors.push('endUtc 非法')
    if (Number.isFinite(s) && Number.isFinite(e) && e <= s) errors.push('结束时间必须晚于开始时间')
  }
  return errors
}

// 批量保存：upsert / delete 一次提交，带 requestSeq 幂等
app.post('/api/jobs/batch', (req, res) => {
  const requestSeq = req.headers['x-request-seq'] || req.body?.requestSeq
  if (requestSeq && seqCache.has(String(requestSeq))) {
    console.log(`  ↳ 命中幂等缓存 requestSeq=${requestSeq}，直接返回上次结果`)
    return res.json(seqCache.get(String(requestSeq)))
  }

  if (failOnce || failBatchOnce) {
    failOnce = false
    failBatchOnce = false
    persistNow()
    return res.status(500).json({
      error: {
        code: 'SIMULATED_FAILURE',
        message: '模拟接口故障（可在冲突处理页关闭故障后重试，本地未保存改动不会丢失）'
      }
    })
  }

  const { ops = [] } = req.body || {}
  if (!Array.isArray(ops)) {
    return res.status(400).json({ error: { code: 'BAD_OPS', message: 'ops 必须是数组' } })
  }

  const results = []
  const failures = []
  const now = new Date().toISOString()

  for (const op of ops) {
    try {
      if (op.op === 'delete') {
        const idx = db.jobs.findIndex((j) => j.id === op.id)
        if (idx < 0) {
          failures.push({ op, reason: 'NOT_FOUND', message: `作业 ${op.id} 不存在（可能已被删除）` })
          continue
        }
        const [removed] = db.jobs.splice(idx, 1)
        results.push({ id: removed.id, op: 'delete', status: 'ok' })
        continue
      }

      const payload = op.job || {}
      const validationErrors = validateJob(payload)
      if (validationErrors.length) {
        failures.push({
          op,
          reason: 'VALIDATION',
          message: validationErrors.join('；'),
          // 指出是哪天哪条：用开始日期（UTC 日期）+ 地块 + 类型
          day: (payload.startUtc || '').slice(0, 10),
          plotNo: payload.plotNo,
          taskType: payload.taskType
        })
        continue
      }

      if (op.op === 'insert') {
        const job = {
          id: payload.id || `job_${nanoid(10)}`,
          resourceId: payload.resourceId,
          plotNo: String(payload.plotNo),
          taskType: payload.taskType,
          operator: payload.operator,
          productName: payload.productName,
          dose: Number(payload.dose),
          doseUnit: payload.doseUnit || 'L',
          startUtc: payload.startUtc,
          endUtc: payload.endUtc,
          note: payload.note || '',
          seriesId: payload.seriesId || null,
          recurrence: payload.recurrence || null,
          createdAt: now,
          updatedAt: now
        }
        db.jobs.push(job)
        results.push({ id: job.id, op: 'insert', status: 'ok' })
      } else if (op.op === 'update') {
        const idx = db.jobs.findIndex((j) => j.id === payload.id)
        if (idx < 0) {
          failures.push({
            op,
            reason: 'NOT_FOUND',
            message: `作业 ${payload.id} 不存在（可能已被其他端删除）`,
            day: (payload.startUtc || '').slice(0, 10),
            plotNo: payload.plotNo,
            taskType: payload.taskType
          })
          continue
        }
        db.jobs[idx] = { ...db.jobs[idx], ...payload, dose: Number(payload.dose), updatedAt: now }
        results.push({ id: payload.id, op: 'update', status: 'ok' })
      } else {
        failures.push({ op, reason: 'UNKNOWN_OP', message: `未知操作类型 ${op.op}` })
      }
    } catch (err) {
      failures.push({ op, reason: 'INTERNAL', message: String(err?.message || err) })
    }
  }

  persist()
  const body = {
    data: {
      results,
      failures,
      allSuccess: failures.length === 0,
      serverTime: now
    }
  }
  if (requestSeq) seqCache.set(String(requestSeq), body)
  // 部分失败返回 207，前端按 failures 逐条提示；全失败也带结构化信息
  res.status(failures.length ? 207 : 200).json(body)
})

// 待排作业池：创建 / 排期后移除
app.post('/api/pool-tasks', (req, res) => {
  if (failOnce) {
    failOnce = false
    persistNow()
    return res.status(500).json({ error: { code: 'SIMULATED_FAILURE', message: '模拟接口故障' } })
  }
  const t = req.body || {}
  const task = {
    id: `pool_${nanoid(10)}`,
    plotNo: t.plotNo || '',
    taskType: t.taskType || '打药',
    operator: t.operator || '',
    productName: t.productName || '',
    dose: Number(t.dose) || 0,
    doseUnit: t.doseUnit || 'L',
    preferredResourceType: t.preferredResourceType || 'sprayer',
    note: t.note || '',
    createdAt: new Date().toISOString()
  }
  db.poolTasks.push(task)
  persist()
  res.status(201).json({ data: task })
})

app.delete('/api/pool-tasks/:id', (req, res) => {
  const idx = db.poolTasks.findIndex((t) => t.id === req.params.id)
  // 幂等删除：任务不存在（可能已随上次请求删掉）也返回成功，保证重试安全
  if (idx < 0) {
    return res.json({ data: { id: req.params.id, idempotent: true, status: 'already_removed' } })
  }
  const [removed] = db.poolTasks.splice(idx, 1)
  persist()
  res.json({ data: removed })
})

// 时区设置（果园所在时区）
app.get('/api/settings', (_req, res) => {
  res.json({ data: db.settings })
})

app.put('/api/settings', (req, res) => {
  if (failOnce) {
    failOnce = false
    persistNow()
    return res.status(500).json({ error: { code: 'SIMULATED_FAILURE', message: '模拟接口故障' } })
  }
  const next = { ...db.settings, ...(req.body || {}) }
  db.settings = next
  persist()
  res.json({ data: next })
})

// 调试：注入/关闭故障、重置数据
app.post('/api/_debug/fail', (req, res) => {
  const { mode = 'once', target = 'any' } = req.body || {}
  if (mode === 'off') {
    failOnce = false
    failBatchOnce = false
  } else if (target === 'batch') {
    failBatchOnce = true
  } else {
    failOnce = true
  }
  persistNow()
  res.json({ data: { failOnce, failBatchOnce } })
})

app.post('/api/_debug/reset', (_req, res) => {
  db = seedDatabase()
  seqCache.clear()
  failOnce = false
  failBatchOnce = false
  persistNow()
  res.json({ data: { reset: true, jobs: db.jobs.length, resources: db.resources.length } })
})

app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ error: { code: 'INTERNAL', message: String(err?.message || err) } })
})

const PORT = process.env.PORT || 8797
app.listen(PORT, () => {
  console.log(`🌳 果园模拟接口服务已启动: http://localhost:${PORT}`)
  console.log(`   数据库文件: ${DB_FILE}（删除后重启会重新播种演示数据）`)
})
