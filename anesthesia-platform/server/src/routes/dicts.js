import { Router } from 'express';
import { db, getCacheVersion, toCamel } from '../db/sqlite.js';
import { ok } from '../lib/http.js';
import { authenticate } from '../lib/auth.js';

const router = Router();

/** 评估字典 + 药品目录打包返回，带整体 cacheVersion */
router.get('/bundle', authenticate, (_req, res) => {
  const asa = db.prepare('SELECT * FROM dict_asa ORDER BY sort_order').all().map(toCamel);
  const airway = db.prepare('SELECT * FROM dict_airway ORDER BY sort_order').all().map((r) => {
    const c = toCamel(r);
    return { code: c.code, label: c.label, category: c.category, riskLevel: c.riskLevel, sortOrder: c.sortOrder };
  });
  const drugs = db.prepare('SELECT * FROM dict_drugs WHERE enabled = 1 ORDER BY category, id').all().map((r) => {
    const c = toCamel(r);
    return {
      id: c.id, name: c.name, spec: c.spec, unit: c.unit, category: c.category,
      commonDose: c.commonDose, enabled: true,
    };
  });
  // 三类字典任一版本变更都会抬升整体版本。
  // 版本号形如 v<时间戳>，必须按数值取最大，不能用字符串字典序
  // （字典序下 v...980611 会错误地大于 v...032377）。
  const versions = ['dicts', 'asa', 'airway', 'drugs']
    .map(getCacheVersion)
    .map((v) => parseInt(v.replace(/^v/, ''), 10));
  const maxTs = Math.max(...versions);
  const cacheVersion = `v${maxTs}`;
  return ok(res, { asa, airway, drugs, cacheVersion });
});

export default router;
