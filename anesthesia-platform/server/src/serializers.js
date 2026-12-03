/** 实体序列化：DB 行 -> 契约驼峰结构 */
import { toCamel } from './db/sqlite.js';

export function patientOut(row) {
  const c = toCamel(row);
  return {
    id: c.id,
    name: c.name,
    gender: c.gender,
    age: c.age,
    mrn: c.mrn,
    ward: c.ward,
    diagnosis: c.diagnosis,
    surgeryName: c.surgeryName,
    scheduledAt: c.scheduledAt,
  };
}

export function userOut(row) {
  const c = toCamel(row);
  return { id: c.id, username: c.username, displayName: c.displayName, role: c.role };
}
