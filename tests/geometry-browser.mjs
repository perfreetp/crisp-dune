// 几何收束单元测试（经 Vite dev server 加载 TS 模块，在浏览器内执行）
import { chromium } from 'playwright';

const BASE = 'http://localhost:5199/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(BASE);

const result = await page.evaluate(async () => {
  const mod = await import('/src/util/geometry.ts');
  const { boundaryGuard, distToHole, buildGeometry } = mod;
  const failures = [];
  const ok = [];
  function assert(cond, msg) {
    (cond ? ok : failures).push(msg);
  }

  const g = buildGeometry(900, 900, 828, 182);
  assert(Math.abs(distToHole(g.cx, g.cy, g) + g.holeSize / 2) < 1e-9, '孔中心距离为 -holeSize/2');
  assert(Math.abs(distToHole(g.cx + g.holeSize / 2, g.cy, g)) < 1e-9, '孔边距离为 0');
  assert(distToHole(g.cx + g.holeSize / 2 + 30, g.cy, g) === 30, '孔外 30px 距离为 +30');

  const strength = 0.85;
  const width = 30;
  assert(boundaryGuard(g.cx, g.cy, g, strength, width).factor === 0, '方孔内部 factor=0');
  assert(boundaryGuard(g.cx + g.diameter / 2 + 50, g.cy, g, strength, width).factor === 0, '钱体之外 factor=0');

  const deepPoint = { x: g.cx + g.diameter * 0.22, y: g.cy + g.diameter * 0.22 };
  assert(Math.abs(boundaryGuard(deepPoint.x, deepPoint.y, g, strength, width).factor - 1) < 1e-9, '地章深处 factor=1');

  const nearInner = boundaryGuard(g.cx + g.holeSize / 2 + g.innerRimWidth + 4, g.cy, g, strength, width);
  assert(nearInner.factor > 0 && nearInner.factor < 0.5, `穿郭附近 factor 介于 0..0.5（实得 ${nearInner.factor.toFixed(2)}）`);
  assert(boundaryGuard(deepPoint.x, deepPoint.y, g, 0, width).factor === 1, 'strength=0 时地章 factor=1');
  assert(boundaryGuard(g.cx + g.holeSize / 2 + 2, g.cy, g, 0, width).factor === 1, 'strength=0 时郭带内不衰减');

  const gRot = { ...g, holeRotation: Math.PI / 4 };
  // 旋转 45° 后，原方孔角点（对角线方向）转到菱形之外
  const corner = distToHole(g.cx + g.holeSize / 2, g.cy + g.holeSize / 2, gRot);
  assert(corner > 0, `旋转后原角点变为孔外（实得距离 ${corner.toFixed(1)}px）`);
  assert(boundaryGuard(g.cx, g.cy, gRot, strength, width).factor === 0, '旋转后孔中心仍 factor=0');

  return { ok, failures };
});

for (const m of result.ok) console.log('  ✓', m);
if (result.failures.length || errors.length) {
  for (const m of result.failures) console.error('  ✗', m);
  for (const e of errors) console.error('pageerror:', e);
  process.exit(1);
}
console.log(`\n全部 ${result.ok.length} 项几何单元测试通过。`);
await browser.close();
