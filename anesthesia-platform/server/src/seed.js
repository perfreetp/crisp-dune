/**
 * 初始化演示数据。重复执行会先清空业务表再写入。
 * 账号（密码统一 123456）:
 *   chenys  陈医生  ANESTHESIOLOGIST 麻醉医生
 *   wanghuli 王护士 NURSE_OR         手术室护士
 *   zhaoosu 赵复苏 NURSE_PACU        复苏随访护士
 */
import { db, migrate, bumpCacheVersion } from './db/sqlite.js';
import { hashPassword } from './lib/jwt.js';

migrate();

db.exec(`
  DELETE FROM follow_ups;
  DELETE FROM pacu_records;
  DELETE FROM medication_events;
  DELETE FROM vitals_events;
  DELETE FROM anesthesia_records;
  DELETE FROM preop_assessments;
  DELETE FROM patients;
  DELETE FROM dict_drugs;
  DELETE FROM dict_airway;
  DELETE FROM dict_asa;
  DELETE FROM refresh_tokens;
  DELETE FROM users;
  DELETE FROM cache_versions;
`);

const insUser = db.prepare('INSERT INTO users(username, password_hash, display_name, role) VALUES (?, ?, ?, ?)');
const users = [
  ['chenys', '陈医生', 'ANESTHESIOLOGIST'],
  ['wanghuli', '王护士', 'NURSE_OR'],
  ['zhaoosu', '赵复苏', 'NURSE_PACU'],
];
const userIds = {};
for (const [u, name, role] of users) {
  const info = insUser.run(u, hashPassword('123456'), name, role);
  userIds[role] = info.lastInsertRowid;
}

// ASA 分级字典
const insAsa = db.prepare('INSERT INTO dict_asa(grade, label, description, sort_order) VALUES (?, ?, ?, ?)');
[
  ['I', 'ASA I 级', '体格健康，发育营养良好，各器官功能正常', 1],
  ['II', 'ASA II 级', '除外科疾病外，有轻度并存病，功能代偿健全', 2],
  ['III', 'ASA III 级', '并存病情严重，体力活动受限，但尚能应付日常活动', 3],
  ['IV', 'ASA IV 级', '并存病严重，丧失日常活动能力，经常面临生命威胁', 4],
  ['V', 'ASA V 级', '无论手术与否，生命难以维持 24 小时的濒死病人', 5],
  ['VI', 'ASA VI 级', '确证为脑死亡，其器官拟用于器官移植手术', 6],
].forEach((r) => insAsa.run(...r));

// 气道评估字典
const insAir = db.prepare('INSERT INTO dict_airway(code, label, category, risk_level, sort_order) VALUES (?, ?, ?, ?, ?)');
[
  ['MALLAMPATI_I', 'Mallampati I 级（可见软腭咽腭弓悬雍垂）', 'Mallampati', 0, 1],
  ['MALLAMPATI_II', 'Mallampati II 级（可见软腭咽腭弓）', 'Mallampati', 1, 2],
  ['MALLAMPATI_III', 'Mallampati III 级（仅见软腭）', 'Mallampati', 2, 3],
  ['MALLAMPATI_IV', 'Mallampati IV 级（看不见软腭）', 'Mallampati', 3, 4],
  ['NECK_SHORT', '颈短/粗', '颈部活动', 2, 5],
  ['TMJ_LIMITED', '颞下颌关节活动受限', '张口度', 2, 6],
  ['TEETH_LOOSE', '松动牙/义齿', '口腔', 1, 7],
  ['DIFFICULT_MASK', '既往困难通气史', '病史', 3, 8],
  ['OBSTRUCTIVE_SLEEP', '阻塞性睡眠呼吸暂停', '病史', 3, 9],
].forEach((r) => insAir.run(...r));

// 药品目录
const insDrug = db.prepare(
  'INSERT INTO dict_drugs(name, spec, unit, category, common_dose, enabled) VALUES (?, ?, ?, ?, ?, 1)',
);
[
  ['丙泊酚注射液', '200mg/20ml', 'mg', '静脉麻醉药', '1.5-2.5 mg/kg 诱导'],
  ['依托咪酯乳状注射液', '20mg/10ml', 'mg', '静脉麻醉药', '0.2-0.3 mg/kg'],
  ['咪达唑仑注射液', '5mg/5ml', 'mg', '镇静药', '0.05-0.1 mg/kg'],
  ['枸橼酸舒芬太尼注射液', '50μg/1ml', 'μg', '阿片类镇痛药', '0.3-0.5 μg/kg'],
  ['注射用盐酸瑞芬太尼', '1mg/支', 'μg', '阿片类镇痛药', '0.1-0.5 μg/kg/min 泵注'],
  ['罗库溴铵注射液', '50mg/5ml', 'mg', '肌肉松弛药', '0.6-1.0 mg/kg'],
  ['硫酸阿托品注射液', '0.5mg/1ml', 'mg', '抗胆碱药', '0.3-0.5 mg'],
  ['盐酸麻黄碱注射液', '30mg/1ml', 'mg', '血管活性药', '5-10 mg 静注'],
  ['七氟烷', '120ml/瓶', 'vol%', '吸入麻醉药', '1.5-3 vol%'],
  ['盐酸昂丹司琼注射液', '8mg/4ml', 'mg', '止吐药', '4-8 mg'],
].forEach((r) => insDrug.run(...r));

// 患者
const insPatient = db.prepare(
  `INSERT INTO patients(name, gender, age, mrn, ward, diagnosis, surgery_name, scheduled_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', '+1 day'))`,
);
const patients = [
  ['张建国', 'M', 62, 'MRN20260001', '普外科一病区', '胆囊结石伴慢性胆囊炎', '腹腔镜胆囊切除术'],
  ['李秀兰', 'F', 45, 'MRN20260002', '妇科病区', '子宫肌瘤', '腹腔镜全子宫切除术'],
  ['王志强', 'M', 71, 'MRN20260003', '骨科二病区', '右股骨颈骨折', '人工股骨头置换术'],
  ['陈晓敏', 'F', 29, 'MRN20260004', '产科病区', '瘢痕子宫', '二次剖宫产术'],
];
const patientIds = patients.map((p) => insPatient.run(...p).lastInsertRowid);

// 术前评估单（覆盖各状态）
const insAssess = db.prepare(
  `INSERT INTO preop_assessments(patient_id, asa_grade, airway_codes, allergy_history, anesthesia_plan, status, created_by, reviewer_id, review_comment)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const A = (pid, asa, codes, allergy, plan, status, reviewer = null, comment = '') =>
  insAssess.run(pid, asa, JSON.stringify(codes), allergy, plan, status, userIds.ANESTHESIOLOGIST, reviewer, comment).lastInsertRowid;

const assess1 = A(patientIds[0], 'II', ['MALLAMPATI_II'], '青霉素过敏（皮疹）', '全麻气管插管，丙泊酚+舒芬太尼+罗库溴铵诱导', 'APPROVED', userIds.ANESTHESIOLOGIST, '方案可行，注意过敏史');
A(patientIds[1], 'I', ['MALLAMPATI_I'], '否认药物过敏', '全麻气管插管，注意术后恶心呕吐防治', 'SUBMITTED');
A(patientIds[2], 'III', ['MALLAMPATI_III', 'NECK_SHORT', 'DIFFICULT_MASK'], '磺胺类过敏', '全麻，备可视喉镜及困难气道车', 'DRAFT');
A(patientIds[3], 'II', ['MALLAMPATI_II', 'TEETH_LOOSE'], '否认药物过敏', '腰硬联合麻醉，备好全麻插管设备', 'REJECTED', userIds.ANESTHESIOLOGIST, '血小板偏低，请复查后重新提交');

// 麻醉记录 + 术中时间轴示例
const insRecord = db.prepare(
  `INSERT INTO anesthesia_records(patient_id, assessment_id, anesthesia_type, status, start_time, end_time)
   VALUES (?, ?, ?, ?, datetime('now', '-2 hour'), ?)`,
);
const rec1 = insRecord.run(patientIds[0], assess1, '全身麻醉', 'INTRAOP', null).lastInsertRowid;

const insVitals = db.prepare(
  `INSERT INTO vitals_events(record_id, event_time, hr, sbp, dbp, spo2, rr, etco2, note)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const t0 = Date.now() - 100 * 60 * 1000;
const vitalsSeries = [
  [78, 126, 78, 98, 14, null, '入室基线'],
  [72, 118, 72, 100, 12, 35, '诱导后'],
  [68, 105, 62, 99, 12, 33, '插管后5min'],
  [85, 132, 82, 99, 12, 34, '气腹建立'],
  [82, 124, 76, 98, 12, 35, '手术进行中'],
];
vitalsSeries.forEach((v, i) => {
  insVitals.run(rec1, new Date(t0 + i * 15 * 60000).toISOString(), ...v);
});

const insMed = db.prepare(
  `INSERT INTO medication_events(record_id, event_time, drug_id, drug_name, dose, unit, route, note)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
);
const drugRows = db.prepare('SELECT id, name, unit FROM dict_drugs').all();
const drug = (name) => drugRows.find((d) => d.name.startsWith(name));
[
  [0, '咪达唑仑', 2, 'mg', 'IV', '镇静'],
  [2, '枸橼酸舒芬太尼', 25, 'μg', 'IV', '诱导镇痛'],
  [3, '丙泊酚', 140, 'mg', 'IV', '诱导'],
  [4, '罗库溴铵', 50, 'mg', 'IV', '肌松'],
  [20, '盐酸昂丹司琼', 8, 'mg', 'IV', '预防PONV'],
].forEach(([offset, name, dose, unit, route, note]) => {
  const d = drug(name);
  insMed.run(rec1, new Date(t0 + offset * 60000).toISOString(), d.id, d.name, dose, unit, route, note);
});

// 第二份已完成记录，供复苏/随访使用
const rec2 = insRecord.run(patientIds[1], null, '全身麻醉', 'COMPLETED', new Date().toISOString()).lastInsertRowid;

// 初始缓存版本
bumpCacheVersion('dicts');
bumpCacheVersion('patients');

console.log('种子数据写入完成:');
console.log(`  用户 3 名（密码均为 123456），患者 ${patientIds.length} 名`);
console.log(`  ASA 字典 6 条，气道字典 9 条，药品 ${drugRows.length} 种`);
console.log(`  术前评估 4 份，麻醉记录 2 份（rec#${rec1} 术中 / rec#${rec2} 已完成）`);
db.close();
