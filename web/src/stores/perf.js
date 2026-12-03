import { defineStore } from 'pinia'

// 首屏性能指标：FCP（首次内容绘制）/ LCP（最大内容绘制）
// 由 utils/perf.js 的 PerformanceObserver 写入；Home 页面用于优化前后对比
export const usePerfStore = defineStore('perf', {
  state: () => ({
    fcp: null,          // ms（相对导航起点）
    lcp: null,          // ms
    lcpElement: '',     // LCP 元素描述
    lcpSize: 0,
    domReady: null,     // DOMContentLoaded
    load: null,         // load 事件
    measuredAt: null,
    // 优化前基线（由 scripts/perf-measure.mjs 用 Headless Chrome 实测后写入 public/perf-baseline.json）
    baseline: null,
    baselineLoaded: false,
  }),
  actions: {
    setPaint({ fcp, lcp, lcpElement, lcpSize, domReady, load }) {
      if (fcp != null) this.fcp = Math.round(fcp)
      if (lcp != null) this.lcp = Math.round(lcp)
      if (lcpElement) this.lcpElement = lcpElement
      if (lcpSize) this.lcpSize = Math.round(lcpSize)
      if (domReady != null) this.domReady = Math.round(domReady)
      if (load != null) this.load = Math.round(load)
      this.measuredAt = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    },
    async loadBaseline() {
      if (this.baselineLoaded) return
      try {
        const res = await fetch('/perf-baseline.json', { cache: 'no-store' })
        if (res.ok) this.baseline = await res.json()
      } catch { /* 未运行测量脚本时使用内置参考基线 */ }
      this.baselineLoaded = true
    },
  },
})
