/**
 * 交付物生成脚本：用默认（已调好的示例）工程生成
 *   exports/scene-motion-keyframes.json  —— 关键帧说明 + 循环参数 + 状态机交接（给程序）
 *   docs/animation-spec.md               —— 动效规范（给主美 / 归档）
 * 由 `npm run dump` 经 esbuild 打包后在 Node 中运行。
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultProject } from '../src/core/default-project';
import { buildExportDocument, buildSpecMarkdown } from '../src/core/exporter';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const project = createDefaultProject();
// 固定导出时间，保证归档产物可复现
const doc = buildExportDocument(project, new Date('2026-12-04T00:00:00.000Z'));

mkdirSync(resolve(root, 'exports'), { recursive: true });
mkdirSync(resolve(root, 'docs'), { recursive: true });
writeFileSync(
  resolve(root, 'exports/scene-motion-keyframes.json'),
  JSON.stringify(doc, null, 2),
  'utf8',
);
writeFileSync(resolve(root, 'docs/animation-spec.md'), buildSpecMarkdown(project), 'utf8');

console.log('[dump] exports/scene-motion-keyframes.json');
console.log('[dump] docs/animation-spec.md');
console.log(
  `[dump] loop=${doc.loop.durationSec}s@${doc.loop.fps}fps N=${doc.loop.totalFrames} ` +
    `seamAligned=${doc.loop.seamAligned} tracks=${doc.tracks.length} keys=${doc.tracks.reduce(
      (n, t) => n + t.keyframes.length,
      0,
    )}`,
);
