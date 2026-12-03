/**
 * 本地模拟 API 的请求处理器（与运行宿主无关）：
 *  - server/mock-api.mjs 用 Node 原生 http 包裹它，作为独立模拟服务（默认 8787）
 *  - vite.config.js 把它作为 connect 中间件挂到 dev / preview 服务器，同源 /api
 */
import { URL } from 'node:url'
import {
  queryItems,
  getMeta,
  submitChanges,
  reviewEntry,
  listOrders,
  overviewStats,
  db,
} from './db.js'

function sendJson(res, code, data) {
  const body = JSON.stringify(data)
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Operator,X-Reviewer',
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (c) => {
      raw += c
      if (raw.length > 8 * 1024 * 1024) {
        reject(new Error('body too large'))
        req.destroy()
      }
    })
    req.on('end', () => {
      if (!raw) return resolve({})
      try {
        resolve(JSON.parse(raw))
      } catch (e) {
        reject(e)
      }
    })
    req.on('error', reject)
  })
}

/** 处理一个 /api 请求；返回 true 表示已处理 */
export async function handleApi(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Operator,X-Reviewer',
    })
    res.end()
    return true
  }

  const url = new URL(req.url, 'http://mock-local')
  const { pathname } = url
  const q = url.searchParams
  const operator = req.headers['x-operator'] || '街道项目办-当前用户'

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, service: 'community-renovation-mock', time: new Date().toISOString() })
      return true
    }

    if (pathname === '/api/meta' && req.method === 'GET') {
      sendJson(res, 200, getMeta())
      return true
    }

    if (pathname === '/api/items' && req.method === 'GET') {
      const t0 = process.hrtime.bigint()
      const data = queryItems({
        page: q.get('page') || 1,
        pageSize: q.get('pageSize') || 500,
        building: q.get('building') || '',
        unit: q.get('unit') || '',
        type: q.get('type') || '',
        status: q.get('status') || '',
        keyword: q.get('keyword') || '',
      })
      const ms = Number(process.hrtime.bigint() - t0) / 1e6
      res.setHeader('X-Query-Ms', ms.toFixed(1))
      sendJson(res, 200, data)
      return true
    }

    if (pathname === '/api/stats/overview' && req.method === 'GET') {
      sendJson(res, 200, overviewStats())
      return true
    }

    if (pathname === '/api/orders' && req.method === 'GET') {
      sendJson(res, 200, {
        orders: listOrders({
          building: q.get('building') || '',
          status: q.get('status') || '',
          scope: q.get('scope') || 'all',
          keyword: q.get('keyword') || '',
        }),
      })
      return true
    }

    if (pathname === '/api/changes/submit' && req.method === 'POST') {
      const body = await readBody(req)
      const result = submitChanges({
        operator: body.operator || operator,
        changes: Array.isArray(body.changes) ? body.changes : [],
        title: body.title || '',
      })
      sendJson(res, 200, result)
      return true
    }

    const reviewMatch = pathname.match(/^\/api\/orders\/([^/]+)\/entries\/([^/]+)\/review$/)
    if (reviewMatch && req.method === 'POST') {
      const [, orderId, entryId] = reviewMatch
      const body = await readBody(req)
      const result = reviewEntry({
        orderId,
        entryId,
        decision: body.decision,
        reason: body.reason || '',
        operator: body.operator || req.headers['x-reviewer'] || '设计复核团队-当前复核员',
      })
      sendJson(res, result.ok ? 200 : 400, result)
      return true
    }

    if (pathname === '/api/debug/count' && req.method === 'GET') {
      sendJson(res, 200, { items: db.items.length, orders: db.changeOrders.length })
      return true
    }

    return false
  } catch (err) {
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: String(err?.message || err) })
    return true
  }
}

/** connect 风格中间件，供 Vite middlewares 使用 */
export function mockMiddleware(req, res, next) {
  if (!req.url || !req.url.startsWith('/api')) return next ? next() : undefined
  return handleApi(req, res).then((handled) => {
    if (!handled && next) next()
  })
}
