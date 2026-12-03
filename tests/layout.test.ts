/** 版式与校验测试 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PAGE, computeLayout, buildFaceDimensions, buildSideThickness,
  placeAnnotation, containRect, mapCircleToFrame,
} from '../src/lib/layout.ts';
import { validatePlate } from '../src/lib/validation.ts';
import { createRecord } from '../src/state/store.ts';
import type { CoinImage, Measurements } from '../src/types.ts';

const meas: Measurements = { diameter: 24.5, hole: 8.2, thickness: 1.4, weight: 3.86 };

function faceImage(kind: 'obverse' | 'reverse'): CoinImage {
  return {
    id: `img_${kind}`, kind, src: 'x', name: `${kind}.png`, w: 400, h: 400,
    geom: { cx: 200, cy: 200, r: 180, hole: { x: 164, y: 164, w: 72, h: 72 } },
  };
}

test('A4 竖版点尺寸与三栏布局', () => {
  const lay = computeLayout();
  assert.ok(lay.cols.length === 3);
  assert.ok(lay.cols[2].x > lay.cols[1].x);
  assert.equal(lay.slots.obverse.frame.h, lay.slots.obverse.frame.w);
  // 侧视图为扁框
  assert.ok(lay.slots.side.frame.h < lay.slots.side.frame.w);
});

test('containRect 保持比例且居中', () => {
  const r = containRect(800, 400, { x: 0, y: 0, w: 200, h: 200 });
  assert.equal(r.w, 200);
  assert.equal(r.h, 100);
  assert.equal(r.y, 50);
});

test('直径线跨过外圆、穿径线卡方孔内壁', () => {
  const lay = computeLayout();
  const img = faceImage('obverse');
  const { lines } = buildFaceDimensions(img.geom!, img.w, img.h, lay.slots.obverse.frame, meas);
  const dia = lines.find(l => l.kind === 'diameter')!;
  const hole = lines.find(l => l.kind === 'hole')!;
  const draw = containRect(img.w, img.h, lay.slots.obverse.frame);
  const c = mapCircleToFrame(img.geom!, img.w, img.h, draw);
  assert.ok(Math.abs(dia.a.x - (c.cx - c.r)) < 0.6);
  assert.ok(Math.abs(dia.b.x - (c.cx + c.r)) < 0.6);
  // 穿径线宽度对应方孔
  assert.ok(Math.abs((hole.b.x - hole.a.x) - 72 * (draw.w / img.w)) < 0.6);
  assert.match(dia.label, /24\.5 mm/);
  assert.match(hole.label, /8\.2 mm/);
});

test('厚度线在侧视图竖向跨越', () => {
  const lay = computeLayout();
  const line = buildSideThickness(lay.slots.side.frame, meas);
  assert.equal(line.kind, 'thickness');
  assert.ok(line.b.y > line.a.y);
  assert.match(line.label, /1\.4 mm/);
});

test('注记避让尺寸线，靠边折行不超内容区', () => {
  const lay = computeLayout();
  const measure = (s: string) => [...s].length * 9;
  const obstacle = { x: lay.slots.obverse.frame.x, y: lay.slots.obverse.frame.y + lay.slots.obverse.frame.h + 4, w: 120, h: 20 };
  const placed = placeAnnotation('锈色翠绿字口清晰备注内容较长需要折行处理', lay.slots.obverse.frame, [obstacle], lay.content, measure, 12);
  assert.ok(placed.box.x >= lay.content.x - 1);
  assert.ok(placed.box.x + placed.box.w <= lay.content.x + lay.content.w + 1);
  assert.ok(placed.lines.length >= 1);
});

test('校验：缺视图与缺测量产生问题项', () => {
  const rec = createRecord();
  rec.measurements = { ...meas };
  const lay = computeLayout();
  const issues = validatePlate({ record: rec, layout: lay, dimensions: {}, annotations: [] });
  assert.ok(issues.some(i => i.code === 'missing-view' && i.level === 'error'));
  assert.ok(issues.some(i => i.code === 'missing-detail' && i.level === 'warning'));
});

test('校验：穿径≥直径报数据异常', () => {
  const rec = createRecord();
  rec.measurements = { diameter: 8, hole: 10, thickness: 1, weight: 2 };
  const issues = validatePlate({ record: rec, layout: computeLayout(), dimensions: {}, annotations: [] });
  assert.ok(issues.some(i => i.code === 'hole-ge-diameter' && i.level === 'error'));
});

test('校验：完整记录且无几何冲突时无错误', () => {
  const rec = createRecord();
  rec.measurements = { ...meas };
  rec.images = [
    faceImage('obverse'), faceImage('reverse'),
    { id: 'img_side', kind: 'side', src: 'x', name: 's.png', w: 600, h: 200, geom: null },
    { id: 'img_det', kind: 'detail', src: 'x', name: 'd.png', w: 600, h: 600, geom: null },
  ];
  rec.annotation = { patinaGrade: '翠绿', legibility: '字口清晰', note: '备注' };
  const lay = computeLayout();
  const dims = {
    obverse: buildFaceDimensions(rec.images[0].geom!, 400, 400, lay.slots.obverse.frame, meas).lines,
    reverse: buildFaceDimensions(rec.images[1].geom!, 400, 400, lay.slots.reverse.frame, meas).lines,
    side: [buildSideThickness(lay.slots.side.frame, meas)],
  };
  const issues = validatePlate({ record: rec, layout: lay, dimensions: dims, annotations: [] });
  assert.equal(issues.filter(i => i.level === 'error').length, 0, JSON.stringify(issues));
});

test('页面物理尺寸为 A4 210×297mm 对应点', () => {
  assert.ok(Math.abs(PAGE.w - 595.28) < 0.1);
  assert.ok(Math.abs(PAGE.h - 841.89) < 0.1);
});
