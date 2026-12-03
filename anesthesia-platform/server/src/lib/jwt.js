/**
 * 零依赖 JWT（HS256）实现，仅用于本演示平台。
 * 生产环境应替换为 aud/iss 校验完备的成熟库。
 */
import crypto from 'node:crypto';
import { config } from '../config.js';

function b64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function b64urlJson(obj) {
  return b64url(JSON.stringify(obj));
}

function sign(input) {
  return crypto.createHmac('sha256', config.jwtSecret).update(input).digest('base64url');
}

export function signToken(payload, ttlSeconds, tokenType) {
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' });
  const fullPayload = b64urlJson({
    ...payload,
    type: tokenType,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  });
  const signature = sign(`${header}.${fullPayload}`);
  return `${header}.${fullPayload}.${signature}`;
}

export function verifyToken(token, expectedType) {
  if (!token || typeof token !== 'string') throw new Error('令牌缺失');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('令牌格式错误');
  const [header, payload, signature] = parts;
  const expectedSig = sign(`${header}.${payload}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('令牌签名无效');
  }
  const data = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  if (data.type !== expectedType) throw new Error('令牌类型不匹配');
  if (data.exp * 1000 <= Date.now()) {
    const err = new Error('令牌已过期');
    err.code = 'TOKEN_EXPIRED';
    throw err;
  }
  return data;
}

export function hashPassword(raw) {
  return crypto.createHash('sha256').update(`${raw}::${config.jwtSecret}`).digest('hex');
}
