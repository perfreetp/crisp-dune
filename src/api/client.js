// 模拟接口客户端：统一错误结构、请求序号（幂等防重复提交）、可重试
let seqCounter = 0
export function nextRequestSeq() {
  seqCounter += 1
  return `req-${Date.now()}-${seqCounter}`
}

export class ApiError extends Error {
  constructor(message, { status, code, payload } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.payload = payload
  }
}

async function request(path, { method = 'GET', body, requestSeq, retryable = true } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (requestSeq) headers['X-Request-Seq'] = requestSeq
  let lastErr
  // 网络级失败自动重试 2 次（指数退避），业务 4xx/5xx 不自动重试，交给用户
  for (let attempt = 0; attempt < (retryable ? 3 : 1); attempt++) {
    try {
      const res = await fetch(`/api${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) {
        // 500 模拟故障：抛结构化错误，由调用方保留本地改动并允许手动重试
        throw new ApiError(json?.error?.message || `接口错误 ${res.status}`, {
          status: res.status,
          code: json?.error?.code || 'HTTP_ERROR',
          payload: json
        })
      }
      return json
    } catch (err) {
      if (err instanceof ApiError) throw err
      lastErr = err
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)))
      }
    }
  }
  throw new ApiError(lastErr?.message || '网络异常', { status: 0, code: 'NETWORK' })
}

export const api = {
  getResources: () => request('/resources'),
  getPoolTasks: () => request('/pool-tasks'),
  getSettings: () => request('/settings'),
  updateSettings: (body) => request('/settings', { method: 'PUT', body }),
  // 日历按周增量拉取
  getWeekJobs: (fromUtc, toUtc, weekKey) =>
    request(`/jobs?from=${encodeURIComponent(fromUtc)}&to=${encodeURIComponent(toUtc)}&weekKey=${encodeURIComponent(weekKey)}`),
  batchSave: (ops, requestSeq) =>
    request('/jobs/batch', { method: 'POST', body: { ops, requestSeq }, requestSeq, retryable: false }),
  createPoolTask: (body) => request('/pool-tasks', { method: 'POST', body }),
  deletePoolTask: (id) => request(`/pool-tasks/${id}`, { method: 'DELETE' }),
  setFailMode: (mode, target = 'any') => request('/_debug/fail', { method: 'POST', body: { mode, target } }),
  resetData: () => request('/_debug/reset', { method: 'POST', body: {} })
}
