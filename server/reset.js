// 重置本地数据库与种子照片并重新启动服务：npm run seed:reset
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.join(__dirname, '..', 'server');
const DATA_DIR = path.join(SERVER_DIR, 'data');
const SEED_PHOTO_DIR = path.join(SERVER_DIR, 'uploads', 'photos', 'seed');

for (const f of ['orchard.db', 'orchard.db-wal', 'orchard.db-shm']) {
  try { fs.rmSync(path.join(DATA_DIR, f), { force: true }); } catch { /* ignore */ }
}
fs.rmSync(SEED_PHOTO_DIR, { recursive: true, force: true });
console.log('已清除旧 SQLite 数据与种子照片，启动服务时将重新播种...\n');

const child = spawn(process.execPath, [path.join(SERVER_DIR, 'index.js')], { stdio: 'inherit', cwd: path.join(__dirname, '..') });
process.on('SIGINT', () => child.kill());
process.on('SIGTERM', () => child.kill());
child.on('exit', (code) => process.exit(code ?? 0));
