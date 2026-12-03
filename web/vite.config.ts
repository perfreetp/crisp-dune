import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

// 兼容从仓库根目录执行 `vite build --config web/vite.config.ts`
const webDir = existsSync(path.resolve(process.cwd(), 'index.html'))
  ? process.cwd()
  : path.resolve(process.cwd(), 'web');
const outDir = path.join(webDir, 'dist');
const apiTarget = `http://127.0.0.1:${process.env.ORCHARD_API_PORT || '8787'}`;

// 构建结束后写出 bundle-stats.json，供性能面板展示“每页打包体积”
function bundleStatsPlugin() {
  let stats = [];
  return {
    name: 'orchard-bundle-stats',
    generateBundle(_options, bundle) {
      stats = Object.values(bundle)
        .filter((c) => c.type === 'chunk')
        .map((c) => {
          const code = c.code || '';
          const rawBytes = Buffer.byteLength(code);
          return {
            name: c.name,
            file: c.fileName,
            rawBytes,
            gzipBytes: gzipSync(Buffer.from(code)).length,
            isEntry: !!c.isEntry,
            dynamicEntry: !!c.isDynamicEntry,
          };
        });
    },
    closeBundle() {
      try {
        mkdirSync(outDir, { recursive: true });
        writeFileSync(path.join(outDir, 'bundle-stats.json'), JSON.stringify({
          generatedAt: new Date().toISOString(),
          chunks: stats,
        }, null, 2), 'utf8');
      } catch (e) {
        console.warn('bundle-stats 写入失败', e);
      }
    },
  };
}

export default defineConfig({
  root: webDir,
  plugins: [react(), bundleStatsPlugin()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/uploads': { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    outDir,
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('@tanstack/react-virtual')) return 'vendor-virtual';
            if (id.includes('@tanstack')) return 'vendor-query';
            if (id.includes('react-router')) return 'vendor-router';
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
