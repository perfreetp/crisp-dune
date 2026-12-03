import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 开发环境把 /api、/uploads、/healthz 代理到本地 Node 模拟服务
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8817',
      '/uploads': 'http://localhost:8817',
      '/healthz': 'http://localhost:8817',
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
