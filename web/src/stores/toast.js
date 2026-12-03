import { defineStore } from 'pinia'

let seq = 0

export const useToastStore = defineStore('toast', {
  state: () => ({ items: [] }),
  actions: {
    push(message, type = 'info', timeout = 3200) {
      const id = ++seq
      this.items.push({ id, message, type })
      setTimeout(() => this.dismiss(id), timeout)
      return id
    },
    success(msg) { return this.push(msg, 'success') },
    error(msg) { return this.push(msg, 'error', 4200) },
    dismiss(id) {
      this.items = this.items.filter((t) => t.id !== id)
    },
  },
})
