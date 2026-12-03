/** A4 竖版版式常量与槽位布局（单位：pt，1pt = 1/72 inch） */
import type { Rect, ViewKind, CoinRecord, Measurements } from '../types.ts';
import { fmtG, fmtMM, intersects, rect, rectsOverlapArea, wrapText, type Pt } from './geometry.ts';

/** A4 竖版，72dpi 下的点尺寸（毫米换算：210×297mm） */
export const PAGE = {
  w: 595.28,
  h: 841.89,
  marginX: 42,
  marginTop: 54,
  marginBottom: 48,
  gutter: 18,
} as const;

export const HEADER_BAND_H = 60;
export const FOOTER_H = 26;
/** 图框上方留给穿径线的净距 */
export const TOP_DIM_GAP = 26;

/** 单个视图槽位 */
export interface Slot {
  kind: ViewKind;
  /** 图片绘制框（含 letterbox） */
  frame: Rect;
  /** 图注文字基线位置 */
  captionAt: Pt;
  /** 尺寸线可用区域（图框上方/下方） */
  dimZones: { top: Rect; bottom: Rect };
}

export interface PlateLayout {
  header: Rect;
  footer: Rect;
  content: Rect;
  cols: Rect[];
  slots: Record<ViewKind, Slot>;
  /** 品相注记专属区（左栏图下方） */
  annotationZone: Rect;
  /** 规格表（直径/穿径/厚薄/重量） */
  specTable: Rect;
}

export function computeLayout(offset: Record<ViewKind, { x: number; y: number }> = {
  obverse: { x: 0, y: 0 }, reverse: { x: 0, y: 0 }, side: { x: 0, y: 0 }, detail: { x: 0, y: 0 },
}): PlateLayout {
  const contentTop = PAGE.marginTop + HEADER_BAND_H + 6;
  const contentBottom = PAGE.h - PAGE.marginBottom - FOOTER_H;
  const content = rect(PAGE.marginX, contentTop, PAGE.w - PAGE.marginX * 2, contentBottom - contentTop);
  const colW = (content.w - PAGE.gutter * 2) / 3;
  const cols = [0, 1, 2].map(i => rect(content.x + i * (colW + PAGE.gutter), content.y, colW, content.h));

  const captionH = 16;
  // 图框略小于栏宽，给尺寸延长线与厚度线留边
  const faceSize = Math.round(colW * 0.92);
  const dimGap = 30;

  const makeSlot = (col: Rect, kind: ViewKind, rowTop: number, size: number): Slot => {
    const frameX = col.x + (col.w - size) / 2 + (offset[kind]?.x ?? 0);
    const frameY = rowTop + (offset[kind]?.y ?? 0);
    const frame = rect(frameX, frameY, size, size);
    return {
      kind,
      frame,
      captionAt: { x: frame.x, y: frame.y + frame.h + captionH - 3 },
      dimZones: {
        top: rect(frame.x - 4, frame.y - dimGap, frame.w + 8, dimGap - 2),
        bottom: rect(frame.x - 4, frame.y + frame.h + 2, frame.w + 8, dimGap - 2),
      },
    };
  };

  const obverse = makeSlot(cols[0], 'obverse', content.y, faceSize);
  const reverse = makeSlot(cols[1], 'reverse', content.y, faceSize);

  // 右栏：侧视图（横向扁框）+ 字口特写（正方形）
  const sideH = Math.round(colW * 0.38);
  const side = makeSlot(cols[2], 'side', content.y, colW);
  side.frame = rect(side.frame.x, content.y + (offset.side?.y ?? 0), colW, sideH);
  side.captionAt = { x: side.frame.x, y: side.frame.y + sideH + captionH - 3 };
  side.dimZones = {
    top: rect(side.frame.x - 4, side.frame.y - dimGap, side.frame.w + 8, dimGap - 2),
    bottom: rect(side.frame.x - 4, side.frame.y + side.frame.h + 2, side.frame.w + 8, dimGap - 2),
  };

  const detailTop = side.frame.y + sideH + dimGap + 14;
  const detailSize = faceSize;
  const detail = makeSlot(cols[2], 'detail', detailTop, detailSize);
  detail.frame = rect(detail.frame.x, detailTop + (offset.detail?.y ?? 0), detailSize, detailSize);
  detail.captionAt = { x: detail.frame.x, y: detail.frame.y + detailSize + captionH - 3 };

  // 左栏正面图下方的注记专属区（避让后注记落在此处，不压图、不出页边）
  const annotationZone = rect(
    cols[0].x,
    obverse.frame.y + faceSize + captionH + 10,
    colW,
    86,
  );

  // 通栏规格表（页面底部）
  const specTable = rect(
    content.x,
    contentBottom - 52,
    content.w,
    44,
  );

  const header = rect(PAGE.marginX, PAGE.marginTop, content.w, HEADER_BAND_H - 8);
  const footer = rect(PAGE.marginX, PAGE.h - PAGE.marginBottom - FOOTER_H + 6, content.w, FOOTER_H - 8);

  return {
    header, footer, content, cols,
    slots: { obverse, reverse, side, detail },
    annotationZone,
    specTable,
  };
}

/** 图片按 contain 方式落入图框，返回实际绘制矩形 */
export function containRect(imgW: number, imgH: number, frame: Rect): Rect {
  const s = Math.min(frame.w / imgW, frame.h / imgH);
  const w = imgW * s, h = imgH * s;
  return rect(frame.x + (frame.w - w) / 2, frame.y + (frame.h - h) / 2, w, h);
}

/** 图像像素几何 → 版式点几何（配合 contain 映射） */
export function mapCircleToFrame(
  geom: { cx: number; cy: number; r: number },
  imgW: number, imgH: number,
  draw: Rect,
): { cx: number; cy: number; r: number } {
  const s = Math.min(draw.w / imgW, draw.h / imgH);
  const ox = draw.x + (draw.w - imgW * s) / 2;
  const oy = draw.y + (draw.h - imgH * s) / 2;
  return { cx: ox + geom.cx * s, cy: oy + geom.cy * s, r: geom.r * s };
}

export function mapRectToFrame(r: { x: number; y: number; w: number; h: number }, imgW: number, imgH: number, draw: Rect): Rect {
  const s = Math.min(draw.w / imgW, draw.h / imgH);
  const ox = draw.x + (draw.w - imgW * s) / 2;
  const oy = draw.y + (draw.h - imgH * s) / 2;
  return rect(ox + r.x * s, oy + r.y * s, r.w * s, r.h * s);
}

export interface DimensionLine {
  kind: 'diameter' | 'hole' | 'thickness';
  a: Pt;
  b: Pt;
  label: string;
  /** 尺寸线本体矩形包络，用于避让/校验 */
  envelope: Rect;
}

/** 生成正/背面的直径线（跨外圆）与穿径线（卡方孔内壁） */
export function buildFaceDimensions(
  geom: NonNullable<CoinRecord['images'][number]['geom']>,
  imgW: number, imgH: number,
  frame: Rect,
  m: Measurements,
): { lines: DimensionLine[] } {
  const draw = containRect(imgW, imgH, frame);
  const c = mapCircleToFrame(geom, imgW, imgH, draw);
  const lines: DimensionLine[] = [];

  // 直径线：水平跨过外圆，放在图框下方尺寸带
  const diaY = frame.y + frame.h + 16;
  const diaA: Pt = { x: c.cx - c.r, y: diaY };
  const diaB: Pt = { x: c.cx + c.r, y: diaY };
  lines.push({
    kind: 'diameter', a: diaA, b: diaB,
    label: `直径 ${fmtMM(m.diameter)}`,
    envelope: rect(Math.min(diaA.x, diaB.x), diaY - 7, Math.abs(diaB.x - diaA.x), 14),
  });

  // 穿径线：卡方孔内壁，放上方尺寸带
  if (geom.hole) {
    const hr = mapRectToFrame(geom.hole, imgW, imgH, draw);
    const holeY = frame.y - 12;
    const ha: Pt = { x: hr.x, y: holeY };
    const hb: Pt = { x: hr.x + hr.w, y: holeY };
    lines.push({
      kind: 'hole', a: ha, b: hb,
      label: `穿径 ${fmtMM(m.hole)}`,
      envelope: rect(Math.min(ha.x, hb.x), holeY - 7, Math.abs(hb.x - ha.x), 14),
    });
  }
  return { lines };
}

/** 侧视图厚度线：竖向置于侧视图左外侧留白（栏间距内），不压邻栏、不出页边 */
export function buildSideThickness(frame: Rect, m: Measurements): DimensionLine {
  const x = frame.x - 13;
  const a: Pt = { x, y: frame.y + 4 };
  const b: Pt = { x, y: frame.y + frame.h - 4 };
  return {
    kind: 'thickness', a, b,
    label: `厚薄 ${fmtMM(m.thickness)}`,
    envelope: rect(x - 7, Math.min(a.y, b.y), 14, Math.abs(b.y - a.y)),
  };
}

export interface PlacedAnnotation {
  box: Rect;
  lines: string[];
  text: string;
}

/**
 * 注记框自动避让：
 * 1) 首选锚点（视图下方）；
 * 2) 与尺寸线包络/其他注记相交则沿候选方位平移；
 * 3) 靠近内容区边缘按宽度折行（碰到边就换行）。
 * pinInside=true 时锚点即目标专属区，注记从区左上角起排并严格限制在区内。
 */
export function placeAnnotation(
  text: string,
  anchor: Rect,
  obstacles: Rect[],
  bounds: Rect,
  measure: (s: string) => number,
  lineHeight: number,
  pad = 6,
  pinInside = false,
): PlacedAnnotation {
  if (pinInside) {
    const maxW = anchor.w;
    const lines = wrapText(text, maxW - pad * 2, measure);
    const boxW = Math.max(...lines.map(l => measure(l)), 40) + pad * 2;
    const boxH = lines.length * lineHeight + pad * 2;
    const box = rect(anchor.x, anchor.y, Math.min(boxW, maxW), boxH);
    return { box, lines, text };
  }

  const maxW = Math.min(168, bounds.x + bounds.w - anchor.x);
  const lines = wrapText(text, maxW - pad * 2, measure);
  const boxW = Math.max(...lines.map(l => measure(l)), 40) + pad * 2;
  const boxH = lines.length * lineHeight + pad * 2;

  const candidates: Pt[] = [
    { x: anchor.x, y: anchor.y + anchor.h + 8 },
    { x: anchor.x, y: anchor.y - boxH - 8 },
    { x: anchor.x + anchor.w + 8, y: anchor.y },
    { x: anchor.x - boxW - 8, y: anchor.y },
  ];

  let chosen = candidates[0];
  for (const c of candidates) {
    const candidate = rect(c.x, c.y, boxW, boxH);
    if (candidate.x < bounds.x || candidate.x + boxW > bounds.x + bounds.w) {
      candidate.x = Math.max(bounds.x, Math.min(candidate.x, bounds.x + bounds.w - boxW));
    }
    if (candidate.y < bounds.y || candidate.y + boxH > bounds.y + bounds.h) continue;
    if (!obstacles.some(o => intersects(candidate, o))) { chosen = c; break; }
  }
  // 所有候选都冲突时，选重叠面积最小的
  let box = rect(chosen.x, chosen.y, boxW, boxH);
  let best = Infinity;
  for (const c of candidates) {
    const cand = rect(c.x, c.y, boxW, boxH);
    const overlap = obstacles.reduce((s, o) => s + rectsOverlapArea(cand, o), 0);
    if (overlap < best) { best = overlap; box = cand; }
  }
  return { box, lines, text };
}

/** 规格表四行数据（供渲染与导出共用） */
export function specRows(m: Measurements): [string, string][] {
  return [
    ['直径', fmtMM(m.diameter)],
    ['穿径', fmtMM(m.hole)],
    ['厚薄', fmtMM(m.thickness)],
    ['重量', fmtG(m.weight)],
  ];
}
