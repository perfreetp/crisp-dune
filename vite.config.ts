import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'

// 评测/自检约定：生产构建后用 `vite preview` 在 4173 提供服务；
// dev 用 5173。绑定所有网卡以兼容 127.0.0.1 / localhost 访问。
export default defineConfig({
  plugins: [solid()],
  server: {
    host: true,
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: false,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2400,
  },
})
