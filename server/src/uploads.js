/**
 * 分片上传 + 断点续传协议（零依赖）
 *  POST /api/uploads/init        初始化会话，返回 uploadId、已收分片（断点恢复）
 *  POST /api/uploads/:id/chunk/:n  上传第 n 片（二进制 body），幂等
 *  POST /api/uploads/:id/complete 合并分片，登记 photos 暂存记录，返回 url
 *  GET  /api/uploads/:id/status   查询进度（离线恢复时对账）
 * 已合并文件落在 uploads/，分片临时文件落在 uploads/tmp/<uploadId>/
 */
import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOAD_DIR, TMP_DIR } from './db.js';
import { json, readBody, now, uid } from './util.js';
import { requireRole } from './auth.js';

const MAX_CHUNK = 2 * 1024 * 1024; // 单片上限 2MB

function sessionDir(uploadId) {
  return path.join(TMP_DIR, uploadId);
}

function getSession(uploadId) {
  return db.prepare('SELECT * FROM upload_sessions WHERE upload_id = ?').get(uploadId);
}

function receivedChunks(row) {
  return row.received_chunks ? row.received_chunks.split(',').filter(Boolean).map(Number) : [];
}

function readRawChunk(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_CHUNK + 1024) {
        reject(new Error('分片超过 2MB 上限'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function uploadRoutes(req, res, routePath) {
  if (!routePath.startsWith('/api/uploads')) return false;
  const me = requireRole(req, res, ['worker']);
  if (!me) return true;

  // 初始化（幂等：相同 clientFileKey 直接返回旧会话，实现“不重复上传”）
  if (req.method === 'POST' && routePath === '/api/uploads/init') {
    const body = await readBody(req);
    const total = Number(body.totalSize);
    const chunkSize = Number(body.chunkSize);
    if (!total || total <= 0 || total > 50 * 1024 * 1024) {
      return json(res, 400, { error: '文件大小需在 1B–50MB 之间' });
    }
    if (!chunkSize || chunkSize > MAX_CHUNK) {
      return json(res, 400, { error: `分片大小非法（上限 ${MAX_CHUNK}B）` });
    }
    const existing = body.clientFileKey
      ? db.prepare('SELECT * FROM upload_sessions WHERE upload_id = ?').get(String(body.clientFileKey))
      : null;
    if (existing) {
      return json(res, 200, {
        uploadId: existing.upload_id,
        received: receivedChunks(existing),
        totalChunks: Math.ceil(existing.total_size / existing.chunk_size),
        status: existing.status,
        photoId: existing.photo_id ?? null,
      });
    }
    const uploadId = body.clientFileKey ? String(body.clientFileKey) : uid();
    const t = now();
    db.prepare(
      `INSERT INTO upload_sessions (upload_id, filename, mime, total_size, chunk_size, received_chunks, status, created_at, updated_at)
       VALUES (?,?,?,?,?, '', 'uploading', ?, ?)`
    ).run(uploadId, String(body.filename || 'photo'), body.mime || 'application/octet-stream', total, chunkSize, t, t);
    fs.mkdirSync(sessionDir(uploadId), { recursive: true });
    return json(res, 201, {
      uploadId,
      received: [],
      totalChunks: Math.ceil(total / chunkSize),
      status: 'uploading',
      photoId: null,
    });
  }

  const chunkMatch = routePath.match(/^\/api\/uploads\/([\w-]+)\/chunk\/(\d+)$/);
  if (req.method === 'POST' && chunkMatch) {
    const row = getSession(chunkMatch[1]);
    if (!row) return json(res, 404, { error: '上传会话不存在，请重新初始化' });
    if (row.status === 'completed') {
      return json(res, 200, { uploadId: row.upload_id, received: receivedChunks(row), status: 'completed' });
    }
    const index = Number(chunkMatch[2]);
    const totalChunks = Math.ceil(row.total_size / row.chunk_size);
    if (!Number.isInteger(index) || index < 0 || index >= totalChunks) {
      return json(res, 400, { error: '分片序号越界' });
    }
    const buf = await readRawChunk(req);
    // 幂等：已收到的分片直接 ACK，不重复落盘
    const had = receivedChunks(row);
    if (!had.includes(index)) {
      fs.writeFileSync(path.join(sessionDir(row.upload_id), `${index}.part`), buf);
      const next = [...had, index].sort((a, b) => a - b).join(',');
      db.prepare('UPDATE upload_sessions SET received_chunks = ?, updated_at = ? WHERE upload_id = ?')
        .run(next, now(), row.upload_id);
    }
    const fresh = getSession(row.upload_id);
    return json(res, 200, {
      uploadId: row.upload_id,
      received: receivedChunks(fresh),
      totalChunks,
      status: 'uploading',
    });
  }

  const statusMatch = routePath.match(/^\/api\/uploads\/([\w-]+)\/status$/);
  if (req.method === 'GET' && statusMatch) {
    const row = getSession(statusMatch[1]);
    if (!row) return json(res, 404, { error: '上传会话不存在' });
    return json(res, 200, {
      uploadId: row.upload_id,
      received: receivedChunks(row),
      totalChunks: Math.ceil(row.total_size / row.chunk_size),
      status: row.status,
      photoId: row.photo_id ?? null,
      url: row.status === 'completed'
        ? db.prepare('SELECT url FROM photos WHERE id = ?').get(row.photo_id)?.url ?? null
        : null,
    });
  }

  const completeMatch = routePath.match(/^\/api\/uploads\/([\w-]+)\/complete$/);
  if (req.method === 'POST' && completeMatch) {
    const row = getSession(completeMatch[1]);
    if (!row) return json(res, 404, { error: '上传会话不存在' });
    if (row.status === 'completed') {
      const p = db.prepare('SELECT * FROM photos WHERE id = ?').get(row.photo_id);
      return json(res, 200, { photo: p, reused: true });
    }
    const totalChunks = Math.ceil(row.total_size / row.chunk_size);
    const got = new Set(receivedChunks(row));
    const missing = [];
    for (let i = 0; i < totalChunks; i++) if (!got.has(i)) missing.push(i);
    if (missing.length) return json(res, 409, { error: '分片不完整', missing });

    const ext = (path.extname(row.filename) || '.bin').toLowerCase().replace(/[^.\w]/g, '').slice(0, 8);
    const finalName = `${uid()}${ext}`;
    const finalPath = path.join(UPLOAD_DIR, finalName);
    const out = fs.createWriteStream(finalPath);
    for (let i = 0; i < totalChunks; i++) {
      const part = fs.readFileSync(path.join(sessionDir(row.upload_id), `${i}.part`));
      out.write(part);
    }
    await new Promise((r) => out.end(r));
    const stat = fs.statSync(finalPath);
    if (stat.size !== row.total_size) {
      fs.rmSync(finalPath, { force: true });
      return json(res, 409, { error: '合并后文件大小不一致，请重新上传' });
    }
    const t = now();
    const result = db
      .prepare(
        'INSERT INTO photos (progress_id, url, original_name, mime, size, created_at) VALUES (NULL,?,?,?,?,?)'
      )
      .run(`/uploads/${finalName}`, row.filename, row.mime, row.total_size, t);
    const photoId = Number(result.lastInsertRowid);
    db.prepare(
      "UPDATE upload_sessions SET status = 'completed', photo_id = ?, updated_at = ? WHERE upload_id = ?"
    ).run(photoId, t, row.upload_id);
    fs.rmSync(sessionDir(row.upload_id), { recursive: true, force: true });
    const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(photoId);
    return json(res, 201, { photo, reused: false });
  }

  return false;
}
