// 一键并行启动后端(8787) 与 Vite 开发服务器(5173)，零依赖
import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const children = [
  spawn('npm', ['run', 'dev:server'], { shell: isWin, stdio: 'inherit' }),
  spawn('npm', ['run', 'dev:web'], { shell: isWin, stdio: 'inherit' }),
];

const shutdown = () => {
  for (const c of children) {
    try { c.kill(); } catch { /* ignore */ }
  }
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
for (const c of children) c.on('exit', shutdown);
