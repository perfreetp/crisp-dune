import { defineConfig } from 'vite';

// 评测/自查统一使用 4173 端口（vite preview 默认端口）
export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: false,
    host: '127.0.0.1',
  },
  preview: {
    port: 4173,
    strictPort: false,
    host: '127.0.0.1',
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
  },
});
