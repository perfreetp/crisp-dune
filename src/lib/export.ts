/**
 * 出片导出：
 * - Paper 原生 SVG（栅格自动内嵌 dataURL）
 * - PointText 替换为 opentype.js 字形轮廓（文字转曲，出版方免字体依赖）
 * - 带 A4 物理尺寸与 300dpi 元信息
 */
import { fontService } from './font-service.ts';
import { PAGE } from './layout.ts';

/** 遍历 Paper 文本项，生成转曲后的 SVG 字符串 */
export async function exportOutlinedSVG(scope: paper.PaperScope): Promise<string> {
  type TextItem = paper.PointText;
  const replacements: { item: TextItem; svg: string }[] = [];

  scope.project.getItems({ class: scope.PointText }).forEach((item) => {
    const t = item as TextItem;
    const size = Number(t.fontSize);
    const bold = t.fontWeight === '600' || t.fontWeight === 'bold';
    // PointText 的 point 是基线；justification 决定 x 语义
    let x = t.point.x;
    if (t.justification === 'center') x = t.position.x;
    if (t.justification === 'right') x = t.position.x + t.bounds.width / 2;
    const d = fontService.toPathData(t.content, x, t.point.y, size, bold);
    const fill = (t.fillColor as paper.Color | null)?.toCSS?.(false) ?? '#1a1a1a';
    replacements.push({
      item: t,
      svg: `<path d="${d}" fill="${fill}"/>`,
    });
  });

  // 临时把文本项隐藏 → 导出 → 用转曲 path 字符串注入
  const hidden = replacements.map(r => {
    const wasVisible = r.item.visible;
    r.item.visible = false;
    return { item: r.item, wasVisible };
  });

  let raw: string;
  try {
    raw = scope.project.exportSVG({ asString: true, bounds: 'content' }) as unknown as string;
  } finally {
    hidden.forEach(h => { h.item.visible = h.wasVisible; });
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(raw, 'image/svg+xml');
  const root = doc.documentElement as unknown as SVGSVGElement;
  root.setAttribute('width', `${PAGE.w}pt`);
  root.setAttribute('height', `${PAGE.h}pt`);
  root.setAttribute('viewBox', `0 0 ${PAGE.w} ${PAGE.h}`);
  root.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  addMetadata(doc, root);

  // 在第一个图层末尾追加全部转曲文字（保持最上层可见性）
  const targetLayer = doc.querySelector('g') ?? root;
  for (const r of replacements) {
    const wrap = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
    wrap.setAttribute('data-text', escapeAttr(r.item.content));
    wrap.innerHTML = r.svg;
    targetLayer.appendChild(wrap);
  }
  return new XMLSerializer().serializeToString(doc);
}

function addMetadata(doc: Document, root: SVGSVGElement): void {
  const meta = doc.createElementNS('http://www.w3.org/2000/svg', 'metadata');
  meta.textContent = JSON.stringify({
    tool: 'coin-catalog-plate',
    page: 'A4 portrait',
    sizePt: { w: PAGE.w, h: PAGE.h },
    sizeMm: { w: 210, h: 297 },
    exportDpi: 300,
    exportedAt: new Date().toISOString(),
  });
  root.prepend(meta);
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  triggerDownload(URL.createObjectURL(blob), filename);
}

export function downloadDataURL(filename: string, href: string): void {
  triggerDownload(href, filename);
}

function triggerDownload(href: string, filename: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 4000);
}

/** 文件名安全化 */
export function safeName(s: string): string {
  return (s || 'plate').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || 'plate';
}
