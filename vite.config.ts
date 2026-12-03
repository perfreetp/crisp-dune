import { defineConfig } from 'vite';

// 相对路径 base，构建产物既可经静态服务器访问，也便于打包归档
export default defineConfig({
  base: './',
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
    target: 'es2020',
    sourcemap: false,
  },
});
