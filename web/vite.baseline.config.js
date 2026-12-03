// 优化前基线构建：单入口、内联所有动态导入（不做路由分包），输出到 dist-baseline
// 由 scripts/perf-measure.mjs 构建/测量，Express 以 /baseline 路径托管
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  base: '/baseline/',
  build: {
    outDir: 'dist-baseline',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        baseline: fileURLToPath(new URL('./baseline.html', import.meta.url)),
      },
      output: {
        inlineDynamicImports: true,
      },
    },
  },
})
