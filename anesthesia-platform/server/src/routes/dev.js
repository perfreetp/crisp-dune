import { Router } from 'express';
import { bumpCacheVersion } from '../db/sqlite.js';
import { ok } from '../lib/http.js';

const router = Router();

/**
 * 仅开发环境：模拟后端字典数据变更 -> 版本号抬升，
 * 前端版本化缓存的旧 key 随即失效，下次请求穿透回源。
 */
router.post('/dict-version/bump', (_req, res) => {
  const cacheVersion = bumpCacheVersion('dicts');
  return ok(res, { cacheVersion });
});

export default router;
