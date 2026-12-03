/**
 * 契约 -> TypeScript 类型生成器
 * 输入: contracts/apis.json (唯一事实源)
 * 输出: web/src/types/api-types.ts
 * 用法: npm run gen:types
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const contract = JSON.parse(readFileSync(resolve(here, 'apis.json'), 'utf8'));
const outPath = resolve(here, '../web/src/types/api-types.ts');

const lines = [];
lines.push('/* eslint-disable */');
lines.push('/**');
lines.push(' * 自动生成，请勿手改。来源: contracts/apis.json');
lines.push(` * 契约版本: ${contract.version}`);
lines.push(' * 重新生成: npm run gen:types');
lines.push(' */');
lines.push('');

// 1) 枚举 -> union 字面量
lines.push('// ===== 枚举 =====');
for (const [name, values] of Object.entries(contract.enums)) {
  const union = values
    .map((v) => (typeof v === 'string' ? `'${v}'` : String(v)))
    .join(' | ');
  lines.push(`export type ${name} = ${union};`);
}
lines.push('');

// 2) schema 类型映射: 支持 "Foo"、"Foo[]"、"Foo|null"、"string?"、内联对象
function resolveType(t, optional) {
  let nullable = false;
  let arr = false;
  let base = t;
  if (base.endsWith('?')) base = base.slice(0, -1);
  if (base.endsWith('|null')) {
    nullable = true;
    base = base.replace('|null', '');
  }
  if (base.endsWith('[]')) {
    arr = true;
    base = base.slice(0, -2);
  }
  const primitives = new Set(['string', 'number', 'boolean', 'null', 'unknown']);
  let tsBase;
  if (primitives.has(base) || contract.enums[base] || contract.schemas[base]) {
    tsBase = base;
  } else if (base.startsWith('{') && base.endsWith('}')) {
    tsBase = base; // 内联对象原样保留
  } else {
    throw new Error(`契约中出现未知类型: ${t}`);
  }
  let out = tsBase + (arr ? '[]' : '');
  if (nullable) out += ' | null';
  return out;
}

lines.push('// ===== 数据模型 =====');
for (const [name, fields] of Object.entries(contract.schemas)) {
  lines.push(`export interface ${name} {`);
  for (const [field, type] of Object.entries(fields)) {
    const optional = typeof type === 'string' && type.endsWith('?');
    const tsType = resolveType(type, optional);
    lines.push(`  ${field}${optional ? '?' : ''}: ${tsType};`);
  }
  lines.push('}');
  lines.push('');
}

// 3) 端点函数签名表（供 api 模块实现时对照，不生成具体实现）
lines.push('// ===== 端点元数据（由契约生成，请求层运行时使用） =====');
lines.push('export interface EndpointMeta {');
lines.push('  method: string;');
lines.push('  path: string;');
lines.push('  bodyType: string | null;');
lines.push('  responseType: string;');
lines.push('  auth: boolean;');
lines.push('  roles: Role[];');
lines.push('  merge: boolean;');
lines.push('  cache: { entity: string; ttl: number } | null;');
lines.push('  invalidates: string[];');
lines.push('  devOnly: boolean;');
lines.push('}');
lines.push('export const ENDPOINTS: EndpointMeta[] = ');
lines.push(
  JSON.stringify(
    contract.endpoints.map((e) => ({
      method: e.method,
      path: e.path,
      bodyType: e.body ?? null,
      responseType: e.response,
      auth: e.auth,
      roles: e.roles ?? [],
      merge: e.merge,
      cache: e.cache && typeof e.cache === 'object' ? e.cache : null,
      invalidates: e.invalidates ?? [],
      devOnly: e.devOnly ?? false,
    })),
    null,
    2,
  ).replace(/"([a-zA-Z]+)":/g, '$1:'),
);
lines.push('');
lines.push(`export const CONTRACT_VERSION = '${contract.version}';`);
lines.push('');

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, lines.join('\n'), 'utf8');
console.log(`[gen:types] -> ${outPath} (${contract.endpoints.length} endpoints, ${Object.keys(contract.schemas).length} schemas)`);
