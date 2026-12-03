import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 前端 5173，本地模拟接口 8797（可用 API_PORT 覆盖），通过 /api 代理转发
const API_PORT = process.env.API_PORT || 8797

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: `http://localhost:${API_PORT}`,
        changeOrigin: true
      }
    }
  },
  preview: {
    port: 5173,
    proxy: {
      '/api': {
        target: `http://localhost:${API_PORT}`,
        changeOrigin: true
      }
    }
  }
})
