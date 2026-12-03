/**
 * 请求层测试运行器：esbuild 把 TS 测试（含 @ 别名、pinia）打包为 ESM，再交给 node:test。
 * 前置：后端已在 127.0.0.1:3001 运行（npm run dev:server）。
 */
import { build } from 'esbuild';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const entry = resolve(here, '../tests/request-layer.test.ts');
const outfile = resolve(here, '../.test-build/request-layer.test.mjs');

await build({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile,
  sourcemap: true,
  alias: { '@': resolve(here, '../src') },
  logLevel: 'info',
});

const child = spawn(process.execPath, ['--test', '--test-force-exit', '--test-timeout=15000', outfile], { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 1));
