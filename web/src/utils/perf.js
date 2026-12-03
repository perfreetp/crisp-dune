// 首屏性能采集：FCP + LCP（PerformanceObserver，buffered 回放）
import { usePerfStore } from '@/stores/perf'

export function initPerfObserver() {
  if (typeof PerformanceObserver === 'undefined') return
  const perf = usePerfStore()

  // FCP
  try {
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.name === 'first-contentful-paint') {
          perf.setPaint({ fcp: e.startTime })
        }
      }
    })
    po.observe({ type: 'paint', buffered: true })
  } catch { /* ignore */ }

  // LCP：取最后一次（最大）候选；页面隐藏或首次输入后停止更新
  try {
    const po = new PerformanceObserver((list) => {
      const entries = list.getEntries()
      const e = entries[entries.length - 1]
      if (!e) return
      const el = e.element
      const desc = el
        ? `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/)[0] : ''}${el?.getAttribute?.('alt') ? `[${el.getAttribute('alt')}]` : ''}`
        : '—'
      perf.setPaint({ lcp: e.startTime, lcpElement: desc, lcpSize: e.size || 0 })
    })
    po.observe({ type: 'largest-contentful-paint', buffered: true })
    const stop = () => { try { po.disconnect() } catch { /* */ } }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stop() }, { once: true })
    window.addEventListener('pointerdown', stop, { once: true })
  } catch { /* ignore */ }

  // 导航计时
  window.addEventListener('load', () => {
    setTimeout(() => {
      const nav = performance.getEntriesByType('navigation')[0]
      if (nav) perf.setPaint({ domReady: nav.domContentLoadedEventEnd, load: nav.loadEventEnd })
    }, 0)
  })
}
