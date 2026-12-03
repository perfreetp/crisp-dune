import { Router } from 'express';
import { db, toCamel } from '../db/sqlite.js';
import { ok, ApiError } from '../lib/http.js';
import { authenticate, requireRole } from '../lib/auth.js';
import { patientOut } from '../serializers.js';

const router = Router();
router.use(authenticate);

function loadAssessment(id) {
  const row = db.prepare('SELECT * FROM preop_assessments WHERE id = ?').get(id);
  if (!row) throw new ApiError(404, '术前评估单不存在');
  return row;
}

function assessmentOut(row) {
  const c = toCamel(row);
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(c.patientId);
  const creator = db.prepare('SELECT display_name FROM users WHERE id = ?').get(c.createdBy);
  return {
    id: c.id,
    patientId: c.patientId,
    asaGrade: c.asaGrade,
    airwayCodes: JSON.parse(c.airwayCodes || '[]'),
    allergyHistory: c.allergyHistory,
    anesthesiaPlan: c.anesthesiaPlan,
    status: c.status,
    createdBy: c.createdBy,
    createdByName: creator ? creator.display_name : '',
    reviewerId: c.reviewerId,
    reviewComment: c.reviewComment,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    patient: patientOut(patient),
  };
}

router.get('/', (req, res, next) => {
  try {
    const status = req.query.status;
    const rows = status
      ? db.prepare('SELECT * FROM preop_assessments WHERE status = ? ORDER BY id DESC').all(status)
      : db.prepare('SELECT * FROM preop_assessments ORDER BY id DESC').all();
    return ok(res, rows.map(assessmentOut));
  } catch (e) { next(e); }
});

router.get('/:id', (req, res, next) => {
  try { return ok(res, assessmentOut(loadAssessment(req.params.id))); }
  catch (e) { next(e); }
});

/** 麻醉医生创建术前评估（草稿） */
router.post('/', requireRole('ANESTHESIOLOGIST'), (req, res, next) => {
  try {
    const { patientId, asaGrade, airwayCodes = [], allergyHistory = '', anesthesiaPlan = '' } = req.body || {};
    const validGrades = ['I', 'II', 'III', 'IV', 'V', 'VI'];
    if (!patientId || !validGrades.includes(asaGrade)) {
      throw new ApiError(422, 'patientId 与合法 ASA 分级必填');
    }
    if (!Array.isArray(airwayCodes)) throw new ApiError(422, '气道评估编码必须是数组');
    const info = db.prepare(
      `INSERT INTO preop_assessments(patient_id, asa_grade, airway_codes, allergy_history, anesthesia_plan, status, created_by)
       VALUES (?, ?, ?, ?, ?, 'DRAFT', ?)`,
    ).run(patientId, asaGrade, JSON.stringify(airwayCodes), allergyHistory, anesthesiaPlan, req.user.id);
    return ok(res, assessmentOut(loadAssessment(info.lastInsertRowid)), 201);
  } catch (e) { next(e); }
});

/** 提交上级审签：DRAFT/REJECTED -> SUBMITTED */
router.post('/:id/submit', requireRole('ANESTHESIOLOGIST'), (req, res, next) => {
  try {
    const row = loadAssessment(req.params.id);
    if (!['DRAFT', 'REJECTED'].includes(row.status)) {
      throw new ApiError(409, `当前状态 ${row.status} 不可提交`);
    }
    db.prepare("UPDATE preop_assessments SET status = 'SUBMITTED', updated_at = datetime('now') WHERE id = ?").run(row.id);
    return ok(res, assessmentOut(loadAssessment(row.id)));
  } catch (e) { next(e); }
});

/** 上级医生审签：SUBMITTED -> APPROVED / REJECTED */
router.post('/:id/review', requireRole('ANESTHESIOLOGIST'), (req, res, next) => {
  try {
    const { approved, comment = '' } = req.body || {};
    if (typeof approved !== 'boolean') throw new ApiError(422, 'approved 必须为布尔值');
    const row = loadAssessment(req.params.id);
    if (row.status !== 'SUBMITTED') throw new ApiError(409, '仅 SUBMITTED 状态的评估单可审签');
    db.prepare(
      `UPDATE preop_assessments
       SET status = ?, reviewer_id = ?, review_comment = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(approved ? 'APPROVED' : 'REJECTED', req.user.id, comment, row.id);
    return ok(res, assessmentOut(loadAssessment(row.id)));
  } catch (e) { next(e); }
});

export default router;
