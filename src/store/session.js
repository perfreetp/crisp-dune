import { defineStore } from 'pinia'

/**
 * 模拟登录身份：平台面向两类团队。
 * 提交变更单记录“街道项目办”操作人；复核操作记录“设计复核团队”复核人。
 * 身份保存在 localStorage，刷新后保留。
 */
const IDENTITIES = [
  { id: 'office-wang', role: 'office', roleLabel: '街道项目办', name: '王敏', operator: '街道项目办-王敏' },
  { id: 'office-li', role: 'office', roleLabel: '街道项目办', name: '李强', operator: '街道项目办-李强' },
  { id: 'review-chen', role: 'reviewer', roleLabel: '设计复核团队', name: '陈工', operator: '设计复核团队-陈工' },
  { id: 'review-zhou', role: 'reviewer', roleLabel: '设计复核团队', name: '周工', operator: '设计复核团队-周工' },
]

const KEY = 'crp-identity-v1'

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return IDENTITIES.find((i) => i.id === raw) || IDENTITIES[0]
  } catch {
    /* ignore */
  }
  return IDENTITIES[0]
}

export const useSessionStore = defineStore('session', {
  state: () => ({
    identities: IDENTITIES,
    current: load(),
  }),
  getters: {
    isReviewer: (s) => s.current.role === 'reviewer',
    operator: (s) => s.current.operator,
  },
  actions: {
    switchTo(id) {
      this.current = this.identities.find((i) => i.id === id) || this.current
      try {
        localStorage.setItem(KEY, this.current.id)
      } catch {
        /* ignore */
      }
    },
    switchRole(role) {
      const target = this.identities.find((i) => i.role === role)
      if (target) this.switchTo(target.id)
    },
  },
})
