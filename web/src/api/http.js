// 轻量 fetch 封装：统一前缀、x-user-id 角色头、AbortSignal 取消、请求日志
import { useNetLogStore } from '@/stores/netlog'

const BASE = '/api'
const USER_KEY = 'rds-user-id'

export function currentUserId() {
  try { return localStorage.getItem(USER_KEY) || '' } catch { return '' }
}
export function setCurrentUserId(id) {
  try { localStorage.setItem(USER_KEY, id) } catch { /* ignore */ }
}

export class ApiError extends Error {
  constructor(status, message, detail) {
    super(message)
    this.status = status
    this.detail = detail
  }
}

/**
 * 发起 API 请求
 * @param {string} path 以 / 开头的接口路径（不含 /api）
 * @param {object} opts { method, query, body, signal, log }
 */
export async function request(path, opts = {}) {
  const { method = 'GET', query, body, signal, log = true } = opts
  let url = `${BASE}${path}`
  if (query) {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') qs.append(k, String(v))
    }
    const s = qs.toString()
    if (s) url += `?${s}`
  }

  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const uid = currentUserId()
  if (uid) headers['x-user-id'] = uid

  const netlog = useNetLogStore()
  const entry = log ? netlog.start({ method, url: url.replace(BASE, '') }) : null
  const started = performance.now()

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    })
    const ms = Math.round(performance.now() - started)
    let data = null
    const text = await res.text()
    if (text) {
      try { data = JSON.parse(text) } catch { data = { raw: text } }
    }
    if (!res.ok) {
      const msg = data?.error || `请求失败（${res.status}）`
      if (entry) netlog.finish(entry.id, { status: res.status, ms, ok: false, message: msg })
      throw new ApiError(res.status, msg, data?.detail)
    }
    if (entry) netlog.finish(entry.id, { status: res.status, ms, ok: true })
    return data
  } catch (err) {
    const ms = Math.round(performance.now() - started)
    if (err.name === 'AbortError' || signal?.aborted) {
      if (entry) netlog.abort(entry.id, { ms })
      const e = new Error('请求已取消')
      e.aborted = true
      throw e
    }
    if (entry) netlog.finish(entry.id, { status: 0, ms, ok: false, message: err.message })
    throw err
  }
}

export const api = {
  meta: () => request('/meta'),
  overview: (signal) => request('/stats/overview', { signal }),
  ingredients: (query, signal) => request('/ingredients', { query, signal }),
  formulas: (query, signal) => request('/formulas', { query, signal }),
  formula: (id, signal) => request(`/formulas/${id}`, { signal }),
  createFormula: (body) => request('/formulas', { method: 'POST', body }),
  updateFormula: (id, body) => request(`/formulas/${id}`, { method: 'PUT', body }),
  submitFormula: (id) => request(`/formulas/${id}/submit`, { method: 'POST', body: {} }),
  reviewFormula: (id, body) => request(`/formulas/${id}/review`, { method: 'POST', body }),
  deliveries: (query, signal) => request('/deliveries', { query, signal }),
  delivery: (id, signal) => request(`/deliveries/${id}`, { signal }),
  confirmDelivery: (id, body) => request(`/deliveries/${id}/confirm`, { method: 'POST', body }),
}

// 本地 SVG 缩略图 / 原料图地址（由模拟服务按需生成）
export const thumbUrl = (kind, id) => `/api/assets/thumb/${kind}/${id}.svg`
