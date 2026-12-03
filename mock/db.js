/**
 * 本地模拟服务 —— 内存数据层
 * 生成约 6 万条改造项，预置若干历史变更单（含已通过/已退回），
 * 支持分页拉取、提交逐条校验、复核确认/退回、概览统计。
 */
import {
  BUILDINGS,
  UNITS_PER_BUILDING,
  RENOVATION_TYPES,
  ITEM_STATUSES,
  validateCell,
  serverBusinessCheck,
  isoNow,
} from '../shared/schema.js'

const TOTAL_ITEMS = 61280
const PAGE_DEFAULT = 500

/* ---------- 可复现的伪随机（保证每次启动数据一致） ---------- */
function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261204)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const int = (min, max) => min + Math.floor(rand() * (max - min + 1))

const SPEC_TEMPLATES = {
  外立面改造: ['真石漆立面翻新 {n}㎡', '外墙保温及粉刷 {n}㎡', '楼道立面整治 {n}㎡', '空调机位规整+立面刷漆 {n}㎡'],
  管网更新: ['雨污分流管网更换 DN{n} {m}m', '供水管网更新 PE{n} {m}m', '排水立管更换 {m}m', '化粪池清掏及管网修复 {m}m'],
  道路铺装: ['透水砖铺装 {n}㎡', '沥青路面铣刨重铺 {n}㎡', '小区道路硬化 {n}㎡', '路缘石更换 {m}m'],
  景观绿化: ['绿化提升及补植 {n}㎡', '口袋花园营造 {n}㎡', '行道树补植 {n}株', '草坪更新 {n}㎡'],
  照明提升: ['LED 庭院灯更换 {n}套', '楼道感应灯改造 {n}盏', '太阳能路灯增设 {n}盏'],
  加装电梯: ['既有住宅加装电梯 {n}部', '电梯井道及连廊 {n}处', '无障碍电梯加装 {n}部'],
  消防设施改造: ['消防栓更新 {n}套', '消防通道整治及标线 {n}m', '烟感及报警系统改造 {n}点'],
  充电桩建设: ['电动汽车充电桩 {n}台', '非机动车充电棚 {n}处', '充电桩配电增容 {n}项'],
}

function pad(n, len = 2) {
  return String(n).padStart(len, '0')
}

function randomDate() {
  // 计划开工日集中在 2026-01 ~ 2027-06
  const start = new Date(Date.UTC(2026, 0, 5)).getTime()
  const end = new Date(Date.UTC(2027, 5, 28)).getTime()
  const d = new Date(start + rand() * (end - start))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

function buildItems() {
  const items = []
  let seq = 0
  for (let b = 1; b <= BUILDINGS.length; b++) {
    const building = `${b}栋`
    const unitCount = UNITS_PER_BUILDING[b - 1]
    // 每栋楼按单元铺若干改造项，总量凑到 TOTAL_ITEMS
    const perBuilding = Math.round(TOTAL_ITEMS / BUILDINGS.length)
    const extra = b <= TOTAL_ITEMS % BUILDINGS.length ? 1 : 0
    const count = perBuilding + extra
    for (let i = 0; i < count; i++) {
      seq++
      const unit = `${int(1, unitCount)}单元`
      const type = pick(RENOVATION_TYPES)
      const tpl = pick(SPEC_TEMPLATES[type])
      const spec = tpl.replace('{n}', int(20, 900)).replace('{m}', int(30, 600))
      // 预算按类型给量级
      const baseByType = {
        外立面改造: [80000, 680000],
        管网更新: [60000, 520000],
        道路铺装: [50000, 420000],
        景观绿化: [30000, 260000],
        照明提升: [12000, 120000],
        加装电梯: [450000, 980000],
        消防设施改造: [20000, 220000],
        充电桩建设: [80000, 600000],
      }[type]
      const budget = int(baseByType[0] / 100, baseByType[1] / 100) * 100
      const statusRoll = rand()
      const status =
        statusRoll < 0.34 ? '未开工' : statusRoll < 0.62 ? '进行中' : statusRoll < 0.88 ? '已完工' : '待验收'
      items.push({
        id: `XM${pad(seq, 6)}`,
        seq,
        building,
        unit,
        type,
        spec,
        budget,
        plannedStart: randomDate(),
        status,
      })
    }
  }
  return items
}

/* ---------- 变更单（复核工作流） ---------- */
let changeOrders = []
let orderSeq = 0
let entrySeq = 0

function makeEntry(item, field, newValue, source, status, extra = {}) {
  const id = `CH${pad(++entrySeq, 8)}`
  return {
    id,
    itemId: item.id,
    building: item.building,
    unit: item.unit,
    type: item.type,
    field,
    fieldLabel: {
      building: '楼栋', unit: '单元', type: '改造类型', spec: '规格',
      budget: '预算', plannedStart: '计划开工日', status: '当前状态',
    }[field],
    oldValue: item[field],
    newValue,
    source, // paste | batch | edit
    reviewStatus: status, // pending | confirmed | rejected
    submittedBy: extra.submittedBy || '街道项目办-王敏',
    submittedAt: extra.submittedAt || isoNow(),
    reviewedBy: extra.reviewedBy || null,
    reviewedAt: extra.reviewedAt || null,
    rejectReason: extra.rejectReason || null,
    ...extra.rest,
  }
}

function seedOrders(items) {
  const orders = []
  const staff = ['街道项目办-王敏', '街道项目办-李强', '街道项目办-赵芳']
  const reviewers = ['设计复核团队-陈工', '设计复核团队-周工']
  const rejectReasons = [
    '预算超出该改造类型定额区间，请补充概算依据',
    '计划开工日与同楼栋管网施工冲突，建议错开',
    '规格描述与现场勘察记录不一致，请核对工程量',
    '改造类型归类有误，该项应归入管网更新',
  ]
  const daysAgo = (d, h = 10) => {
    const t = new Date(Date.now() - d * 86400000 - h * 3600000)
    return t.toISOString()
  }

  // 1) 已全部通过的历史单（3 单）
  for (let k = 0; k < 3; k++) {
    orderSeq++
    const id = `BG2026${pad(1100 + orderSeq, 5)}`
    const entries = []
    const n = int(6, 12)
    for (let i = 0; i < n; i++) {
      const item = items[int(0, items.length - 1)]
      const field = pick(['status', 'plannedStart', 'budget', 'spec'])
      let nv
      if (field === 'status') nv = pick(ITEM_STATUSES)
      else if (field === 'plannedStart') nv = randomDate()
      else if (field === 'budget') nv = item.budget + int(-20, 30) * 1000
      else nv = item.spec + '（复核修订）'
      entries.push(
        makeEntry(item, field, nv, pick(['paste', 'batch', 'edit']), 'confirmed', {
          submittedBy: pick(staff),
          submittedAt: daysAgo(int(20, 40), int(0, 8)),
          reviewedBy: pick(reviewers),
          reviewedAt: daysAgo(int(15, 30), int(0, 8)),
        }),
      )
    }
    orders.push({
      id,
      title: `${pick(BUILDINGS)}等${int(2, 6)}栋清单核对修订`,
      submittedBy: entries[0].submittedBy,
      submittedAt: entries[0].submittedAt,
      status: 'confirmed',
      entries,
      summary: `共 ${entries.length} 条变更，复核全部通过`,
    })
  }

  // 2) 含退回条目的历史单（2 单：部分退回）
  for (let k = 0; k < 2; k++) {
    orderSeq++
    const id = `BG2026${pad(1200 + orderSeq, 5)}`
    const entries = []
    const n = int(8, 14)
    const rejectIdx = new Set([1, n - 2])
    for (let i = 0; i < n; i++) {
      const item = items[int(0, items.length - 1)]
      const field = pick(['budget', 'plannedStart', 'type', 'spec'])
      let nv
      if (field === 'plannedStart') nv = '2025-11-01' // 触发服务端业务规则
      else if (field === 'budget') nv = 6_800_000 // 超上限
      else if (field === 'type') nv = '外立面改造'
      else nv = item.spec
      const rejected = rejectIdx.has(i)
      entries.push(
        makeEntry(item, field, nv, pick(['paste', 'batch', 'edit']), rejected ? 'rejected' : 'confirmed', {
          submittedBy: pick(staff),
          submittedAt: daysAgo(int(8, 16), int(0, 8)),
          reviewedBy: pick(reviewers),
          reviewedAt: daysAgo(int(2, 9), int(0, 8)),
          rejectReason: rejected ? pick(rejectReasons) : null,
        }),
      )
    }
    orders.push({
      id,
      title: `${pick(BUILDINGS)}改造项数据核对（第${k + 1}批）`,
      submittedBy: entries[0].submittedBy,
      submittedAt: entries[0].submittedAt,
      status: 'partial_reviewed',
      entries,
      summary: `共 ${n} 条变更：通过 ${n - rejectIdx.size} 条，退回 ${rejectIdx.size} 条`,
    })
  }

  // 3) 待复核单（3 单，复核页初始数据）
  for (let k = 0; k < 3; k++) {
    orderSeq++
    const id = `BG2026${pad(1300 + orderSeq, 5)}`
    const entries = []
    const n = int(5, 10)
    const focusBuilding = pick(BUILDINGS)
    for (let i = 0; i < n; i++) {
      // 优先取目标楼栋的行，方便按楼栋筛选演示
      const pool = items.filter((it) => it.building === focusBuilding)
      const item = pool[int(0, pool.length - 1)] || items[int(0, items.length - 1)]
      const field = pick(['status', 'plannedStart', 'budget', 'spec', 'type'])
      let nv
      if (field === 'status') nv = pick(ITEM_STATUSES)
      else if (field === 'plannedStart') nv = randomDate()
      else if (field === 'budget') nv = item.budget + int(-15, 25) * 1000
      else if (field === 'type') nv = pick(RENOVATION_TYPES)
      else nv = item.spec
      entries.push(
        makeEntry(item, field, nv, pick(['paste', 'batch', 'edit']), 'pending', {
          submittedBy: pick(staff),
          submittedAt: daysAgo(int(0, 2), int(0, 9)),
        }),
      )
    }
    orders.push({
      id,
      title: `${focusBuilding}等楼栋微改造清单核对（待复核）`,
      submittedBy: entries[0].submittedBy,
      submittedAt: entries[0].submittedAt,
      status: 'pending',
      entries,
      summary: `共 ${n} 条变更待设计复核团队逐条确认`,
    })
  }

  return orders
}

/* ---------- 数据库单例 ---------- */
const items = buildItems()
changeOrders = seedOrders(items)

/** 已应用到清单行的变更（复核通过后回写），用于概览“已核对”统计 */
const appliedEntryIds = new Set()

export const db = {
  items,
  changeOrders,
  nextOrderId() {
    orderSeq++
    return `BG2026${pad(1400 + orderSeq, 5)}`
  },
  nextEntryId() {
    entrySeq++
    return `CH${pad(entrySeq, 8)}`
  },
  markApplied(entryId) {
    appliedEntryIds.add(entryId)
  },
  isApplied(entryId) {
    return appliedEntryIds.has(entryId)
  },
}

/* ---------- 查询 ---------- */
export function queryItems({ page = 1, pageSize = PAGE_DEFAULT, building = '', unit = '', type = '', status = '', keyword = '' }) {
  const p = Math.max(1, Number(page) || 1)
  const ps = Math.min(2000, Math.max(1, Number(pageSize) || PAGE_DEFAULT))
  let list = items
  if (building) list = list.filter((it) => it.building === building)
  if (unit) list = list.filter((it) => it.unit === unit)
  if (type) list = list.filter((it) => it.type === type)
  if (status) list = list.filter((it) => it.status === status)
  if (keyword) {
    const kw = String(keyword).trim().toLowerCase()
    list = list.filter(
      (it) =>
        it.id.toLowerCase().includes(kw) ||
        it.spec.toLowerCase().includes(kw) ||
        it.building.includes(kw) ||
        it.unit.includes(kw),
    )
  }
  const total = list.length
  const start = (p - 1) * ps
  return {
    total,
    page: p,
    pageSize: ps,
    totalPages: Math.ceil(total / ps),
    list: list.slice(start, start + ps),
  }
}

export function getMeta() {
  return {
    total: items.length,
    buildings: BUILDINGS,
    unitsByBuilding: Object.fromEntries(BUILDINGS.map((b, i) => [b, Array.from({ length: UNITS_PER_BUILDING[i] }, (_, j) => `${j + 1}单元`)])),
    types: RENOVATION_TYPES,
    statuses: ITEM_STATUSES,
    pageDefault: PAGE_DEFAULT,
  }
}

/* ---------- 提交变更单：逐条校验 ---------- */
export function submitChanges({ operator = '街道项目办-当前用户', changes = [], source = 'edit', title = '' }) {
  const orderId = db.nextOrderId()
  const entries = []
  const results = []
  const now = isoNow()

  for (const ch of changes) {
    const item = items.find((it) => it.id === ch.itemId)
    const base = {
      clientKey: ch.clientKey || null,
      itemId: ch.itemId,
      field: ch.field,
    }
    if (!item) {
      results.push({ ...base, ok: false, reason: '服务端未找到对应改造项（数据可能已刷新）' })
      continue
    }
    // 1) 格式校验（与前端同一函数）
    const fmt = validateCell(ch.field, ch.newValue, item)
    if (!fmt.ok) {
      results.push({ ...base, ok: false, reason: fmt.reason })
      continue
    }
    // 2) 服务端业务规则
    const bizReason = serverBusinessCheck(ch.field, fmt.value, item)
    if (bizReason) {
      results.push({ ...base, ok: false, reason: bizReason })
      continue
    }
    // 3) 与现值相同则视为无变更
    if (String(item[ch.field]) === String(fmt.value)) {
      results.push({ ...base, ok: false, reason: '新值与当前值一致，无需变更' })
      continue
    }
    const entry = {
      id: db.nextEntryId(),
      itemId: item.id,
      building: item.building,
      unit: item.unit,
      type: item.type,
      field: ch.field,
      fieldLabel: {
        building: '楼栋', unit: '单元', type: '改造类型', spec: '规格',
        budget: '预算', plannedStart: '计划开工日', status: '当前状态',
      }[ch.field],
      oldValue: item[ch.field],
      newValue: fmt.value,
      source: ch.source || source || 'edit',
      reviewStatus: 'pending',
      submittedBy: operator,
      submittedAt: now,
      reviewedBy: null,
      reviewedAt: null,
      rejectReason: null,
    }
    entries.push(entry)
    results.push({ ...base, ok: true, entryId: entry.id, normalizedValue: fmt.value })
  }

  let order = null
  if (entries.length > 0) {
    order = {
      id: orderId,
      title: title || `清单核对变更单 ${orderId.slice(-5)}`,
      submittedBy: operator,
      submittedAt: now,
      status: 'pending',
      entries,
      summary: `本单提交 ${entries.length} 条有效变更，等待设计复核`,
    }
    changeOrders.unshift(order)
  }

  return {
    orderId: order ? order.id : null,
    acceptedCount: entries.length,
    rejectedCount: results.filter((r) => !r.ok).length,
    results,
    order: order ? { id: order.id, entries: entries.map((e) => e.id) } : null,
  }
}

/* ---------- 复核：逐条确认 / 退回 ---------- */
export function reviewEntry({ orderId, entryId, decision, reason = '', operator = '设计复核团队-当前复核员' }) {
  const order = changeOrders.find((o) => o.id === orderId)
  if (!order) return { ok: false, error: '变更单不存在' }
  const entry = order.entries.find((e) => e.id === entryId)
  if (!entry) return { ok: false, error: '变更条目不存在' }
  if (entry.reviewStatus !== 'pending') return { ok: false, error: '该条目已复核，不能重复操作' }
  if (decision === 'reject' && !String(reason).trim()) {
    return { ok: false, error: '退回必须填写理由' }
  }
  const now = isoNow()
  entry.reviewedBy = operator
  entry.reviewedAt = now
  if (decision === 'confirm') {
    entry.reviewStatus = 'confirmed'
    // 回写清单行
    const item = items.find((it) => it.id === entry.itemId)
    if (item) item[entry.field] = entry.newValue
    db.markApplied(entry.id)
  } else {
    entry.reviewStatus = 'rejected'
    entry.rejectReason = String(reason).trim()
  }
  // 重算单据状态
  const st = order.entries.map((e) => e.reviewStatus)
  if (st.every((s) => s === 'confirmed')) order.status = 'confirmed'
  else if (st.every((s) => s === 'rejected')) order.status = 'rejected'
  else if (st.some((s) => s !== 'pending')) order.status = 'partial_reviewed'
  else order.status = 'pending'
  order.summary = summarizeOrder(order)
  return { ok: true, order: serializeOrder(order) }
}

export function summarizeOrder(order) {
  const c = order.entries.filter((e) => e.reviewStatus === 'confirmed').length
  const r = order.entries.filter((e) => e.reviewStatus === 'rejected').length
  const p = order.entries.filter((e) => e.reviewStatus === 'pending').length
  const parts = []
  if (c) parts.push(`通过 ${c} 条`)
  if (r) parts.push(`退回 ${r} 条`)
  if (p) parts.push(`待复核 ${p} 条`)
  return `共 ${order.entries.length} 条变更：${parts.join('，')}`
}

export function listOrders({ building = '', status = '', scope = 'all', keyword = '' } = {}) {
  let list = changeOrders
  if (scope === 'pending') list = list.filter((o) => o.status === 'pending' || o.status === 'partial_reviewed')
  if (scope === 'reviewed') list = list.filter((o) => o.status === 'confirmed' || o.status === 'rejected' || o.status === 'partial_reviewed')
  if (status && status !== 'all') list = list.filter((o) => o.status === status)
  if (building) list = list.filter((o) => o.entries.some((e) => e.building === building))
  if (keyword) {
    const kw = keyword.trim()
    list = list.filter((o) => o.id.includes(kw) || o.title.includes(kw) || o.entries.some((e) => e.itemId.includes(kw)))
  }
  return list.map(serializeOrder)
}

export function serializeOrder(o) {
  return {
    id: o.id,
    title: o.title,
    submittedBy: o.submittedBy,
    submittedAt: o.submittedAt,
    status: o.status,
    summary: o.summary,
    entries: o.entries.map((e) => ({ ...e })),
    counts: {
      total: o.entries.length,
      pending: o.entries.filter((e) => e.reviewStatus === 'pending').length,
      confirmed: o.entries.filter((e) => e.reviewStatus === 'confirmed').length,
      rejected: o.entries.filter((e) => e.reviewStatus === 'rejected').length,
    },
  }
}

/* ---------- 概览统计 ---------- */
export function overviewStats() {
  const budgetOf = (it) => Number(it.budget) || 0
  const totalBudget = items.reduce((s, it) => s + budgetOf(it), 0)

  const allEntries = changeOrders.flatMap((o) => o.entries)
  const confirmedEntries = allEntries.filter((e) => e.reviewStatus === 'confirmed')
  const pendingEntries = allEntries.filter((e) => e.reviewStatus === 'pending')
  const rejectedEntries = allEntries.filter((e) => e.reviewStatus === 'rejected')

  // 涉及预算：变更条目对应清单行的当前预算（预算字段变更取新值）
  const entryBudget = (e) => {
    const item = items.find((it) => it.id === e.itemId)
    if (e.field === 'budget') return Number(e.reviewStatus === 'confirmed' ? e.newValue : e.oldValue) || 0
    return item ? budgetOf(item) : 0
  }
  const sumBudget = (arr) => arr.reduce((s, e) => s + entryBudget(e), 0)

  // 按楼栋统计复核口径
  const byBuilding = BUILDINGS.map((b) => {
    const its = items.filter((it) => it.building === b)
    const ents = allEntries.filter((e) => e.building === b)
    return {
      building: b,
      itemCount: its.length,
      totalBudget: its.reduce((s, it) => s + budgetOf(it), 0),
      checked: ents.filter((e) => e.reviewStatus === 'confirmed').length,
      pending: ents.filter((e) => e.reviewStatus === 'pending').length,
      rejected: ents.filter((e) => e.reviewStatus === 'rejected').length,
      changeBudget: sumBudget(ents),
    }
  })

  // 清单状态分布
  const statusDist = ITEM_STATUSES.map((s) => ({
    status: s,
    count: items.filter((it) => it.status === s).length,
    budget: items.filter((it) => it.status === s).reduce((sum, it) => sum + budgetOf(it), 0),
  }))

  // 最近操作动态（提交 + 复核）
  const activities = []
  for (const o of changeOrders) {
    activities.push({
      id: `act-sub-${o.id}`,
      time: o.submittedAt,
      type: 'submit',
      operator: o.submittedBy,
      text: `提交变更单 ${o.id}（${o.entries.length} 条）`,
      orderId: o.id,
    })
    for (const e of o.entries) {
      if (e.reviewedAt) {
        activities.push({
          id: `act-rev-${e.id}`,
          time: e.reviewedAt,
          type: e.reviewStatus,
          operator: e.reviewedBy,
          text: `${e.reviewStatus === 'confirmed' ? '确认通过' : '退回'} ${e.itemId} ${e.building}${e.unit} · ${e.fieldLabel}`,
          orderId: o.id,
          reason: e.rejectReason,
        })
      }
    }
  }
  activities.sort((a, b) => (a.time < b.time ? 1 : -1))

  return {
    itemTotal: items.length,
    budgetTotal: totalBudget,
    orderTotal: changeOrders.length,
    checkedCount: confirmedEntries.length,
    pendingCount: pendingEntries.length,
    rejectedCount: rejectedEntries.length,
    checkedBudget: sumBudget(confirmedEntries),
    pendingBudget: sumBudget(pendingEntries),
    rejectedBudget: sumBudget(rejectedEntries),
    byBuilding,
    statusDist,
    activities: activities.slice(0, 30),
  }
}
