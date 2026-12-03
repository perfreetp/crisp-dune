import { Router } from 'express';
import { db, toCamel } from '../db/sqlite.js';
import { ok, ApiError } from '../lib/http.js';
import { authenticate, requireRole } from '../lib/auth.js';
import { patientOut } from '../serializers.js';

const router = Router();
router.use(authenticate);

const PONU = ['NONE', 'MILD', 'MODERATE', 'SEVERE'];

function followUpOut(row) {
  const c = toCamel(row);
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(c.patientId);
  const nurse = db.prepare('SELECT display_name FROM users WHERE id = ?').get(c.nurseId);
  return {
    id: c.id, recordId: c.recordId, patientId: c.patientId, window: c.window,
    painScore: c.painScore, ponu: c.ponu, note: c.note,
    nurseId: c.nurseId, nurseName: nurse ? nurse.display_name : '',
    createdAt: c.createdAt,
    patient: patientOut(patient),
  };
}

router.get('/', (req, res, next) => {
  try {
    const w = req.query.window;
    const rows = w
      ? db.prepare('SELECT * FROM follow_ups WHERE window = ? ORDER BY id DESC').all(w)
      : db.prepare('SELECT * FROM follow_ups ORDER BY id DESC').all();
    return ok(res, rows.map(followUpOut));
  } catch (e) { next(e); }
});

/** 复苏随访护士：术后 24h / 48h 镇痛评分（NRS 0-10）+ 恶心呕吐分级；同一记录同一时间窗仅一份 */
router.post('/', requireRole('NURSE_PACU'), (req, res, next) => {
  try {
    const b = req.body || {};
    if (!b.recordId || !['H24', 'H48'].includes(b.window)) throw new ApiError(422, 'recordId 与 window(H24|H48) 必填');
    const pain = Number(b.painScore);
    if (!Number.isInteger(pain) || pain < 0 || pain > 10) throw new ApiError(422, '镇痛评分必须为 0-10 整数');
    if (!PONU.includes(b.ponu)) throw new ApiError(422, '恶心呕吐分级非法');
    const record = db.prepare('SELECT * FROM anesthesia_records WHERE id = ?').get(b.recordId);
    if (!record) throw new ApiError(404, '麻醉记录单不存在');

    const existing = db.prepare('SELECT * FROM follow_ups WHERE record_id = ? AND window = ?').get(b.recordId, b.window);
    if (existing) {
      db.prepare('UPDATE follow_ups SET pain_score=?, ponu=?, note=?, nurse_id=? WHERE id=?')
        .run(pain, b.ponu, b.note || '', req.user.id, existing.id);
      return ok(res, followUpOut(db.prepare('SELECT * FROM follow_ups WHERE id = ?').get(existing.id)));
    }
    const info = db.prepare(
      `INSERT INTO follow_ups(record_id, patient_id, window, pain_score, ponu, note, nurse_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(b.recordId, record.patient_id, b.window, pain, b.ponu, b.note || '', req.user.id);
    return ok(res, followUpOut(db.prepare('SELECT * FROM follow_ups WHERE id = ?').get(info.lastInsertRowid)), 201);
  } catch (e) { next(e); }
});

export default router;
