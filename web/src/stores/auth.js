import { defineStore } from 'pinia'
import { api, currentUserId, setCurrentUserId } from '@/api/http'

// 角色切换：研发员 / 品控 / 客户（演示系统用本地身份切换模拟登录态）
export const useAuthStore = defineStore('auth', {
  state: () => ({
    users: [],
    categories: [],
    userId: currentUserId() || 'u-rd-01',
    loaded: false,
  }),
  getters: {
    user: (s) => s.users.find((u) => u.id === s.userId) || null,
    role: (s) => s.users.find((u) => u.id === s.userId)?.role || 'rd',
    isRd: (s) => s.users.find((u) => u.id === s.userId)?.role === 'rd',
    isQc: (s) => s.users.find((u) => u.id === s.userId)?.role === 'qc',
    isCustomer: (s) => s.users.find((u) => u.id === s.userId)?.role === 'customer',
    rdUsers: (s) => s.users.filter((u) => u.role === 'rd'),
    qcUsers: (s) => s.users.filter((u) => u.role === 'qc'),
    customerUsers: (s) => s.users.filter((u) => u.role === 'customer'),
  },
  actions: {
    async loadMeta(force = false) {
      if (this.loaded && !force) return
      const meta = await api.meta()
      this.users = meta.users
      this.categories = meta.categories
      if (!this.users.some((u) => u.id === this.userId)) {
        this.userId = this.users.find((u) => u.role === 'rd')?.id || this.users[0]?.id || ''
        setCurrentUserId(this.userId)
      }
      this.loaded = true
    },
    switchUser(id) {
      if (!this.users.some((u) => u.id === id)) return
      this.userId = id
      setCurrentUserId(id)
    },
    switchRole(role) {
      const u = this.users.find((x) => x.role === role)
      if (u) this.switchUser(u.id)
    },
  },
})
