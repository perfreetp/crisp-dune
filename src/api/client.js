/** 前端 API 客户端：全部走本地模拟服务（Vite 代理 /api → 127.0.0.1:8787） */

const BASE = '/api'

async function request(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok && data.error) throw new Error(data.error)
  if (!res.ok) throw new Error(`请求失败 ${res.status}`)
  return data
}

export const api = {
  health: () => request('/health'),
  meta: () => request('/meta'),
  fetchItems(params = {}) {
    const q = new URLSearchParams({
      page: String(params.page ?? 1),
      pageSize: String(params.pageSize ?? 500),
      ...Object.fromEntries(
        Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined),
      ),
    }).toString()
    return request(`/items?${q}`)
  },
  overview: () => request('/stats/overview'),
  orders: (params = {}) => {
    const q = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null)),
    ).toString()
    return request(`/orders${q ? `?${q}` : ''}`)
  },
  submitChanges: (payload) =>
    request('/changes/submit', { method: 'POST', body: JSON.stringify(payload) }),
  reviewEntry: (orderId, entryId, payload) =>
    request(`/orders/${encodeURIComponent(orderId)}/entries/${encodeURIComponent(entryId)}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
}
