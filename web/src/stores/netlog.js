import { defineStore } from 'pinia'

// 接口请求日志（顶栏“请求监控”抽屉使用）：可直观看到快速切路由时旧请求被 abort
let seq = 0
const MAX = 40

export const useNetLogStore = defineStore('netlog', {
  state: () => ({ entries: [], drawerOpen: false }),
  actions: {
    start({ method, url }) {
      const id = ++seq
      this.entries.unshift({
        id, method, url,
        status: 'pending', ms: null, ok: null, aborted: false,
        at: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      })
      if (this.entries.length > MAX) this.entries.pop()
      return { id }
    },
    finish(id, { status, ms, ok, message }) {
      const e = this.entries.find((x) => x.id === id)
      if (!e) return
      e.status = status
      e.ms = ms
      e.ok = ok
      e.message = message || ''
    },
    abort(id, { ms }) {
      const e = this.entries.find((x) => x.id === id)
      if (!e) return
      e.status = 'aborted'
      e.aborted = true
      e.ms = ms
      e.ok = false
    },
    clear() { this.entries = [] },
    toggleDrawer(v) { this.drawerOpen = v === undefined ? !this.drawerOpen : v },
  },
})
