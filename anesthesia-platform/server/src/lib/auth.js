/**
 * 认证与角色中间件
 */
import { verifyToken } from './jwt.js';
import { ApiError } from './http.js';
import { db } from '../db/sqlite.js';

export function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const payload = verifyToken(token, 'access');
    const user = db.prepare('SELECT id, username, display_name, role FROM users WHERE id = ?').get(payload.sub);
    if (!user) throw new ApiError(401, '用户不存在或已停用');
    req.user = {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role,
    };
    next();
  } catch (err) {
    if (err instanceof ApiError) return next(err);
    const e = new ApiError(401, err.code === 'TOKEN_EXPIRED' ? 'access token 已过期' : '认证无效');
    e.expired = err.code === 'TOKEN_EXPIRED';
    next(e);
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new ApiError(401, '未认证'));
    if (roles.length && !roles.includes(req.user.role)) {
      return next(new ApiError(403, `角色 ${req.user.role} 无权执行该操作`));
    }
    next();
  };
}
