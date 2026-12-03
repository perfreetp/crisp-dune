/**
 * SQLite 数据访问层（node:sqlite，Node 内置，无需原生编译）
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from '../config.js';

mkdirSync(dirname(config.dbFile), { recursive: true });
export const db = new DatabaseSync(config.dbFile);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function migrate() {
  db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('ANESTHESIOLOGIST','NURSE_OR','NURSE_PACU')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS refresh_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    token_jti TEXT NOT NULL UNIQUE,
    revoked INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    rotated_at INTEGER,
    rotated_pair_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('M','F')),
    age INTEGER NOT NULL,
    mrn TEXT NOT NULL UNIQUE,
    ward TEXT NOT NULL DEFAULT '',
    diagnosis TEXT NOT NULL DEFAULT '',
    surgery_name TEXT NOT NULL DEFAULT '',
    scheduled_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS dict_asa (
    grade TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    description TEXT NOT NULL,
    sort_order INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dict_airway (
    code TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    category TEXT NOT NULL,
    risk_level INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dict_drugs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    spec TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL,
    category TEXT NOT NULL,
    common_dose TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS cache_versions (
    entity TEXT PRIMARY KEY,
    version TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS preop_assessments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    asa_grade TEXT,
    airway_codes TEXT NOT NULL DEFAULT '[]',
    allergy_history TEXT NOT NULL DEFAULT '',
    anesthesia_plan TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'DRAFT'
      CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
    created_by INTEGER NOT NULL REFERENCES users(id),
    reviewer_id INTEGER REFERENCES users(id),
    review_comment TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS anesthesia_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    assessment_id INTEGER REFERENCES preop_assessments(id),
    anesthesia_type TEXT NOT NULL DEFAULT '全身麻醉',
    status TEXT NOT NULL DEFAULT 'PLANNED'
      CHECK (status IN ('PLANNED','INTRAOP','COMPLETED')),
    start_time TEXT,
    end_time TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS vitals_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id INTEGER NOT NULL REFERENCES anesthesia_records(id) ON DELETE CASCADE,
    event_time TEXT NOT NULL,
    hr INTEGER, sbp INTEGER, dbp INTEGER, spo2 INTEGER, rr INTEGER, etco2 INTEGER,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS medication_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id INTEGER NOT NULL REFERENCES anesthesia_records(id) ON DELETE CASCADE,
    event_time TEXT NOT NULL,
    drug_id INTEGER NOT NULL REFERENCES dict_drugs(id),
    drug_name TEXT NOT NULL,
    dose REAL NOT NULL,
    unit TEXT NOT NULL,
    route TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS pacu_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id INTEGER NOT NULL UNIQUE REFERENCES anesthesia_records(id),
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    activity INTEGER NOT NULL, respiration INTEGER NOT NULL, circulation INTEGER NOT NULL,
    consciousness INTEGER NOT NULL, spo2_score INTEGER NOT NULL,
    total_score INTEGER NOT NULL,
    conclusion TEXT NOT NULL DEFAULT '',
    discharged_at TEXT,
    nurse_id INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS follow_ups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id INTEGER NOT NULL REFERENCES anesthesia_records(id),
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    window TEXT NOT NULL CHECK (window IN ('H24','H48')),
    pain_score INTEGER NOT NULL CHECK (pain_score BETWEEN 0 AND 10),
    ponu TEXT NOT NULL CHECK (ponu IN ('NONE','MILD','MODERATE','SEVERE')),
    note TEXT NOT NULL DEFAULT '',
    nurse_id INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (record_id, window)
  );

  CREATE INDEX IF NOT EXISTS idx_vitals_record ON vitals_events(record_id);
  CREATE INDEX IF NOT EXISTS idx_meds_record ON medication_events(record_id);
  CREATE INDEX IF NOT EXISTS idx_followup_record ON follow_ups(record_id);
  `);
}

/** 行转驼峰 */
export function toCamel(row) {
  if (!row) return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    out[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = v;
  }
  return out;
}

export function getCacheVersion(entity) {
  const row = db.prepare('SELECT version FROM cache_versions WHERE entity = ?').get(entity);
  return row ? row.version : 'v1';
}

export function bumpCacheVersion(entity) {
  const version = `v${Date.now()}`;
  db.prepare(`
    INSERT INTO cache_versions(entity, version, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(entity) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at
  `).run(entity, version);
  return version;
}
