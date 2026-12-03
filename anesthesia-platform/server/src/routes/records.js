import { Router } from 'express';
import { db, toCamel } from '../db/sqlite.js';
import { ok, ApiError } from '../lib/http.js';
import { authenticate, requireRole } from '../lib/auth.js';
import { patientOut } from '../serializers.js';

const router = Router();
router.use(authenticate);

function recordOut(row) {
  const c = toCamel(row);
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(c.patientId);
  return {
    id: c.id,
    patientId: c.patientId,
    assessmentId: c.assessmentId,
    anesthesiaType: c.anesthesiaType,
    status: c.status,
    startTime: c.startTime,
    endTime: c.endTime,
    createdAt: c.createdAt,
    patient: patientOut(patient),
  };
}

function loadRecord(id) {
  const row = db.prepare('SELECT * FROM anesthesia_records WHERE id = ?').get(id);
  if (!row) throw new ApiError(404, '麻醉记录单不存在');
  return row;
}

router.get('/', (_req, res, next) => {
  try {
    const rows = db.prepare('SELECT * FROM anesthesia_records ORDER BY id DESC').all();
    return ok(res, rows.map(recordOut));
  } catch (e) { next(e); }
});

router.post('/', requireRole('ANESTHESIOLOGIST', 'NURSE_OR'), (req, res, next) => {
  try {
    const { patientId, assessmentId = null, anesthesiaType = '全身麻醉' } = req.body || {};
    if (!patientId) throw new ApiError(422, 'patientId 必填');
    const patient = db.prepare('SELECT id FROM patients WHERE id = ?').get(patientId);
    if (!patient) throw new ApiError(404, '患者不存在');
    if (assessmentId) {
      const a = db.prepare('SELECT * FROM preop_assessments WHERE id = ?').get(assessmentId);
      if (!a) throw new ApiError(404, '关联的术前评估单不存在');
      if (a.status !== 'APPROVED') throw new ApiError(409, '术前评估单尚未审签通过，不能开立麻醉记录');
    }
    const info = db.prepare(
      `INSERT INTO anesthesia_records(patient_id, assessment_id, anesthesia_type, status)
       VALUES (?, ?, ?, 'PLANNED')`,
    ).run(patientId, assessmentId, anesthesiaType);
    return ok(res, recordOut(loadRecord(info.lastInsertRowid)), 201);
  } catch (e) { next(e); }
});

/** 时间轴：生命体征 + 给药事件合并返回（前端按可调间隔轮询此接口） */
router.get('/:id/timeline', (req, res, next) => {
  try {
    const record = loadRecord(req.params.id);
    const vitals = db.prepare('SELECT * FROM vitals_events WHERE record_id = ? ORDER BY event_time, id').all(record.id)
      .map((r) => {
        const c = toCamel(r);
        return {
          id: c.id, recordId: c.recordId, eventTime: c.eventTime,
          hr: c.hr, sbp: c.sbp, dbp: c.dbp, spo2: c.spo2, rr: c.rr, etco2: c.etco2, note: c.note,
        };
      });
    const medications = db.prepare('SELECT * FROM medication_events WHERE record_id = ? ORDER BY event_time, id').all(record.id)
      .map((r) => {
        const c = toCamel(r);
        return {
          id: c.id, recordId: c.recordId, eventTime: c.eventTime,
          drugId: c.drugId, drugName: c.drugName, dose: c.dose, unit: c.unit, route: c.route, note: c.note,
        };
      });
    return ok(res, { record: recordOut(record), vitals, medications, serverTime: new Date().toISOString() });
  } catch (e) { next(e); }
});

router.post('/:id/vitals', requireRole('ANESTHESIOLOGIST', 'NURSE_OR'), (req, res, next) => {
  try {
    const record = loadRecord(req.params.id);
    const b = req.body || {};
    if (!b.eventTime) throw new ApiError(422, 'eventTime 必填');
    const info = db.prepare(
      `INSERT INTO vitals_events(record_id, event_time, hr, sbp, dbp, spo2, rr, etco2, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(record.id, b.eventTime, n(b.hr), n(b.sbp), n(b.dbp), n(b.spo2), n(b.rr), n(b.etco2), b.note || '');
    const row = db.prepare('SELECT * FROM vitals_events WHERE id = ?').get(info.lastInsertRowid);
    const c = toCamel(row);
    return ok(res, {
      id: c.id, recordId: c.recordId, eventTime: c.eventTime,
      hr: c.hr, sbp: c.sbp, dbp: c.dbp, spo2: c.spo2, rr: c.rr, etco2: c.etco2, note: c.note,
    }, 201);
  } catch (e) { next(e); }
});

router.post('/:id/medications', requireRole('ANESTHESIOLOGIST', 'NURSE_OR'), (req, res, next) => {
  try {
    const record = loadRecord(req.params.id);
    const b = req.body || {};
    if (!b.eventTime || !b.drugId || b.dose == null || !b.route) {
      throw new ApiError(422, 'eventTime/drugId/dose/route 必填');
    }
    const drug = db.prepare('SELECT * FROM dict_drugs WHERE id = ? AND enabled = 1').get(b.drugId);
    if (!drug) throw new ApiError(404, '药品不存在或已停用');
    const info = db.prepare(
      `INSERT INTO medication_events(record_id, event_time, drug_id, drug_name, dose, unit, route, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(record.id, b.eventTime, drug.id, drug.name, b.dose, drug.unit, b.route, b.note || '');
    const c = toCamel(db.prepare('SELECT * FROM medication_events WHERE id = ?').get(info.lastInsertRowid));
    return ok(res, {
      id: c.id, recordId: c.recordId, eventTime: c.eventTime,
      drugId: c.drugId, drugName: c.drugName, dose: c.dose, unit: c.unit, route: c.route, note: c.note,
    }, 201);
  } catch (e) { next(e); }
});

/** 开始/结束术中记录 */
router.post('/:id/status', requireRole('ANESTHESIOLOGIST', 'NURSE_OR'), (req, res, next) => {
  try {
    const row = loadRecord(req.params.id);
    const action = req.body?.action;
    if (action === 'START') {
      if (row.status !== 'PLANNED') throw new ApiError(409, '仅 PLANNED 状态可开始');
      db.prepare("UPDATE anesthesia_records SET status='INTRAOP', start_time = COALESCE(start_time, datetime('now')) WHERE id = ?").run(row.id);
    } else if (action === 'FINISH') {
      if (row.status !== 'INTRAOP') throw new ApiError(409, '仅 INTRAOP 状态可结束');
      db.prepare("UPDATE anesthesia_records SET status='COMPLETED', end_time = datetime('now') WHERE id = ?").run(row.id);
    } else {
      throw new ApiError(422, "action 仅支持 START | FINISH");
    }
    return ok(res, recordOut(loadRecord(row.id)));
  } catch (e) { next(e); }
});

function n(v) { return v === '' || v == null ? null : Number(v); }

export default router;
