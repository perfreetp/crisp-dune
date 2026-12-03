import { db } from './db.js';
import { json, readBody, readCookies } from './util.js';

const SESSIONS = new Map();

export function getUser(req) {
  const cookies = readCookies(req);
  const token = cookies['cw_session'];
  if (!token) return null;
  const userId = SESSIONS.get(token);
  if (!userId) return null;
  return db.prepare('SELECT id, name, role, phone FROM users WHERE id = ?').get(userId) || null;
}

export function requireRole(req, res, roles) {
  const user = getUser(req);
  if (!user) {
    json(res, 401, { error: '未登录或登录已过期' });
    return null;
  }
  if (roles && !roles.includes(user.role)) {
    json(res, 403, { error: '当前身份无权执行该操作' });
    return null;
  }
  return user;
}

export async function authRoutes(req, res, routePath) {
  if (req.method === 'GET' && routePath === '/api/auth/me') {
    const user = getUser(req);
    if (!user) return json(res, 401, { error: '未登录' });
    return json(res, 200, user);
  }
  if (req.method === 'POST' && routePath === '/api/auth/login') {
    const body = await readBody(req);
    const user = db
      .prepare('SELECT id, name, role, phone FROM users WHERE id = ?')
      .get(Number(body.userId));
    if (!user) return json(res, 400, { error: '账号不存在' });
    const token = crypto.randomUUID();
    SESSIONS.set(token, user.id);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': `cw_session=${token}; Path=/; Max-Age=86400; SameSite=Lax`,
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(user));
    return true;
  }
  if (req.method === 'POST' && routePath === '/api/auth/logout') {
    const cookies = readCookies(req);
    if (cookies['cw_session']) SESSIONS.delete(cookies['cw_session']);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': 'cw_session=; Path=/; Max-Age=0',
    });
    res.end('{"ok":true}');
    return true;
  }
  if (req.method === 'GET' && routePath === '/api/auth/users') {
    // 登录页需要拉取演示账号列表，允许匿名访问
    const users = db.prepare('SELECT id, name, role, phone FROM users ORDER BY id').all();
    return json(res, 200, users);
  }
  return false;
}
