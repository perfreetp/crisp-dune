/** 导出前校验：尺寸线不压字口、注记不重叠、数据完整性 */
import type { Rect, CoinRecord, ValidationIssue, ViewKind } from '../types.ts';
import type { DimensionLine, PlacedAnnotation, PlateLayout } from './layout.ts';
import { containRect, mapCircleToFrame } from './layout.ts';
import { intersects, rectsOverlapArea, segmentHitsRect } from './geometry.ts';

export interface ValidationInput {
  record: CoinRecord;
  layout: PlateLayout;
  dimensions: Partial<Record<ViewKind, DimensionLine[]>>;
  annotations: PlacedAnnotation[];
}

const REQUIRED_VIEWS: ViewKind[] = ['obverse', 'reverse', 'side'];
const VIEW_LABEL: Record<ViewKind, string> = {
  obverse: '正面', reverse: '背面', side: '侧视', detail: '字口特写',
};

export function validatePlate(input: ValidationInput): ValidationIssue[] {
  const { record, layout, dimensions, annotations } = input;
  const issues: ValidationIssue[] = [];

  // 1) 视图与测量数据完整性
  for (const kind of REQUIRED_VIEWS) {
    if (!record.images.some(i => i.kind === kind)) {
      issues.push({ level: 'error', code: 'missing-view', view: kind, message: `缺少${VIEW_LABEL[kind]}渲染图` });
    }
  }
  if (!record.images.some(i => i.kind === 'detail')) {
    issues.push({ level: 'warning', code: 'missing-detail', view: 'detail', message: '未导入字口特写图' });
  }
  const m = record.measurements;
  (['diameter', 'hole', 'thickness', 'weight'] as const).forEach(key => {
    if (m[key] === null) {
      const label = { diameter: '直径', hole: '穿径', thickness: '厚薄', weight: '重量' }[key];
      issues.push({ level: 'warning', code: `missing-measure-${key}`, message: `未填写${label}读数` });
    }
  });
  if (m.diameter !== null && m.hole !== null && m.hole >= m.diameter) {
    issues.push({ level: 'error', code: 'hole-ge-diameter', message: '穿径读数大于等于直径，卡尺数据异常' });
  }
  if (m.thickness !== null && m.diameter !== null && m.thickness > m.diameter) {
    issues.push({ level: 'warning', code: 'thickness-odd', message: '厚薄大于直径，请复核侧视图与读数' });
  }
  if (!record.catalogNo && !record.annotation.note && !record.annotation.patinaGrade && !record.annotation.legibility) {
    issues.push({ level: 'warning', code: 'empty-annotation', message: '尚未填写藏品编号或品相注记' });
  }

  // 2) 收集所有图片实际绘制矩形
  const drawRects: { view: ViewKind; rect: Rect }[] = [];
  for (const img of record.images) {
    const slot = layout.slots[img.kind];
    drawRects.push({ view: img.kind, rect: containRect(img.w, img.h, slot.frame) });
  }

  // 3) 尺寸线不得压任何图片区域（字口/地章），线本体线段相交判定
  for (const [view, lines] of Object.entries(dimensions) as [ViewKind, DimensionLine[]][]) {
    for (const line of lines) {
      for (const dr of drawRects) {
        if (segmentHitsRect(line.a, line.b, dr.rect)) {
          issues.push({
            level: 'error', code: 'dim-on-image', view,
            message: `${line.label} 的尺寸线压到${VIEW_LABEL[dr.view]}图（字口/地章），请调整视图位置`,
          });
        }
      }
    }
  }

  // 4) 直径线必须跨过拟合外圆（端点覆盖外圆两侧）
  for (const kind of ['obverse', 'reverse'] as const) {
    const img = record.images.find(i => i.kind === kind);
    const lines = dimensions[kind];
    if (img?.geom && lines) {
      const draw = containRect(img.w, img.h, layout.slots[kind].frame);
      const c = mapCircleToFrame(img.geom, img.w, img.h, draw);
      const dia = lines.find(l => l.kind === 'diameter');
      if (dia) {
        const covers = Math.min(dia.a.x, dia.b.x) <= c.cx - c.r + 0.5 && Math.max(dia.a.x, dia.b.x) >= c.cx + c.r - 0.5;
        if (!covers) {
          issues.push({ level: 'error', code: 'diameter-span', view: kind, message: `${VIEW_LABEL[kind]}直径线未跨过钱体外圆` });
        }
      }
    }
  }

  // 5) 注记框两两不重叠，且不压尺寸线包络
  for (let i = 0; i < annotations.length; i++) {
    for (let j = i + 1; j < annotations.length; j++) {
      const overlap = rectsOverlapArea(annotations[i].box, annotations[j].box);
      if (overlap > 1) {
        issues.push({ level: 'error', code: 'annotation-overlap', message: '品相注记框相互重叠，请重新避让排版' });
        break;
      }
    }
    for (const lines of Object.values(dimensions)) {
      for (const line of lines ?? []) {
        if (intersects(annotations[i].box, line.envelope)) {
          issues.push({ level: 'error', code: 'annotation-on-dim', message: `注记框压住尺寸线（${line.label}）` });
        }
      }
    }
    if (!intersects(annotations[i].box, layout.content) && !rectsOverlapArea(annotations[i].box, layout.content)) {
      issues.push({ level: 'error', code: 'annotation-out-of-page', message: '注记框超出页面内容区' });
    }
  }

  // 6) 叠合对齐：已偏移却未锁定 → 提醒
  for (const kind of ['obverse', 'reverse'] as const) {
    const ov = record.overlays[kind];
    if (ov && ov.baseImageId && (ov.dx !== 0 || ov.dy !== 0) && !ov.locked) {
      issues.push({ level: 'warning', code: 'overlay-unlocked', view: kind, message: `${VIEW_LABEL[kind]}拓片叠合已偏移但尚未锁定位置` });
    }
  }

  return issues;
}
