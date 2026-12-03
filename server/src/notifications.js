import { db } from './db.js';
import { json } from './util.js';
import { requireRole } from './auth.js';

export function notificationRoutes(req, res, routePath) {
  if (!routePath.startsWith('/api/notifications')) return false;
  const me = requireRole(req, res, ['resident']);
  if (!me) return true;

  if (req.method === 'GET' && routePath === '/api/notifications') {
    const rows = db
      .prepare(
        `SELECT n.*, s.name AS site_name
         FROM notifications n JOIN sites s ON s.id = n.site_id
         WHERE n.user_id = ? ORDER BY n.created_at DESC, n.id DESC LIMIT 100`
      )
      .all(me.id);
    const unread = db
      .prepare('SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(me.id).c;
    return json(res, 200, { items: rows, unread });
  }

  const readOne = routePath.match(/^\/api\/notifications\/(\d+)\/read$/);
  if (req.method === 'POST' && readOne) {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
      .run(Number(readOne[1]), me.id);
    return json(res, 200, { ok: true });
  }

  if (req.method === 'POST' && routePath === '/api/notifications/read-all') {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(me.id);
    return json(res, 200, { ok: true });
  }
  return false;
}

/** 工作人员待办计数（待核验单据数、待回复问题数） */
export function staffTodo(req, res, routePath) {
  if (req.method !== 'GET' || routePath !== '/api/staff/todo') return false;
  const me = requireRole(req, res, ['staff']);
  if (!me) return true;
  const pending = db.prepare("SELECT COUNT(*) c FROM progress WHERE status = 'pending_verify'").get().c;
  const unanswered = db.prepare('SELECT COUNT(*) c FROM questions WHERE answer IS NULL').get().c;
  return json(res, 200, { pending, unanswered });
}
