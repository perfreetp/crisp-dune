/**
 * 极简环境变量加载（零依赖）：读取 .env，缺省值见 .env.example
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(here, '../.env');

if (existsSync(envPath)) {
  const text = readFileSync(envPath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

export const config = {
  port: Number(process.env.PORT || 3001),
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  accessTtl: Number(process.env.ACCESS_TTL || 60),
  refreshTtl: Number(process.env.REFRESH_TTL || 43200),
  dbFile: resolve(here, '..', process.env.DB_FILE || './data/anesthesia.db'),
};
