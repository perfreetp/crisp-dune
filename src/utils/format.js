export {
  COLUMNS,
  FIELD_LABELS,
  EDITABLE_FIELDS,
  BUILDINGS,
  RENOVATION_TYPES,
  ITEM_STATUSES,
  validateCell,
  formatCell,
  formatBudget,
  parseTsvBlock,
  unitsOfBuilding,
} from '../../shared/schema.js'

export function fmtDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function budgetWan(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return `${(n / 10000).toLocaleString('zh-CN', { maximumFractionDigits: 1 })} 万`
}
