import { Router } from 'express';
import { db, toCamel } from '../db/sqlite.js';
import { ok, ApiError } from '../lib/http.js';
import { authenticate, requireRole } from '../lib/auth.js';
import { patientOut } from '../serializers.js';

const router = Router();
router.use(authenticate);

const DIMENSIONS = ['activity', 'respiration', 'circulation', 'consciousness', 'spo2Score'];

function pacuOut(row) {
  const c = toCamel(row);
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(c.patientId);
  const nurse = c.nurseId ? db.prepare('SELECT display_name FROM users WHERE id = ?').get(c.nurseId) : null;
  return {
    id: c.id, recordId: c.recordId, patientId: c.patientId,
    activity: c.activity, respiration: c.respiration, circulation: c.circulation,
    consciousness: c.consciousness, spo2Score: c.spo2Score,
    totalScore: c.totalScore, conclusion: c.conclusion,
    dischargedAt: c.dischargedAt, nurseId: c.nurseId,
    nurseName: nurse ? nurse.display_name : null,
    createdAt: c.createdAt, updatedAt: c.updatedAt,
    patient: patientOut(patient),
  };
}

router.get('/', (_req, res, next) => {
  try {
    const rows = db.prepare('SELECT * FROM pacu_records ORDER BY id DESC').all();
    return ok(res, rows.map(pacuOut));
  } catch (e) { next(e); }
});

router.get('/by-record/:recordId', (req, res, next) => {
  try {
    const row = db.prepare('SELECT * FROM pacu_records WHERE record_id = ?').get(req.params.recordId);
    return ok(res, row ? pacuOut(row) : null);
  } catch (e) { next(e); }
});

/** 复苏随访护士：Aldrete 评分并开具出室结论（≥9 分方可出室，由后端给出提示性结论） */
router.post('/scores', requireRole('NURSE_PACU'), (req, res, next) => {
  try {
    const b = req.body || {};
    if (!b.recordId) throw new ApiError(422, 'recordId 必填');
    const record = db.prepare('SELECT * FROM anesthesia_records WHERE id = ?').get(b.recordId);
    if (!record) throw new ApiError(404, '麻醉记录单不存在');
    for (const d of DIMENSIONS) {
      if (![0, 1, 2].includes(b[d])) throw new ApiError(422, `${d} 取值必须为 0|1|2`);
    }
    const totalScore = DIMENSIONS.reduce((sum, d) => sum + b[d], 0);
    const autoConclusion = totalScore >= 9 ? 'Aldrete ≥ 9，符合出室标准' : 'Aldrete < 9，需继续复苏观察';
    const conclusion = b.conclusion ? `${b.conclusion}（系统判定：${autoConclusion}）` : autoConclusion;
    const dischargedAt = b.discharge && totalScore >= 9 ? new Date().toISOString() : null;

    const existing = db.prepare('SELECT * FROM pacu_records WHERE record_id = ?').get(b.recordId);
    if (existing) {
      db.prepare(
        `UPDATE pacu_records SET activity=?, respiration=?, circulation=?, consciousness=?, spo2_score=?,
         total_score=?, conclusion=?, discharged_at=COALESCE(?, discharged_at), nurse_id=?, updated_at=datetime('now')
         WHERE id=?`,
      ).run(b.activity, b.respiration, b.circulation, b.consciousness, b.spo2Score,
        totalScore, conclusion, dischargedAt, req.user.id, existing.id);
      return ok(res, pacuOut(db.prepare('SELECT * FROM pacu_records WHERE id = ?').get(existing.id)));
    }
    const info = db.prepare(
      `INSERT INTO pacu_records(record_id, patient_id, activity, respiration, circulation, consciousness,
        spo2_score, total_score, conclusion, discharged_at, nurse_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(b.recordId, record.patient_id, b.activity, b.respiration, b.circulation, b.consciousness,
      b.spo2Score, totalScore, conclusion, dischargedAt, req.user.id);
    return ok(res, pacuOut(db.prepare('SELECT * FROM pacu_records WHERE id = ?').get(info.lastInsertRowid)), 201);
  } catch (e) { next(e); }
});

export default router;
