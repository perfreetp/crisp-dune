import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = join(__dirname, '..', 'data')
mkdirSync(DATA_DIR, { recursive: true })

export const DB_PATH = process.env.SQLITE_PATH || join(DATA_DIR, 'recipe-delivery.db')

export const db = new DatabaseSync(DB_PATH)
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('rd','qc','customer')),
      org TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#0e7a5f'
    );

    CREATE TABLE IF NOT EXISTS ingredients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      supplier TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'g',
      color TEXT NOT NULL DEFAULT '#0e7a5f',
      note TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS formulas (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      product_type TEXT NOT NULL DEFAULT '',
      spec TEXT NOT NULL DEFAULT '',
      batch_size_kg REAL NOT NULL DEFAULT 20,
      summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      version INTEGER NOT NULL DEFAULT 1,
      creator_id TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      submitted_at TEXT,
      approved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_formulas_status ON formulas(status);
    CREATE INDEX IF NOT EXISTS idx_formulas_created ON formulas(created_at);
    CREATE INDEX IF NOT EXISTS idx_formulas_creator ON formulas(creator_id);

    CREATE TABLE IF NOT EXISTS formula_ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      formula_id TEXT NOT NULL,
      ingredient_id TEXT,
      name TEXT NOT NULL,
      ratio REAL NOT NULL,
      amount_g REAL NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#94a3b8',
      sort_order INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_fi_formula ON formula_ingredients(formula_id);

    CREATE TABLE IF NOT EXISTS process_steps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      formula_id TEXT NOT NULL,
      step_no INTEGER NOT NULL,
      name TEXT NOT NULL,
      temperature TEXT NOT NULL DEFAULT '',
      duration TEXT NOT NULL DEFAULT '',
      speed TEXT NOT NULL DEFAULT '',
      pressure TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_ps_formula ON process_steps(formula_id);

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      from_status TEXT NOT NULL DEFAULT '',
      to_status TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL DEFAULT '',
      actor_name TEXT NOT NULL DEFAULT '',
      actor_role TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_entity ON events(entity_type, entity_id, id);

    CREATE TABLE IF NOT EXISTS deliveries (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      formula_id TEXT NOT NULL,
      formula_code TEXT NOT NULL,
      formula_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_org TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      spec TEXT NOT NULL DEFAULT '',
      trial_batch TEXT NOT NULL DEFAULT '',
      sample_count TEXT NOT NULL DEFAULT '',
      quality_summary TEXT NOT NULL DEFAULT '',
      quality_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pending_confirm',
      created_at TEXT NOT NULL,
      issued_at TEXT,
      confirmed_at TEXT,
      confirm_note TEXT NOT NULL DEFAULT '',
      confirmer_name TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(status);
    CREATE INDEX IF NOT EXISTS idx_deliveries_customer ON deliveries(customer_id);
    CREATE INDEX IF NOT EXISTS idx_deliveries_issued ON deliveries(issued_at);
  `)
}

export function nextSeqId(table, prefix, column = 'id') {
  const row = db.prepare(`SELECT ${column} AS id FROM ${table} WHERE ${column} LIKE ? ORDER BY ${column} DESC LIMIT 1`).get(`${prefix}%`)
  let max = 0
  if (row && row.id) {
    const m = String(row.id).match(/(\d+)$/)
    if (m) max = parseInt(m[1], 10)
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`
}

export function nowIso() {
  return new Date().toISOString()
}
