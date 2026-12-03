/**
 * 独立本地模拟 API 服务（零依赖，Node 原生 http）
 * 启动：npm run serve:mock   （默认端口 8787，可用 MOCK_PORT 覆盖）
 * 说明：npm run dev / npm run preview 已通过 Vite 中间件同源挂载同一套接口，
 *       通常无需单独启动本服务；本服务供需要独立数据服务时使用。
 */
import http from 'node:http'
import { handleApi } from '../mock/handler.js'
import { db } from '../mock/db.js'

const PORT = Number(process.env.MOCK_PORT || 8787)

const server = http.createServer(async (req, res) => {
  const handled = await handleApi(req, res)
  if (!handled) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ ok: false, error: `Not found: ${req.url}` }))
  }
})

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[mock-api] 端口 ${PORT} 已被占用，可使用 MOCK_PORT=xxxx npm run serve:mock 指定其他端口`)
  }
  console.error(err)
  process.exit(1)
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[mock-api] 本地模拟服务已启动: http://127.0.0.1:${PORT}`)
  console.log(`[mock-api] 清单接口示例: http://127.0.0.1:${PORT}/api/items?page=1&pageSize=20`)
  console.log(`[mock-api] 共 ${db.items.length.toLocaleString('zh-CN')} 条改造项，${db.changeOrders.length} 张预置变更单`)
})
