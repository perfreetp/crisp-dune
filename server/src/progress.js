import { db } from './db.js';
import { json, readBody, now, buildSummary } from './util.js';
import { requireRole } from './auth.js';

const PAGE_SIZE = 15;

function photosOf(progressId) {
  return db.prepare('SELECT id, url, original_name, mime, size FROM photos WHERE progress_id = ? ORDER BY id')
    .all(progressId);
}

function hydrate(row, viewerId) {
  if (!row) return null;
  const likeCount = db.prepare('SELECT COUNT(*) c FROM likes WHERE progress_id = ?').get(row.id).c;
  const liked = viewerId
    ? !!db.prepare('SELECT 1 FROM likes WHERE progress_id = ? AND user_id = ?').get(row.id, viewerId)
    : false;
  const questions = db
    .prepare(
      `SELECT q.*, u.name AS user_name, a.name AS answer_user_name
       FROM questions q
       JOIN users u ON u.id = q.user_id
       LEFT JOIN users a ON a.id = q.answer_user_id
       WHERE q.progress_id = ? ORDER BY q.id`
    )
    .all(row.id);
  const author = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(row.author_id);
  const verifier = row.verifier_id
    ? db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(row.verifier_id)
    : null;
  const site = db.prepare('SELECT id, name, address FROM sites WHERE id = ?').get(row.site_id);
  return {
    ...row,
    site,
    author,
    verifier,
    photos: photosOf(row.id),
    likeCount,
    liked,
    questions,
  };
}

/** 核验通过后，向该工地的订阅居民推送通知 */
function fanOutNotifications(progress) {
  const subs = db.prepare('SELECT user_id FROM subscriptions WHERE site_id = ?').all(progress.site_id);
  const insert = db.prepare(
    `INSERT INTO notifications (user_id, site_id, progress_id, process_name, change_summary, is_read, created_at)
     VALUES (?,?,?,?,?,0,?)`
  );
  const t = now();
  for (const s of subs) {
    insert.run(s.user_id, progress.site_id, progress.id, progress.process_name, progress.change_summary, t);
  }
}

export async function progressRoutes(req, res, routePath, user) {
  // ---- 列表：GET /api/progress?siteId=&status=&cursor= ----
  const listMatch = routePath.match(/^\/api\/progress(?:\?.*)?$/);
  if (req.method === 'GET' && listMatch) {
    const url = new URL(routePath, 'http://local');
    const siteId = url.searchParams.get('siteId');
    const status = url.searchParams.get('status');
    const cursor = url.searchParams.get('cursor');
    const includeAll = url.searchParams.get('all') === '1';

    const where = [];
    const params = [];
    if (siteId) { where.push('p.site_id = ?'); params.push(Number(siteId)); }
    // 居民端只看已通过；施工员/工作人员可看全部或按状态过滤
    if (!includeAll || user?.role === 'resident') {
      where.push("p.status = 'approved'");
    } else if (status) {
      where.push('p.status = ?');
      params.push(status);
    }
    if (cursor) {
      where.push('(p.created_at, p.id) < (?, ?)');
      const [cAt, cId] = cursor.split('|');
      params.push(cAt, Number(cId));
    }
    const rows = db
      .prepare(
        `SELECT p.* FROM progress p
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY p.created_at DESC, p.id DESC LIMIT ${PAGE_SIZE + 1}`
      )
      .all(...params);
    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    const items = page.map((r) => hydrate(r, user?.id));
    const last = page[page.length - 1];
    return json(res, 200, {
      items,
      hasMore,
      nextCursor: last && hasMore ? `${last.created_at}|${last.id}` : null,
      pageSize: PAGE_SIZE,
    });
  }

  // ---- 详情 ----
  const detail = routePath.match(/^\/api\/progress\/(\d+)$/);
  if (req.method === 'GET' && detail) {
    const row = db.prepare('SELECT * FROM progress WHERE id = ?').get(Number(detail[1]));
    if (!row) return json(res, 404, { error: '进度单据不存在' });
    if (row.status !== 'approved' && user?.role === 'resident') {
      return json(res, 403, { error: '该单据尚未发布' });
    }
    return json(res, 200, hydrate(row, user?.id));
  }

  // ---- 创建（施工员）----
  if (req.method === 'POST' && routePath === '/api/progress') {
    const me = requireRole(req, res, ['worker']);
    if (!me) return true;
    const body = await readBody(req);
    const siteId = Number(body.siteId);
    const percent = Number(body.percent);
    const site = db.prepare('SELECT * FROM sites WHERE id = ?').get(siteId);
    if (!site) return json(res, 404, { error: '工地不存在' });
    if (!body.processName || !String(body.processName).trim()) {
      return json(res, 400, { error: '工序名不能为空' });
    }
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
      return json(res, 400, { error: '完成百分比需为 0–100 的整数' });
    }
    if (!body.expectedFinishDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.expectedFinishDate)) {
      return json(res, 400, { error: '预计完成日格式应为 YYYY-MM-DD' });
    }
    const photos = Array.isArray(body.photos) ? body.photos : [];
    if (!photos.length) return json(res, 400, { error: '至少上传一张现场照片' });
    for (const p of photos) {
      if (p.photoId) {
        const exist = db
          .prepare('SELECT id FROM photos WHERE id = ? AND progress_id IS NULL')
          .get(Number(p.photoId));
        if (!exist) return json(res, 400, { error: `照片 ${p.photoId} 未完成上传或已被使用` });
      } else if (!p?.url || !String(p.url).startsWith('/uploads/')) {
        return json(res, 400, { error: '照片未完成上传' });
      }
    }

    const t = now();
    const summary = buildSummary(siteId, body.processName.trim(), percent, body.expectedFinishDate, db);
    const status = body.draft ? 'in_progress' : 'pending_verify';
    const result = db
      .prepare(
        `INSERT INTO progress (site_id, process_name, percent, expected_finish_date, status,
           change_summary, author_id, created_at)
         VALUES (?,?,?,?,?,?,?,?)`
      )
      .run(siteId, body.processName.trim(), percent, body.expectedFinishDate, status, summary, me.id, t);
    const progressId = Number(result.lastInsertRowid);
    const insertPhoto = db.prepare(
      'INSERT INTO photos (progress_id, url, original_name, mime, size, created_at) VALUES (?,?,?,?,?,?)'
    );
    for (const p of photos) {
      if (p.photoId) {
        // 分片上传已登记的照片：关联到本单据
        db.prepare('UPDATE photos SET progress_id = ?, created_at = ? WHERE id = ? AND progress_id IS NULL')
          .run(progressId, t, Number(p.photoId));
      } else {
        insertPhoto.run(progressId, p.url, p.originalName ?? null, p.mime ?? null, p.size ?? null, t);
      }
    }
    const row = db.prepare('SELECT * FROM progress WHERE id = ?').get(progressId);
    return json(res, 201, hydrate(row, me.id));
  }

  // ---- 核验（社区工作人员）----
  const verify = routePath.match(/^\/api\/progress\/(\d+)\/verify$/);
  if (req.method === 'POST' && verify) {
    const me = requireRole(req, res, ['staff']);
    if (!me) return true;
    const row = db.prepare('SELECT * FROM progress WHERE id = ?').get(Number(verify[1]));
    if (!row) return json(res, 404, { error: '进度单据不存在' });
    if (row.status !== 'pending_verify') {
      return json(res, 409, { error: `当前状态为「${statusText(row.status)}」，不可核验` });
    }
    const body = await readBody(req);
    const t = now();
    if (body.action === 'reject') {
      if (!body.reason || !String(body.reason).trim()) {
        return json(res, 400, { error: '驳回必须填写原因' });
      }
      db.prepare(
        'UPDATE progress SET status = ?, reject_reason = ?, verifier_id = ?, verified_at = ? WHERE id = ?'
      ).run('rejected', String(body.reason).trim(), me.id, t, row.id);
    } else {
      db.prepare(
        'UPDATE progress SET status = ?, verifier_id = ?, verified_at = ?, reject_reason = NULL WHERE id = ?'
      ).run('approved', me.id, t, row.id);
      fanOutNotifications({ ...row, status: 'approved', verified_at: t });
    }
    return json(res, 200, hydrate(db.prepare('SELECT * FROM progress WHERE id = ?').get(row.id), me.id));
  }

  // ---- 点赞 / 取消点赞（居民）----
  const like = routePath.match(/^\/api\/progress\/(\d+)\/like$/);
  if (req.method === 'POST' && like) {
    const me = requireRole(req, res, ['resident']);
    if (!me) return true;
    const pid = Number(like[1]);
    const row = db.prepare('SELECT id, status FROM progress WHERE id = ?').get(pid);
    if (!row) return json(res, 404, { error: '进度单据不存在' });
    const existing = db.prepare('SELECT id FROM likes WHERE user_id = ? AND progress_id = ?').get(me.id, pid);
    if (existing) {
      db.prepare('DELETE FROM likes WHERE id = ?').run(existing.id);
    } else {
      db.prepare('INSERT INTO likes (user_id, progress_id, created_at) VALUES (?,?,?)').run(me.id, pid, now());
    }
    const likeCount = db.prepare('SELECT COUNT(*) c FROM likes WHERE progress_id = ?').get(pid).c;
    return json(res, 200, { liked: !existing, likeCount });
  }

  // ---- 提问（居民）----
  const ask = routePath.match(/^\/api\/progress\/(\d+)\/questions$/);
  if (req.method === 'POST' && ask) {
    const me = requireRole(req, res, ['resident']);
    if (!me) return true;
    const pid = Number(ask[1]);
    const row = db.prepare('SELECT id FROM progress WHERE id = ? AND status = ?').get(pid, 'approved');
    if (!row) return json(res, 404, { error: '已发布的进度单据不存在' });
    const body = await readBody(req);
    if (!body.content || !String(body.content).trim()) {
      return json(res, 400, { error: '问题内容不能为空' });
    }
    const result = db
      .prepare('INSERT INTO questions (progress_id, user_id, content, created_at) VALUES (?,?,?,?)')
      .run(pid, me.id, String(body.content).trim().slice(0, 500), now());
    const q = db
      .prepare(
        `SELECT q.*, u.name AS user_name, a.name AS answer_user_name
         FROM questions q JOIN users u ON u.id = q.user_id
         LEFT JOIN users a ON a.id = q.answer_user_id WHERE q.id = ?`
      )
      .get(Number(result.lastInsertRowid));
    return json(res, 201, q);
  }

  // ---- 回复问题（社区工作人员）----
  const answer = routePath.match(/^\/api\/questions\/(\d+)\/answer$/);
  if (req.method === 'POST' && answer) {
    const me = requireRole(req, res, ['staff']);
    if (!me) return true;
    const q = db.prepare('SELECT * FROM questions WHERE id = ?').get(Number(answer[1]));
    if (!q) return json(res, 404, { error: '问题不存在' });
    if (q.answer) return json(res, 409, { error: '该问题已回复' });
    const body = await readBody(req);
    if (!body.answer || !String(body.answer).trim()) {
      return json(res, 400, { error: '回复内容不能为空' });
    }
    const t = now();
    db.prepare('UPDATE questions SET answer = ?, answer_user_id = ?, answered_at = ? WHERE id = ?')
      .run(String(body.answer).trim().slice(0, 500), me.id, t, q.id);
    const fresh = db
      .prepare(
        `SELECT q.*, u.name AS user_name, a.name AS answer_user_name
         FROM questions q JOIN users u ON u.id = q.user_id
         LEFT JOIN users a ON a.id = q.answer_user_id WHERE q.id = ?`
      )
      .get(q.id);
    return json(res, 200, fresh);
  }

  return false;
}

export function statusText(status) {
  return {
    in_progress: '施工中',
    pending_verify: '待核验',
    approved: '已通过',
    rejected: '已驳回',
  }[status] || status;
}
