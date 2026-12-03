// 时间 / 数字 / 状态展示工具
export function formatDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function formatTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function formatKb(bytes) {
  if (bytes == null) return '—'
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  return `${(bytes / 1024).toFixed(1)} KB`
}

export function formatKbNum(kb) {
  if (kb == null) return '—'
  if (kb >= 1024) return `${(kb / 1024).toFixed(2)} MB`
  return `${kb.toFixed(1)} KB`
}

export const FORMULA_STATUS = {
  draft: { label: '草稿', cls: 'badge-draft' },
  pending_qc: { label: '待品控审核', cls: 'badge-pending_qc' },
  rejected: { label: '已退回', cls: 'badge-rejected' },
  approved: { label: '审核通过', cls: 'badge-approved' },
}

export const DELIVERY_STATUS = {
  pending_confirm: { label: '待客户确认', cls: 'badge-pending_confirm' },
  confirmed: { label: '客户已确认', cls: 'badge-confirmed' },
}

export const ACTION_META = {
  create: { label: '创建配方单', color: '#64748b', icon: 'plus' },
  save: { label: '保存修改', color: '#64748b', icon: 'edit' },
  submit: { label: '提交品控审核', color: '#b45309', icon: 'send' },
  resubmit: { label: '修订后重新提交', color: '#b45309', icon: 'resend' },
  reject: { label: '品控退回', color: '#be123c', icon: 'reject' },
  approve: { label: '品控审核通过', color: '#15803d', icon: 'check' },
  create_delivery: { label: '生成交付单', color: '#1d4ed8', icon: 'doc' },
  confirm: { label: '客户确认交付', color: '#0e7a5f', icon: 'confirm' },
}

export function roleLabel(role) {
  return { rd: '研发员', qc: '品控', customer: '客户' }[role] || role
}
