/** 几何与折行纯函数测试 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fitCircle, fmtMM, fmtG, intersects, rectsOverlapArea, segmentHitsRect,
  segmentsIntersect, wrapText, clamp,
} from '../src/lib/geometry.ts';

test('fmtMM 一位小数，null 显示破折号', () => {
  assert.equal(fmtMM(24.36), '24.4 mm');
  assert.equal(fmtMM(null), '—');
});

test('fmtG 两位小数', () => {
  assert.equal(fmtG(3.825), '3.83 g');
  assert.equal(fmtG(null), '—');
});

test('clamp 边界', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
});

test('fitCircle 对圆上点还原圆心半径', () => {
  const cx = 100, cy = 80, r = 42;
  const pts = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
  const fit = fitCircle(pts);
  assert.ok(fit);
  assert.ok(Math.abs(fit!.cx - cx) < 1e-6);
  assert.ok(Math.abs(fit!.cy - cy) < 1e-6);
  assert.ok(Math.abs(fit!.r - r) < 1e-6);
});

test('fitCircle 点数不足返回 null', () => {
  assert.equal(fitCircle([{ x: 0, y: 0 }, { x: 1, y: 1 }]), null);
});

test('矩形相交与重叠面积', () => {
  const a = { x: 0, y: 0, w: 10, h: 10 };
  const b = { x: 5, y: 5, w: 10, h: 10 };
  const c = { x: 20, y: 20, w: 4, h: 4 };
  assert.equal(intersects(a, b), true);
  assert.equal(intersects(a, c), false);
  assert.equal(rectsOverlapArea(a, b), 25);
});

test('线段相交判定', () => {
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }), true);
  assert.equal(segmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 5, y: 5 }, { x: 6, y: 6 }), false);
});

test('线段压矩形（尺寸线压字口场景）', () => {
  const r = { x: 10, y: 10, w: 20, h: 20 };
  assert.equal(segmentHitsRect({ x: 0, y: 20 }, { x: 40, y: 20 }, r), true);
  assert.equal(segmentHitsRect({ x: 0, y: 0 }, { x: 5, y: 5 }, r), false);
});

test('wrapText CJK 逐字折行', () => {
  const measure = (s: string) => [...s].length * 10; // 每字 10
  const lines = wrapText('一二三四五六七八', 35, measure);
  assert.ok(lines.length >= 3);
  assert.ok(lines.every(l => measure(l) <= 35));
});

test('wrapText 保留空段落', () => {
  const lines = wrapText('a\n\nb', 100, () => 5);
  assert.deepEqual(lines, ['a', '', 'b']);
});
