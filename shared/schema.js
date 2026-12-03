/**
 * 社区微改造清单 —— 共享数据字典与校验规则
 * 前端（粘贴/编辑即时校验）与本地模拟服务（提交时逐条校验）共用同一套规则，
 * 保证“粘贴标黄”和“服务端标红”的判定口径一致；服务端另含少量业务规则。
 */

export const BUILDING_COUNT = 16
export const BUILDINGS = Array.from({ length: BUILDING_COUNT }, (_, i) => `${i + 1}栋`)

/** 每栋楼的单元数量（与 mock 生成数据一致），用于服务端楼栋-单元映射校验 */
export const UNITS_PER_BUILDING = [3, 4, 2, 5, 3, 4, 6, 2, 4, 3, 5, 4, 3, 4, 2, 5]

export function unitsOfBuilding(building) {
  const m = /^(\d{1,2})栋$/.exec(String(building || '').trim())
  if (!m) return 0
  const n = Number(m[1])
  return UNITS_PER_BUILDING[n - 1] || 0
}

export const RENOVATION_TYPES = [
  '外立面改造',
  '管网更新',
  '道路铺装',
  '景观绿化',
  '照明提升',
  '加装电梯',
  '消防设施改造',
  '充电桩建设',
]

/** 改造项当前状态（清单行状态） */
export const ITEM_STATUSES = ['未开工', '进行中', '已完工', '待验收']

/** 变更单条目复核状态 */
export const REVIEW_STATES = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
}

/** 预算业务上限：超过 500 万元需走概算审批（服务端业务规则，前端格式校验不拦截） */
export const BUDGET_SERVER_MAX = 5_000_000
/** 计划开工日允许的最早日期（年度计划周期，服务端业务规则） */
export const PLAN_DATE_MIN = '2026-01-01'

/**
 * 列定义：width 为像素宽度；frozen 表示左侧冻结列；
 * editor 决定行内编辑器类型；align 控制对齐。
 */
export const COLUMNS = [
  { key: 'seq', title: '序号', width: 64, frozen: true, align: 'center', isSeq: true },
  { key: 'building', title: '楼栋', width: 96, frozen: true, align: 'center', editor: 'text' },
  { key: 'unit', title: '单元', width: 92, frozen: true, align: 'center', editor: 'text' },
  { key: 'type', title: '改造类型', width: 132, align: 'center', editor: 'select', options: RENOVATION_TYPES },
  { key: 'spec', title: '规格', width: 280, align: 'left', editor: 'text' },
  { key: 'budget', title: '预算(元)', width: 132, align: 'right', editor: 'number' },
  { key: 'plannedStart', title: '计划开工日', width: 148, align: 'center', editor: 'date' },
  { key: 'status', title: '当前状态', width: 124, align: 'center', editor: 'select', options: ITEM_STATUSES },
]

export const EDITABLE_FIELDS = ['building', 'unit', 'type', 'spec', 'budget', 'plannedStart', 'status']

export const FIELD_LABELS = {
  building: '楼栋',
  unit: '单元',
  type: '改造类型',
  spec: '规格',
  budget: '预算',
  plannedStart: '计划开工日',
  status: '当前状态',
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function isValidCalendarDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** 数字清洗：兼容 Excel 复制出的千分位、货币符号、空白 */
function parseNumber(raw) {
  const s = String(raw ?? '')
    .replace(/[,\s¥￥元]/g, '')
    .trim()
  if (s === '') return { ok: false }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return { ok: false }
  const n = Number(s)
  if (!Number.isFinite(n)) return { ok: false }
  return { ok: true, value: n }
}

/**
 * 逐格格式校验（粘贴 / 行内编辑使用）。
 * @returns {{ok:true, value:any} | {ok:false, reason:string}}
 */
export function validateCell(field, raw, row = null) {
  const text = String(raw ?? '').trim()

  switch (field) {
    case 'building': {
      if (!text) return { ok: false, reason: '楼栋不能为空' }
      const m = /^(\d{1,2})栋$/.exec(text)
      if (!m) return { ok: false, reason: '楼栋格式应为「数字+栋」，如 3栋' }
      const n = Number(m[1])
      if (n < 1 || n > BUILDING_COUNT) {
        return { ok: false, reason: `楼栋须在 1栋～${BUILDING_COUNT}栋 之间` }
      }
      return { ok: true, value: `${n}栋` }
    }
    case 'unit': {
      if (!text) return { ok: false, reason: '单元不能为空' }
      const m = /^(\d{1,2})单元$/.exec(text)
      if (!m) return { ok: false, reason: '单元格式应为「数字+单元」，如 2单元' }
      const n = Number(m[1])
      if (n < 1 || n > 6) return { ok: false, reason: '单元号须在 1～6 之间' }
      return { ok: true, value: `${n}单元` }
    }
    case 'type': {
      if (!text) return { ok: false, reason: '改造类型不能为空' }
      if (!RENOVATION_TYPES.includes(text)) {
        return { ok: false, reason: `改造类型须为：${RENOVATION_TYPES.join('、')} 之一` }
      }
      return { ok: true, value: text }
    }
    case 'spec': {
      if (!text) return { ok: false, reason: '规格不能为空' }
      if (text.length > 40) return { ok: false, reason: '规格描述不能超过 40 个字' }
      return { ok: true, value: text }
    }
    case 'budget': {
      const num = parseNumber(text)
      if (!num.ok) return { ok: false, reason: '预算须为数字（单位：元），如 128000' }
      if (num.value <= 0) return { ok: false, reason: '预算须为大于 0 的金额' }
      if (num.value > 100_000_000) return { ok: false, reason: '预算超出格式允许范围（≤1亿元）' }
      return { ok: true, value: Math.round(num.value * 2) / 2 }
    }
    case 'plannedStart': {
      if (!text) return { ok: false, reason: '计划开工日不能为空' }
      const m = DATE_RE.exec(text)
      if (!m) return { ok: false, reason: '日期格式应为 YYYY-MM-DD，如 2026-05-01' }
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
      if (!isValidCalendarDate(y, mo, d)) return { ok: false, reason: '不是有效日历日期（如 2026-02-30）' }
      if (y < 2020 || y > 2035) return { ok: false, reason: '年份须在 2020～2035 之间' }
      return { ok: true, value: `${m[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` }
    }
    case 'status': {
      if (!text) return { ok: false, reason: '当前状态不能为空' }
      if (!ITEM_STATUSES.includes(text)) {
        return { ok: false, reason: `状态须为：${ITEM_STATUSES.join('、')} 之一` }
      }
      return { ok: true, value: text }
    }
    default:
      return { ok: false, reason: `未知字段：${field}` }
  }
}

/**
 * 服务端业务校验（在格式校验通过后执行），返回失败原因或 null。
 * 这些规则比前端格式校验更严格，用于演示提交后逐条返回、失败留暂存标红的链路。
 */
export function serverBusinessCheck(field, value, row) {
  if (field === 'budget') {
    const n = Number(value)
    if (Number.isFinite(n) && n > BUDGET_SERVER_MAX) {
      return `预算 ${formatBudget(n)} 元超过单项 500 万元上限，须附概算审批说明后重新提交`
    }
  }
  if (field === 'plannedStart') {
    if (String(value) < PLAN_DATE_MIN) {
      return `计划开工日 ${value} 早于年度计划周期起始日 ${PLAN_DATE_MIN}，请调整到本计划年度内`
    }
  }
  if (field === 'unit' && row && row.building) {
    const maxUnit = unitsOfBuilding(row.building)
    const n = Number(/^(\d+)/.exec(String(value))?.[1] || 0)
    if (maxUnit > 0 && n > maxUnit) {
      return `${row.building} 共 ${maxUnit} 个单元（1～${maxUnit}单元），不存在「${value}」，请核对楼栋单元映射`
    }
  }
  return null
}

export function formatBudget(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v ?? '')
  return n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
}

/** 单元格展示文本 */
export function formatCell(field, value, row) {
  if (value === null || value === undefined || value === '') return '—'
  if (field === 'budget') return formatBudget(value)
  return String(value)
}

/** 解析 Excel 粘贴的 TSV 文本为二维矩阵 */
export function parseTsvBlock(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  // Excel 复制整块时末尾常带一个空行
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines.map((line) => line.split('\t'))
}

export function nowStamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function isoNow() {
  return new Date().toISOString()
}
