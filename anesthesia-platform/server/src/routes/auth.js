import { Router } from 'express';
import crypto from 'node:crypto';
import { db, getCacheVersion } from '../db/sqlite.js';
import { ok, ApiError } from '../lib/http.js';
import { signToken, verifyToken, hashPassword } from '../lib/jwt.js';
import { config } from '../config.js';
import { authenticate } from '../lib/auth.js';
import { userOut } from '../serializers.js';

const router = Router();

function issueTokenPair(user) {
  const accessToken = signToken({ sub: user.id, role: user.role }, config.accessTtl, 'access');
  const jti = crypto.randomUUID();
  const refreshToken = signToken({ sub: user.id, jti }, config.refreshTtl, 'refresh');
  db.prepare(
    'INSERT INTO refresh_tokens(user_id, token_jti, expires_at) VALUES (?, ?, ?)',
  ).run(user.id, jti, Date.now() + config.refreshTtl * 1000);
  return { accessToken, refreshToken, expiresIn: config.accessTtl };
}

router.post('/login', (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) throw new ApiError(422, '用户名和密码必填');
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!row || row.password_hash !== hashPassword(password)) {
      throw new ApiError(401, '用户名或密码错误');
    }
    const user = userOut(row);
    return ok(res, { tokens: issueTokenPair(row), user });
  } catch (e) { next(e); }
});

router.post('/refresh', (req, res, next) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) throw new ApiError(422, 'refreshToken 必填');
    let payload;
    try {
      payload = verifyToken(refreshToken, 'refresh');
    } catch {
      throw new ApiError(401, 'refresh token 无效或已过期，请重新登录');
    }
    const stored = db.prepare('SELECT * FROM refresh_tokens WHERE token_jti = ?').get(payload.jti);
    if (!stored || stored.revoked) throw new ApiError(401, 'refresh token 已被吊销，请重新登录');

    // 轮转：旧 refresh token 吊销，签发新对（短暂时间窗内的并发重放复用同一对，避免队列刷新互踩）
    const now = Date.now();
    if (stored.rotated_pair_json && now - (stored.rotated_at || 0) < 30000) {
      return ok(res, JSON.parse(stored.rotated_pair_json));
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user) throw new ApiError(401, '用户不存在');
    const pair = issueTokenPair(user);
    db.prepare('UPDATE refresh_tokens SET revoked = 1, rotated_at = ?, rotated_pair_json = ? WHERE id = ?')
      .run(now, JSON.stringify(pair), stored.id);
    return ok(res, pair);
  } catch (e) { next(e); }
});

router.post('/logout', authenticate, (req, res, next) => {
  try {
    // 吊销该用户所有有效 refresh token；access token 短 TTL，自然过期
    db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ? AND revoked = 0').run(req.user.id);
    return ok(res, null);
  } catch (e) { next(e); }
});

router.get('/me', authenticate, (req, res) => ok(res, req.user));

export default router;
