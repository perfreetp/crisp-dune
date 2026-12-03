import { db } from './db.js';
import { json } from './util.js';
import { requireRole } from './auth.js';

function siteRow(row, userId) {
  if (!row) return null;
  const sub = userId
    ? db.prepare('SELECT 1 FROM subscriptions WHERE user_id = ? AND site_id = ?').get(userId, row.id)
    : null;
  const latest = db
    .prepare(
      `SELECT process_name, percent, status, created_at FROM progress
       WHERE site_id = ? ORDER BY created_at DESC, id DESC LIMIT 1`
    )
    .get(row.id);
  return { ...row, subscribed: !!sub, latestProgress: latest || null };
}

export async function siteRoutes(req, res, routePath, user) {
  if (!routePath.startsWith('/api/sites')) return false;

  // POST /api/sites/:id/subscribe | /unsubscribe
  const sub = routePath.match(/^\/api\/sites\/(\d+)\/(subscribe|unsubscribe)$/);
  if (sub && req.method === 'POST') {
    const me = requireRole(req, res, ['resident']);
    if (!me) return true;
    const siteId = Number(sub[1]);
    const site = db.prepare('SELECT id FROM sites WHERE id = ?').get(siteId);
    if (!site) return json(res, 404, { error: '工地不存在' });
    if (sub[2] === 'subscribe') {
      db.prepare('INSERT OR IGNORE INTO subscriptions (user_id, site_id, created_at) VALUES (?,?,?)')
        .run(me.id, siteId, new Date().toISOString());
    } else {
      db.prepare('DELETE FROM subscriptions WHERE user_id = ? AND site_id = ?').run(me.id, siteId);
    }
    return json(res, 200, { subscribed: sub[2] === 'subscribe' });
  }

  if (req.method !== 'GET') return false;

  if (routePath === '/api/sites') {
    const rows = db.prepare('SELECT * FROM sites ORDER BY id').all();
    return json(res, 200, rows.map((r) => siteRow(r, user?.id)));
  }
  const m = routePath.match(/^\/api\/sites\/(\d+)$/);
  if (m) {
    const row = db.prepare('SELECT * FROM sites WHERE id = ?').get(Number(m[1]));
    if (!row) return json(res, 404, { error: '工地不存在' });
    return json(res, 200, siteRow(row, user?.id));
  }

  return false;
}
