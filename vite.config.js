import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { mockMiddleware } from './mock/handler.js'

/**
 * 把本地模拟 API 以 connect 中间件形式挂到 Vite 的 dev / preview 服务器，
 * 前端始终同源访问 /api，无需额外启动进程，也不存在跨端口冲突。
 * 独立模拟服务见 server/mock-api.mjs（npm run serve:mock）。
 */
function mockApiPlugin() {
  return {
    name: 'community-renovation-mock-api',
    configureServer(server) {
      server.middlewares.use(mockMiddleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(mockMiddleware)
    },
  }
}

export default defineConfig({
  plugins: [vue(), mockApiPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1600,
  },
})
