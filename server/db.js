import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, '..', 'data')
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })

export const db = new DatabaseSync(path.join(DATA_DIR, 'lobby.db'))

db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  team TEXT,
  rank TEXT NOT NULL,
  region TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 1000,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  game TEXT NOT NULL,
  mode TEXT NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES players(id),
  owner_rank TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  joined INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open', -- open | full | playing | finished
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  player_id INTEGER NOT NULL REFERENCES players(id),
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  reviewed_by TEXT,
  reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS room_events (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  action TEXT NOT NULL,        -- created | applied | approved | rejected | started | finished
  operator TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY,
  queue_key TEXT NOT NULL,
  game TEXT NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'playing', -- playing | finished
  started_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS match_records (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id),
  game TEXT NOT NULL,
  mode TEXT NOT NULL,
  result TEXT NOT NULL,        -- win | loss
  streak_after INTEGER NOT NULL,
  points_delta INTEGER NOT NULL,
  points_after INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS season_records (
  id INTEGER PRIMARY KEY,
  season TEXT NOT NULL,
  player_name TEXT NOT NULL,
  team TEXT,
  region TEXT NOT NULL,
  rank TEXT NOT NULL,
  points INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  losses INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_season ON season_records(season, region, rank, points DESC);
CREATE INDEX IF NOT EXISTS idx_records_player ON match_records(player_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_rooms_filter ON rooms(game, mode, status);
`)

export const GAMES = ['英雄联盟', '王者荣耀', 'CS2', '无畏契约']
export const MODES = ['5v5', '3v3', '1v1']
export const RANKS = ['青铜', '白银', '黄金', '铂金', '钻石', '大师', '王者']
export const REGIONS = ['华东', '华南', '华北', '西南', '海外']
export const SEASON = '2026 秋季赛'

export function logEvent(roomId, action, operator, detail = '') {
  db.prepare('INSERT INTO room_events (room_id, action, operator, detail) VALUES (?,?,?,?)')
    .run(roomId, action, operator, detail)
}
