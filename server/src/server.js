// 配方试制交付系统 —— 本地模拟接口服务
// Node + Express + node:sqlite；同时托管前端构建产物（dist / dist-baseline）
import express from 'express'
import cors from 'cors'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, initSchema, nowIso, nextSeqId } from './db.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const WEB_DIR = join(__dirname, '..', '..', 'web')
const DIST_DIR = join(WEB_DIR, 'dist')
const BASELINE_DIR = join(WEB_DIR, 'dist-baseline')
const PORT = process.env.PORT || 3001

initSchema()

// 首次启动自动播种
if (db.prepare('SELECT COUNT(*) AS n FROM formulas').get().n === 0) {
  console.log('[server] 数据库为空，自动执行种子脚本 ...')
  await import('./seed.js')
}

const app = express()
app.use(cors())
app.use(express.json({ limit: '2mb' }))

// ---------- 模拟网络延迟（可通过 MOCK_DELAY_MS 调整；设为 0 关闭） ----------
const BASE_DELAY = Number(process.env.MOCK_DELAY_MS ?? 260)
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || BASE_DELAY === 0) return next()
  const jitter = Math.round(Math.random() * 320)
  setTimeout(next, BASE_DELAY + jitter)
})

// ---------- 工具 ----------
function paginate(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1)
  const pageSize = Math.min(100, Math.max(1, parseInt(query.pageSize, 10) || 20))
  return { page, pageSize, offset: (page - 1) * pageSize }
}

function ok(res, data) { res.json(data) }
function fail(res, status, error, detail) { res.status(status).json({ error, detail }) }

function getUser(req) {
  const id = req.header('x-user-id')
  if (!id) return null
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null
}

const ING_COLORS = ['#0e7a5f', '#2563eb', '#b45309', '#be123c', '#7c3aed', '#0891b2', '#ca8a04', '#15803d']

function svgThumb(kind, id) {
  let label = '研'
  let color = ING_COLORS[0]
  let sub = 'FORMULA'
  if (kind === 'ingredient') {
    const row = db.prepare('SELECT name,color,category FROM ingredients WHERE id=?').get(id)
    if (row) { label = row.name.slice(0, 1); color = row.color || ING_COLORS[0]; sub = row.category || '原料' }
  } else {
    const row = db.prepare('SELECT name,category FROM formulas WHERE id=?').get(id)
    if (row) { label = row.name.slice(0, 1); color = ING_COLORS[Number(String(id).replace(/\D/g, '').slice(-1)) % ING_COLORS.length]; sub = row.category || '配方' }
  }
  const c2 = shade(color, -28)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="${c2}"/>
  </linearGradient>
  <pattern id="p" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
    <rect width="22" height="22" fill="none"/><circle cx="4" cy="4" r="1.6" fill="#ffffff" opacity="0.18"/>
  </pattern></defs>
  <rect width="320" height="200" rx="18" fill="url(#g)"/>
  <rect width="320" height="200" rx="18" fill="url(#p)"/>
  <circle cx="268" cy="40" r="46" fill="#ffffff" opacity="0.10"/>
  <circle cx="24" cy="186" r="58" fill="#000000" opacity="0.10"/>
  <text x="160" y="118" text-anchor="middle" font-family="'PingFang SC','Microsoft YaHei',sans-serif" font-size="86" font-weight="700" fill="#ffffff" opacity="0.96">${escapeXml(label)}</text>
  <text x="160" y="166" text-anchor="middle" font-family="'PingFang SC','Microsoft YaHei',sans-serif" font-size="19" font-weight="500" fill="#ffffff" opacity="0.88" letter-spacing="6">${escapeXml(sub)}</text>
</svg>`
  return svg
}
function shade(hex, amt) {
  const m = /^#?([a-f\d]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  let r = (n >> 16) + amt, g = ((n >> 8) & 0xff) + amt, b = (n & 0xff) + amt
  r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b))
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`
}
function escapeXml(s) { return String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c])) }

// ---------- 健康检查 / 元数据 / 总览 ----------
app.get('/api/health', (req, res) => ok(res, { ok: true, time: nowIso(), service: 'recipe-delivery-mock' }))

app.get('/api/meta', (req, res) => {
  const users = db.prepare('SELECT id,name,role,org,title,color FROM users ORDER BY role, id').all()
  const categories = db.prepare('SELECT DISTINCT category FROM formulas ORDER BY category').all().map((r) => r.category)
  ok(res, { users, categories, roles: ['rd', 'qc', 'customer'] })
})

app.get('/api/stats/overview', (req, res) => {
  const one = (sql, ...p) => db.prepare(sql).get(...p).n
  const data = {
    formulaTotal: one('SELECT COUNT(*) n FROM formulas'),
    draftCount: one("SELECT COUNT(*) n FROM formulas WHERE status='draft'"),
    pendingQcCount: one("SELECT COUNT(*) n FROM formulas WHERE status='pending_qc'"),
    rejectedCount: one("SELECT COUNT(*) n FROM formulas WHERE status='rejected'"),
    approvedCount: one("SELECT COUNT(*) n FROM formulas WHERE status='approved'"),
    deliveryTotal: one('SELECT COUNT(*) n FROM deliveries'),
    pendingConfirmCount: one("SELECT COUNT(*) n FROM deliveries WHERE status='pending_confirm'"),
    confirmedCount: one("SELECT COUNT(*) n FROM deliveries WHERE status='confirmed'"),
    ingredientTotal: one('SELECT COUNT(*) n FROM ingredients'),
    qcRejectRate: 0,
  }
  const rejectEvents = one("SELECT COUNT(*) n FROM events WHERE entity_type='formula' AND action='reject'")
  const reviewEvents = one("SELECT COUNT(*) n FROM events WHERE entity_type='formula' AND action IN ('approve','reject')")
  data.qcRejectRate = reviewEvents ? Math.round((rejectEvents / reviewEvents) * 100) : 0
  data.recentEvents = db.prepare(`
    SELECT e.* FROM events e ORDER BY e.id DESC LIMIT 10
  `).all()
  data.categoryDist = db.prepare('SELECT category, COUNT(*) n FROM formulas GROUP BY category ORDER BY n DESC').all()
  ok(res, data)
})

// ---------- 原料库（分页 + 搜索） ----------
app.get('/api/ingredients', (req, res) => {
  const { page, pageSize, offset } = paginate(req.query)
  const q = `%${(req.query.q || '').trim()}%`
  const cat = req.query.category || ''
  const where = ['(name LIKE ? OR supplier LIKE ? OR category LIKE ?)']
  const params = [q, q, q]
  if (cat) { where.push('category = ?'); params.push(cat) }
  const whereSql = where.join(' AND ')
  const total = db.prepare(`SELECT COUNT(*) n FROM ingredients WHERE ${whereSql}`).get(...params).n
  const items = db.prepare(`
    SELECT id,name,category,supplier,unit,color,note FROM ingredients
    WHERE ${whereSql} ORDER BY category, id LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset)
  ok(res, { items, total, page, pageSize, hasMore: offset + items.length < total })
})

// ---------- 配方单列表（分页 + 过滤 + 搜索） ----------
app.get('/api/formulas', (req, res) => {
  const { page, pageSize, offset } = paginate(req.query)
  const q = `%${(req.query.q || '').trim()}%`
  const where = ['(f.name LIKE ? OR f.code LIKE ? OR f.summary LIKE ?)']
  const params = [q, q, q]
  if (req.query.status) {
    const statuses = String(req.query.status).split(',').map((s) => s.trim()).filter(Boolean)
    if (statuses.length === 1) { where.push('f.status = ?'); params.push(statuses[0]) }
    else if (statuses.length > 1) { where.push(`f.status IN (${statuses.map(() => '?').join(',')})`); params.push(...statuses) }
  }
  if (req.query.category) { where.push('f.category = ?'); params.push(req.query.category) }
  if (req.query.creatorId) { where.push('f.creator_id = ?'); params.push(req.query.creatorId) }
  const whereSql = where.join(' AND ')
  const total = db.prepare(`SELECT COUNT(*) n FROM formulas f WHERE ${whereSql}`).get(...params).n
  const items = db.prepare(`
    SELECT f.id,f.code,f.name,f.category,f.product_type,f.spec,f.batch_size_kg,f.status,f.version,
           f.creator_id,f.creator_name,f.created_at,f.updated_at,f.submitted_at,f.approved_at,
           (SELECT COUNT(*) FROM formula_ingredients fi WHERE fi.formula_id=f.id) AS ingredient_count,
           (SELECT color FROM formula_ingredients fi WHERE fi.formula_id=f.id ORDER BY fi.sort_order LIMIT 1) AS thumb_color
    FROM formulas f WHERE ${whereSql}
    ORDER BY f.updated_at DESC, f.id DESC LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset)
  ok(res, { items, total, page, pageSize, hasMore: offset + items.length < total })
})

// ---------- 配方详情（含配料 / 工艺 / 轨迹） ----------
function getFormulaDetail(id, viewer) {
  const f = db.prepare('SELECT * FROM formulas WHERE id=?').get(id)
  if (!f) return null
  const ingredients = db.prepare(`
    SELECT fi.*, ing.category AS ingredient_category
    FROM formula_ingredients fi
    LEFT JOIN ingredients ing ON ing.id = fi.ingredient_id
    WHERE fi.formula_id=? ORDER BY fi.sort_order, fi.id
  `).all(id)
  const steps = db.prepare('SELECT * FROM process_steps WHERE formula_id=? ORDER BY step_no, id').all(id)
  const events = db.prepare("SELECT * FROM events WHERE entity_type='formula' AND entity_id=? ORDER BY id ASC").all(id)
  const delivery = db.prepare('SELECT id,code,status,customer_name FROM deliveries WHERE formula_id=? ORDER BY id DESC LIMIT 1').get(id)
  // 客户角色：脱敏内部配方比例与工艺参数
  const confidential = viewer && viewer.role === 'customer'
  return {
    ...f,
    ingredients: confidential ? ingredients.map(({ name, color, sort_order, ingredient_category }) => ({ name, color, sort_order, ingredient_category, ratio: null, amount_g: null })) : ingredients,
    steps: confidential ? [] : steps,
    events: confidential ? events.filter((e) => ['create', 'approve'].includes(e.action)).map((e) => ({ ...e, reason: '' })) : events,
    delivery: delivery || null,
    confidential: !!confidential,
  }
}

app.get('/api/formulas/:id', (req, res) => {
  const detail = getFormulaDetail(req.params.id, getUser(req))
  if (!detail) return fail(res, 404, '配方单不存在')
  ok(res, detail)
})

// ---------- 新建 / 编辑配方 ----------
function normalizePayload(body) {
  const name = String(body.name || '').trim()
  if (!name) throw new Error('配方名称不能为空')
  const ingredients = Array.isArray(body.ingredients) ? body.ingredients : []
  if (ingredients.length < 2) throw new Error('至少需要 2 种原料')
  const ratioSum = ingredients.reduce((s, i) => s + Number(i.ratio || 0), 0)
  if (Math.abs(ratioSum - 100) > 0.5) throw new Error(`原料配比之和必须为 100%（当前 ${ratioSum.toFixed(1)}%）`)
  const steps = Array.isArray(body.steps) ? body.steps.filter((s) => String(s.name || '').trim()) : []
  if (steps.length < 1) throw new Error('至少需要 1 道工艺工序')
  return { name, ingredients, steps }
}

app.post('/api/formulas', (req, res) => {
  let payload
  try { payload = normalizePayload(req.body) } catch (e) { return fail(res, 400, e.message) }
  const actor = getUser(req) || db.prepare("SELECT * FROM users WHERE id='u-rd-01'").get()
  const id = nextSeqId('formulas', 'f-')
  const seq = Number(id.match(/(\d+)$/)[1])
  const code = `RF-2026-${String(1000 + seq).padStart(4, '0')}`
  const ts = nowIso()
  const batchKg = Number(req.body.batchSizeKg) || 20
  const tx = db.prepare(`
    INSERT INTO formulas (id,code,name,category,product_type,spec,batch_size_kg,summary,status,version,
      creator_id,creator_name,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?, 'draft',1,?,?,?,?)
  `)
  tx.run(id, code, payload.name, String(req.body.category || '新式茶饮'), String(req.body.productType || '饮料'),
    String(req.body.spec || ''), batchKg, String(req.body.summary || ''), actor.id, actor.name, ts, ts)
  const insIng = db.prepare('INSERT INTO formula_ingredients (formula_id,ingredient_id,name,ratio,amount_g,color,sort_order,note) VALUES (?,?,?,?,?,?,?,?)')
  payload.ingredients.forEach((ing, i) => {
    const ratio = Math.round(Number(ing.ratio) * 10) / 10
    const meta = ing.ingredientId ? db.prepare('SELECT color FROM ingredients WHERE id=?').get(ing.ingredientId) : null
    insIng.run(id, ing.ingredientId || null, String(ing.name).trim(), ratio,
      Math.round((ratio / 100) * batchKg * 1000), meta?.color || ING_COLORS[i % ING_COLORS.length], i, String(ing.note || ''))
  })
  const insStep = db.prepare('INSERT INTO process_steps (formula_id,step_no,name,temperature,duration,speed,pressure,method,note) VALUES (?,?,?,?,?,?,?,?,?)')
  payload.steps.forEach((s, i) => {
    insStep.run(id, i + 1, String(s.name).trim(), String(s.temperature || ''), String(s.duration || ''),
      String(s.speed || ''), String(s.pressure || ''), String(s.method || ''), String(s.note || ''))
  })
  db.prepare(`INSERT INTO events (entity_type,entity_id,action,from_status,to_status,actor_id,actor_name,actor_role,reason,created_at)
    VALUES ('formula',?,'create','','draft',?,?, 'rd','',?)`).run(id, actor.id, actor.name, ts)
  res.status(201).json(getFormulaDetail(id, getUser(req)))
})

app.put('/api/formulas/:id', (req, res) => {
  const f = db.prepare('SELECT * FROM formulas WHERE id=?').get(req.params.id)
  if (!f) return fail(res, 404, '配方单不存在')
  if (!['draft', 'rejected'].includes(f.status)) return fail(res, 409, '当前状态不可编辑（仅草稿/已退回可修改）')
  let payload
  try { payload = normalizePayload(req.body) } catch (e) { return fail(res, 400, e.message) }
  const actor = getUser(req) || db.prepare("SELECT * FROM users WHERE id='u-rd-01'").get()
  const ts = nowIso()
  const batchKg = Number(req.body.batchSizeKg) || f.batch_size_kg
  db.prepare(`UPDATE formulas SET name=?,category=?,product_type=?,spec=?,batch_size_kg=?,summary=?,version=version+1,updated_at=? WHERE id=?`)
    .run(payload.name, String(req.body.category || f.category), String(req.body.productType || f.product_type),
      String(req.body.spec || f.spec), batchKg, String(req.body.summary || f.summary), ts, f.id)
  db.prepare('DELETE FROM formula_ingredients WHERE formula_id=?').run(f.id)
  db.prepare('DELETE FROM process_steps WHERE formula_id=?').run(f.id)
  const insIng = db.prepare('INSERT INTO formula_ingredients (formula_id,ingredient_id,name,ratio,amount_g,color,sort_order,note) VALUES (?,?,?,?,?,?,?,?)')
  payload.ingredients.forEach((ing, i) => {
    const ratio = Math.round(Number(ing.ratio) * 10) / 10
    const meta = ing.ingredientId ? db.prepare('SELECT color FROM ingredients WHERE id=?').get(ing.ingredientId) : null
    insIng.run(f.id, ing.ingredientId || null, String(ing.name).trim(), ratio,
      Math.round((ratio / 100) * batchKg * 1000), meta?.color || ING_COLORS[i % ING_COLORS.length], i, String(ing.note || ''))
  })
  const insStep = db.prepare('INSERT INTO process_steps (formula_id,step_no,name,temperature,duration,speed,pressure,method,note) VALUES (?,?,?,?,?,?,?,?,?)')
  payload.steps.forEach((s, i) => {
    insStep.run(f.id, i + 1, String(s.name).trim(), String(s.temperature || ''), String(s.duration || ''),
      String(s.speed || ''), String(s.pressure || ''), String(s.method || ''), String(s.note || ''))
  })
  db.prepare(`INSERT INTO events (entity_type,entity_id,action,from_status,to_status,actor_id,actor_name,actor_role,reason,created_at)
    VALUES ('formula',?,'save',?, ?,?,?, 'rd','保存并更新配方内容',?)`).run(f.id, f.status, f.status, actor.id, actor.name, ts)
  ok(res, getFormulaDetail(f.id, getUser(req)))
})

// ---------- 提交品控 ----------
app.post('/api/formulas/:id/submit', (req, res) => {
  const f = db.prepare('SELECT * FROM formulas WHERE id=?').get(req.params.id)
  if (!f) return fail(res, 404, '配方单不存在')
  if (!['draft', 'rejected'].includes(f.status)) return fail(res, 409, '当前状态不可提交')
  const actor = getUser(req) || db.prepare("SELECT * FROM users WHERE id='u-rd-01'").get()
  const ts = nowIso()
  const action = f.status === 'rejected' ? 'resubmit' : 'submit'
  db.prepare("UPDATE formulas SET status='pending_qc', submitted_at=?, updated_at=? WHERE id=?").run(ts, ts, f.id)
  db.prepare(`INSERT INTO events (entity_type,entity_id,action,from_status,to_status,actor_id,actor_name,actor_role,reason,created_at)
    VALUES ('formula',?,?,?, 'pending_qc',?,?, 'rd',?,?)`).run(
    f.id, action, f.status, actor.id, actor.name,
    f.status === 'rejected' ? '已按品控退回意见修订，提请复审。' : '配方配比与工艺参数填写完成，提交品控审核。', ts)
  ok(res, getFormulaDetail(f.id, getUser(req)))
})

// ---------- 品控审核（通过 / 退回必须写原因） ----------
function createDeliveryForFormula(f, qc, customerId, note, ts) {
  const did = nextSeqId('deliveries', 'd-')
  const dseq = Number(did.match(/(\d+)$/)[1])
  const dcode = `DL-2026-${String(2000 + dseq).padStart(4, '0')}`
  const cust = db.prepare("SELECT * FROM users WHERE id=? AND role='customer'").get(customerId || 'u-cust-01')
  const quality = [
    { name: '感官评分', value: '8.6', standard: '≥ 8.0' },
    { name: '可溶性固形物 °Brix', value: '10.8', standard: '10–12' },
    { name: '菌落总数 CFU/g', value: '6200', standard: '≤ 30000' },
    { name: '稳定性验证', value: '21 天 @4℃', standard: '无分层沉淀' },
  ]
  db.prepare(`INSERT INTO deliveries (id,code,formula_id,formula_code,formula_name,category,customer_id,customer_name,customer_org,
      contact,spec,trial_batch,sample_count,quality_summary,quality_json,status,created_at,issued_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending_confirm', ?,?)`).run(
    did, dcode, f.id, f.code, f.name, f.category, cust.id, cust.name, cust.org,
    `${cust.name}（${cust.title}）`, f.spec, `TB-${String(2026000 + dseq).padStart(7, '0')}`, '中试样品 6 箱 × 12 件',
    '三轮小试与中试样品检测合格，感官/理化/微生物均符合交付规格。', JSON.stringify(quality),
    f.created_at, ts)
  db.prepare(`INSERT INTO events (entity_type,entity_id,action,from_status,to_status,actor_id,actor_name,actor_role,reason,created_at)
    VALUES ('delivery',?,'create','','pending_confirm',?,?, 'qc',?,?)`).run(
    did, qc.id, qc.name, note || '配方审核通过，自动生成交付单并推送客户确认。', ts)
  return { id: did, code: dcode }
}

app.post('/api/formulas/:id/review', (req, res) => {
  const f = db.prepare('SELECT * FROM formulas WHERE id=?').get(req.params.id)
  if (!f) return fail(res, 404, '配方单不存在')
  if (f.status !== 'pending_qc') return fail(res, 409, '该配方不在待审核状态')
  const reviewer = getUser(req) || db.prepare("SELECT * FROM users WHERE id='u-qc-01'").get()
  if (reviewer.role !== 'qc') return fail(res, 403, '仅品控角色可执行审核')
  const decision = req.body.decision
  const reason = String(req.body.reason || '').trim()
  const ts = nowIso()
  if (decision === 'reject') {
    if (reason.length < 5) return fail(res, 400, '退回必须填写审核原因（至少 5 个字），并将记录时间与审核人')
    db.prepare("UPDATE formulas SET status='rejected', updated_at=? WHERE id=?").run(ts, f.id)
    db.prepare(`INSERT INTO events (entity_type,entity_id,action,from_status,to_status,actor_id,actor_name,actor_role,reason,created_at)
      VALUES ('formula',?,'reject','pending_qc','rejected',?,?, 'qc',?,?)`).run(f.id, reviewer.id, reviewer.name, reason, ts)
    return ok(res, getFormulaDetail(f.id, getUser(req)))
  }
  if (decision === 'approve') {
    db.prepare("UPDATE formulas SET status='approved', approved_at=?, updated_at=? WHERE id=?").run(ts, ts, f.id)
    db.prepare(`INSERT INTO events (entity_type,entity_id,action,from_status,to_status,actor_id,actor_name,actor_role,reason,created_at)
      VALUES ('formula',?,'approve','pending_qc','approved',?,?, 'qc',?,?)`).run(
      f.id, reviewer.id, reviewer.name, reason || '审核通过，同意生成交付单。', ts)
    const delivery = createDeliveryForFormula(f, reviewer, req.body.customerId, reason, ts)
    return ok(res, { ...getFormulaDetail(f.id, getUser(req)), deliveryCreated: delivery })
  }
  fail(res, 400, 'decision 必须为 approve 或 reject')
})

// ---------- 交付记录列表 ----------
app.get('/api/deliveries', (req, res) => {
  const { page, pageSize, offset } = paginate(req.query)
  const q = `%${(req.query.q || '').trim()}%`
  const where = ['(d.code LIKE ? OR d.formula_name LIKE ? OR d.formula_code LIKE ? OR d.customer_name LIKE ?)']
  const params = [q, q, q, q]
  if (req.query.status) { where.push('d.status = ?'); params.push(req.query.status) }
  if (req.query.customerId) { where.push('d.customer_id = ?'); params.push(req.query.customerId) }
  const viewer = getUser(req)
  if (viewer && viewer.role === 'customer') { where.push('d.customer_id = ?'); params.push(viewer.id) }
  const whereSql = where.join(' AND ')
  const total = db.prepare(`SELECT COUNT(*) n FROM deliveries d WHERE ${whereSql}`).get(...params).n
  const items = db.prepare(`
    SELECT d.id,d.code,d.formula_id,d.formula_code,d.formula_name,d.category,d.customer_id,d.customer_name,d.customer_org,
           d.spec,d.trial_batch,d.sample_count,d.status,d.created_at,d.issued_at,d.confirmed_at,d.confirmer_name,
           (SELECT color FROM formula_ingredients fi WHERE fi.formula_id=d.formula_id ORDER BY fi.sort_order LIMIT 1) AS thumb_color
    FROM deliveries d WHERE ${whereSql}
    ORDER BY d.issued_at DESC, d.id DESC LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset)
  ok(res, { items, total, page, pageSize, hasMore: offset + items.length < total })
})

// ---------- 交付单详情（含完整状态轨迹） ----------
app.get('/api/deliveries/:id', (req, res) => {
  const d = db.prepare('SELECT * FROM deliveries WHERE id=?').get(req.params.id)
  if (!d) return fail(res, 404, '交付单不存在')
  const viewer = getUser(req)
  if (viewer && viewer.role === 'customer' && d.customer_id !== viewer.id) {
    return fail(res, 403, '无权查看该交付单')
  }
  d.quality = JSON.parse(d.quality_json || '[]')
  const formula = getFormulaDetail(d.formula_id, viewer)
  const deliveryEvents = db.prepare("SELECT * FROM events WHERE entity_type='delivery' AND entity_id=? ORDER BY id ASC").all(d.id)
  // 轨迹：交付单视角下合并配方审核轨迹；客户只看交付节点与脱敏后的通过节点
  let timeline
  if (viewer && viewer.role === 'customer') {
    timeline = [
      ...deliveryEvents,
      ...(formula?.events || []).filter((e) => e.action === 'approve'),
    ].sort((a, b) => a.id - b.id)
  } else {
    const formulaEvents = db.prepare("SELECT * FROM events WHERE entity_type='formula' AND entity_id=? ORDER BY id ASC").all(d.formula_id)
    timeline = [...formulaEvents.map((e) => ({ ...e, entity_type: 'formula', entity_id: d.id })), ...deliveryEvents]
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id - b.id)
  }
  ok(res, { delivery: d, formula, timeline })
})

// ---------- 客户确认 ----------
app.post('/api/deliveries/:id/confirm', (req, res) => {
  const d = db.prepare('SELECT * FROM deliveries WHERE id=?').get(req.params.id)
  if (!d) return fail(res, 404, '交付单不存在')
  if (d.status === 'confirmed') return fail(res, 409, '该交付单已确认')
  const customer = getUser(req) || db.prepare("SELECT * FROM users WHERE id='u-cust-01'").get()
  if (customer.role !== 'customer') return fail(res, 403, '仅客户角色可确认交付单')
  if (d.customer_id !== customer.id) return fail(res, 403, '只能确认本客户名下的交付单')
  const note = String(req.body.note || '').trim() || '样品与资料核对无误，确认交付。'
  const ts = nowIso()
  db.prepare("UPDATE deliveries SET status='confirmed', confirmed_at=?, confirm_note=?, confirmer_name=? WHERE id=?")
    .run(ts, note, customer.name, d.id)
  db.prepare(`INSERT INTO events (entity_type,entity_id,action,from_status,to_status,actor_id,actor_name,actor_role,reason,created_at)
    VALUES ('delivery',?,'confirm','pending_confirm','confirmed',?,?, 'customer',?,?)`).run(d.id, customer.id, customer.name, note, ts)
  ok(res, { ok: true, confirmedAt: ts })
})

// ---------- 本地 SVG 缩略图 / 原料图（进入视口才由前端加载） ----------
app.get('/api/assets/thumb/:kind/:id.svg', (req, res) => {
  const kind = req.params.kind === 'ingredient' ? 'ingredient' : 'formula'
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.send(svgThumb(kind, req.params.id))
})

// ---------- 前端构建产物托管 ----------
if (existsSync(BASELINE_DIR)) {
  app.use('/baseline', express.static(BASELINE_DIR))
  app.get(/^\/baseline(\/.*)?$/, (req, res) => res.sendFile(join(BASELINE_DIR, 'baseline.html')))
}
if (existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR))
  // SPA 回退（非 /api、非静态资源）
  app.get(/^\/(?!api\/).*/, (req, res, next) => {
    if (req.path.startsWith('/assets/') || req.path.includes('.')) return next()
    res.sendFile(join(DIST_DIR, 'index.html'))
  })
} else {
  app.get('/', (req, res) => res.status(200).send('<h1>API 服务已启动</h1><p>前端尚未构建：请在 web 目录执行 npm run build，或使用 npm run dev 启动 Vite。</p>'))
}

// 统一错误处理
app.use((err, req, res, next) => {
  console.error('[server] error:', err)
  if (res.headersSent) return next(err)
  res.status(500).json({ error: '服务器内部错误', detail: String(err.message || err) })
})

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[server] 配方交付模拟 API: http://127.0.0.1:${PORT}`)
  console.log(`[server] 健康检查: http://127.0.0.1:${PORT}/api/health`)
  if (existsSync(DIST_DIR)) console.log(`[server] 前端产物: ${DIST_DIR}`)
})
