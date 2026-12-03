// 本地模拟推送:EventSource 长连接 + 简单事件总线,组件订阅即可,不做轮询
const listeners = new Map() // event -> Set<fn>
let es = null

function ensure() {
  if (es) return
  es = new EventSource('/api/events')
  for (const type of ['queue', 'room', 'record', 'ping']) {
    es.addEventListener(type, (e) => {
      let data = {}
      try { data = JSON.parse(e.data) } catch { /* ignore */ }
      listeners.get(type)?.forEach((fn) => fn(data))
    })
  }
}

export function subscribe(type, fn) {
  ensure()
  if (!listeners.has(type)) listeners.set(type, new Set())
  listeners.get(type).add(fn)
  return () => listeners.get(type)?.delete(fn)
}
