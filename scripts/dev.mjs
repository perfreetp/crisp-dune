// 开发模式：同时启动 Node API 服务与 Vite 开发服务器（含 /api、/uploads 代理）
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const children = [];

function start(name, cmd, args) {
  const child = spawn(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const prefix = `[${name}] `;
  child.stdout.on('data', (d) => process.stdout.write(prefix + d.toString().split('\n').filter(Boolean).join('\n' + prefix) + '\n'));
  child.stderr.on('data', (d) => process.stderr.write(prefix + d.toString().split('\n').filter(Boolean).join('\n' + prefix) + '\n'));
  child.on('exit', (code) => {
    console.log(`${prefix} exited with code ${code}`);
    shutdown(code ?? 0);
  });
  children.push(child);
  return child;
}

function shutdown(code = 0) {
  for (const c of children) {
    try { c.kill(); } catch { /* ignore */ }
  }
  setTimeout(() => process.exit(code), 300);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

start('api ', process.execPath, ['server/index.js']);
start('vite', process.execPath, ['node_modules/vite/bin/vite.js', '--config', 'web/vite.config.ts', '--host', '127.0.0.1']);
