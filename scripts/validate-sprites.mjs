// 校验所有像素图：行宽一致性、字符是否都有颜色映射
// 运行: node scripts/validate-sprites.mjs
const mod = await import('../src/core/sprites.ts');
let problems = 0;
for (const s of mod.SPRITES) {
  const w = Math.max(...s.map.map((r) => r.length));
  const badWidth = s.map.map((r, i) => [i, r.length]).filter(([, len]) => len !== w);
  const missing = new Set();
  for (const row of s.map) {
    for (const ch of row) {
      if (ch === '.' || ch === ' ') continue;
      if (!s.colors[ch]) missing.add(ch);
    }
  }
  if (badWidth.length || missing.size) {
    problems++;
    console.log(`[WARN] ${s.id} ${s.name} width=${w}`);
    for (const [i, len] of badWidth) console.log(`   row ${i}: len=${len} "${s.map[i]}"`);
    if (missing.size) console.log(`   missing colors for chars: ${[...missing].join(',')}`);
  } else {
    console.log(`[OK]   ${s.id} (${w}x${s.map.length})`);
  }
}
console.log(problems ? `\n${problems} sprites with notes (rows auto-padded at parse)` : '\nAll sprites clean.');
