import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, UPLOAD_DIR, ROOT } from './db.js';
import { json } from './util.js';
import { authRoutes, getUser } from './auth.js';
import { siteRoutes } from './sites.js';
import { progressRoutes } from './progress.js';
import { notificationRoutes, staffTodo } from './notifications.js';
import { uploadRoutes } from './uploads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(ROOT, '..', 'web', 'dist');
const PORT = Number(process.env.PORT || 8817);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

async function serveStatic(req, res, filePath, cacheImmutable) {
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || res.headersSent) return false;
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': cacheImmutable
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'local'}`);
  const pathname = decodeURIComponent(url.pathname);
  const routePath = pathname + url.search;
  const user = getUser(req);

  try {
    // 上传文件
    if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
      const safe = path.normalize(pathname.slice('/uploads/'.length)).replace(/^(\.\.[/\\])+/, '');
      const file = path.join(UPLOAD_DIR, safe);
      if (file.startsWith(UPLOAD_DIR) && await serveStatic(req, res, file, false)) return;
      return json(res, 404, { error: '文件不存在' });
    }

    if (pathname.startsWith('/api/')) {
      const handled =
        (await authRoutes(req, res, routePath)) ||
        (await siteRoutes(req, res, routePath, user)) ||
        (await progressRoutes(req, res, routePath, user)) ||
        (await uploadRoutes(req, res, routePath)) ||
        notificationRoutes(req, res, routePath) ||
        staffTodo(req, res, routePath);
      if (!handled) json(res, 404, { error: '接口不存在' });
      return;
    }

    // 健康检查
    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, db: db.prepare('SELECT 1 AS x').get().x }));
    }

    // 静态资源（构建产物）
    if (!fs.existsSync(DIST_DIR)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(
        '<meta charset="utf-8"><body style="font-family:sans-serif;padding:40px;line-height:1.8">' +
        '<h2>后端已启动（端口 ' + PORT + '），但尚未构建前端。</h2>' +
        '<p>开发模式请运行 <code>npm run dev</code> 后访问 <a href="http://localhost:5173">http://localhost:5173</a>；<br>' +
        '或运行 <code>npm run build</code> 后刷新本页。</p></body>'
      );
    }
    if (pathname.startsWith('/assets/')) {
      const file = path.join(DIST_DIR, pathname);
      if (file.startsWith(DIST_DIR) && await serveStatic(req, res, file, true)) return;
    }
    const top = pathname === '/' ? '/index.html' : pathname;
    const candidate = path.join(DIST_DIR, top);
    if (top !== '/index.html' && candidate.startsWith(DIST_DIR) &&
        fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      if (await serveStatic(req, res, candidate, false)) return;
    }
    // SPA fallback
    await serveStatic(req, res, path.join(DIST_DIR, 'index.html'), false);
  } catch (err) {
    console.error('[server error]', err);
    if (!res.headersSent) json(res, 500, { error: err.message || '服务器内部错误' });
    else res.end();
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用，请设置 PORT=其他端口 启动，或释放该端口。`);
  } else {
    console.error('[server fatal]', err);
  }
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`\n  社区改造进度播报 · 模拟接口服务`);
  console.log(`  → http://localhost:${PORT}\n`);
});

// 兜底：任何未捕获异常都不再让进程崩溃
process.on('uncaughtException', (err) => console.error('[uncaughtException]', err));
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
