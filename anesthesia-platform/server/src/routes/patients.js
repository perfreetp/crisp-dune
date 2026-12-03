import { Router } from 'express';
import { db, bumpCacheVersion } from '../db/sqlite.js';
import { ok, ApiError } from '../lib/http.js';
import { authenticate } from '../lib/auth.js';
import { patientOut } from '../serializers.js';

const router = Router();
router.use(authenticate);

router.get('/', (req, res, next) => {
  try {
    const keyword = (req.query.keyword || '').trim();
    const rows = keyword
      ? db.prepare(
          `SELECT * FROM patients
           WHERE name LIKE ? OR mrn LIKE ? OR ward LIKE ?
           ORDER BY scheduled_at DESC, id DESC`,
        ).all(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`)
      : db.prepare('SELECT * FROM patients ORDER BY scheduled_at DESC, id DESC').all();
    return ok(res, rows.map(patientOut));
  } catch (e) { next(e); }
});

router.get('/:id', (req, res, next) => {
  try {
    const row = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
    if (!row) throw new ApiError(404, '患者不存在');
    return ok(res, patientOut(row));
  } catch (e) { next(e); }
});

/** 内置种子数据用（seed.js 直接写库），此处保留一个最小创建入口便于联调 */
router.post('/', (req, res, next) => {
  try {
    const { name, gender, age, mrn, ward = '', diagnosis = '', surgeryName = '', scheduledAt = null } = req.body || {};
    if (!name || !['M', 'F'].includes(gender) || !age || !mrn) {
      throw new ApiError(422, 'name/gender/age/mrn 必填且合法');
    }
    const info = db.prepare(
      `INSERT INTO patients(name, gender, age, mrn, ward, diagnosis, surgery_name, scheduled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(name, gender, age, mrn, ward, diagnosis, surgeryName, scheduledAt);
    bumpCacheVersion('patients');
    const row = db.prepare('SELECT * FROM patients WHERE id = ?').get(info.lastInsertRowid);
    return ok(res, patientOut(row), 201);
  } catch (e) { next(e); }
});

export default router;
