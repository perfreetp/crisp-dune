import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = resolve(root, 'server/.env');

if (!existsSync(envFile)) {
  console.log('[dev] server/.env 不存在，从 .env.example 复制');
  const { copyFileSync } = await import('node:fs');
  copyFileSync(resolve(root, 'server/.env.example'), envFile);
}

const children = [];
function start(name, cmd, args, cwd, color) {
  const child = spawn(cmd, args, { cwd, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  const prefix = `\x1b[${color}m[${name}]\x1b[0m`;
  child.stdout.on('data', (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => console.log(prefix, l)));
  child.stderr.on('data', (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => console.error(prefix, l)));
  child.on('exit', (code) => {
    console.log(prefix, `exited (${code})`);
    shutdown();
  });
}

function shutdown() {
  for (const c of children) c.kill();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start('server', 'node', ['--watch', 'src/index.js'], resolve(root, 'server'), 36);
start('web', 'npm', ['run', 'dev'], resolve(root, 'web'), 35);
