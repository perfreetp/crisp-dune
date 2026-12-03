// 从应用同一份文档源生成仓库 docs/ 下的两份交付文档。
// 运行: node scripts/gen-docs.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const docs = await import('../src/core/docs.ts');

mkdirSync(resolve(root, 'docs'), { recursive: true });
writeFileSync(resolve(root, 'docs/色板与图层约定.md'), docs.paletteConventionMarkdown(), 'utf8');
writeFileSync(resolve(root, 'docs/拼装说明.md'), docs.assemblyGuideMarkdown(), 'utf8');
console.log('docs/色板与图层约定.md and docs/拼装说明.md generated from src/core/docs.ts');
