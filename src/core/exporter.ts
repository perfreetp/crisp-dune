// 资源导出：分层 @4x PNG（精确像素色值）+ scene.json 清单 + 交付文档 + ZIP。
// 全部在浏览器内用 canvas 重放像素图/背景操作生成，不依赖 ECharts 截图。
import JSZip from 'jszip';
import type { Studio } from './studio';
import type { ProjectState, Decoration, MergeGroup, BackgroundLayer } from './types';
import { SPRITE_MAP, makeColorTileSprite } from './sprites';
import { buildBackgroundOps } from './backgrounds';
import { paletteConventionMarkdown, assemblyGuideMarkdown, sceneJsonManifest, decoFileName, groupFileName } from './docs';

const EXPORT_SCALE = 4;

function canvasToDataUrl(cv: HTMLCanvasElement): string {
  return cv.toDataURL('image/png');
}

/** 按像素图字符栅格化（每字符 = scale×scale 硬边方块） */
function renderSpriteMap(map: string[], colors: Record<string, string>, scale: number): HTMLCanvasElement {
  const w = Math.max(...map.map((r) => r.length));
  const h = map.length;
  const cv = document.createElement('canvas');
  cv.width = w * scale;
  cv.height = h * scale;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < map[y].length; x++) {
      const ch = map[y][x];
      if (ch === '.' || ch === ' ') continue;
      const hex = colors[ch];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return cv;
}

function spriteOfDeco(d: Decoration) {
  if (d.blockId.startsWith('tile_') && d.tint) return makeColorTileSprite(d.tint);
  return SPRITE_MAP[d.blockId];
}

function renderDecorationPng(d: Decoration): string {
  const sp = spriteOfDeco(d);
  if (!sp) return '';
  return canvasToDataUrl(renderSpriteMap(sp.map, sp.colors, EXPORT_SCALE));
}

/** 背景整板：把 BgOp 重放到 480*4 × 270*4 画布 */
function renderBackgroundPng(layer: BackgroundLayer): string {
  const W = 480 * EXPORT_SCALE;
  const H = 270 * EXPORT_SCALE;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (const op of buildBackgroundOps(layer.bg)) {
    const x = op.x * EXPORT_SCALE, y = op.y * EXPORT_SCALE;
    const w = op.w * EXPORT_SCALE, h = op.h * EXPORT_SCALE;
    if (op.kind === 'gradient' && op.stops) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      for (const s of op.stops) g.addColorStop(s.offset, s.color);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = op.fill ?? '#fff';
      ctx.globalAlpha = op.opacity ?? 1;
    }
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
  }
  return canvasToDataUrl(cv);
}

/** 合并批次合成图：成员按场景坐标合成到裁剪包围盒，@4x */
function renderGroupPng(state: ProjectState, g: MergeGroup): { dataUrl: string; bounds: { x: number; y: number; w: number; h: number } } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const members: Array<{ d: Decoration; map: string[]; colors: Record<string, string>; w: number; h: number }> = [];
  for (const mid of g.memberLayerIds) {
    const ml = state.layers[mid] as { kind: 'deco'; decorationId: string } | undefined;
    const d = ml && state.decorations[ml.decorationId];
    if (!d) continue;
    const sp = spriteOfDeco(d);
    if (!sp) continue;
    const w = Math.max(...sp.map.map((r) => r.length));
    const h = sp.map.length;
    members.push({ d, map: sp.map, colors: sp.colors, w, h });
    x0 = Math.min(x0, d.x); y0 = Math.min(y0, d.y);
    x1 = Math.max(x1, d.x + w); y1 = Math.max(y1, d.y + h);
  }
  if (!members.length) return { dataUrl: '', bounds: { x: 0, y: 0, w: 0, h: 0 } };
  const bw = Math.ceil(x1 - x0), bh = Math.ceil(y1 - y0);
  const cv = document.createElement('canvas');
  cv.width = bw * EXPORT_SCALE; cv.height = bh * EXPORT_SCALE;
  const ctx = cv.getContext('2d')!;
  for (const m of members) {
    const ox = (m.d.x - x0) * EXPORT_SCALE;
    const oy = (m.d.y - y0) * EXPORT_SCALE;
    for (let y = 0; y < m.map.length; y++) {
      for (let x = 0; x < m.map[y].length; x++) {
        const ch = m.map[y][x];
        if (ch === '.' || ch === ' ') continue;
        const hex = m.colors[ch];
        if (!hex) continue;
        ctx.fillStyle = hex;
        ctx.fillRect(ox + x * EXPORT_SCALE, oy + y * EXPORT_SCALE, EXPORT_SCALE, EXPORT_SCALE);
      }
    }
  }
  return { dataUrl: canvasToDataUrl(cv), bounds: { x: x0, y: y0, w: bw, h: bh } };
}

function pixelSquarePng(): string {
  const cv = document.createElement('canvas');
  cv.width = 8; cv.height = 8;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(1, 1, 6, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(0, 0, 8, 1);
  ctx.fillRect(0, 0, 1, 8);
  return canvasToDataUrl(cv);
}

/** 生成全部交付文件：path -> 文本内容或 dataURL */
export async function buildExportFiles(studio: Studio): Promise<Record<string, string>> {
  const state = studio.state;
  const files: Record<string, string> = {};

  // 装饰实例文件名映射（与 manifest 共用）
  const decoFileNames: Record<string, string> = {};
  Object.values(state.decorations).forEach((d, i) => {
    decoFileNames[d.id] = decoFileName(d, i + 1);
  });

  files['scene.json'] = sceneJsonManifest(
    { state, batchCount: studio.getBatchCount(), fps: studio.getFps() },
    decoFileNames,
  );
  files['docs/色板与图层约定.md'] = paletteConventionMarkdown();
  files['docs/拼装说明.md'] = assemblyGuideMarkdown();
  files['fx/pixel_square.png'] = pixelSquarePng();

  for (const l of Object.values(state.layers)) {
    if (l.kind === 'character') {
      const sp = SPRITE_MAP[l.spriteId];
      if (sp) files[`layers/${l.exportName}.png`] = canvasToDataUrl(renderSpriteMap(sp.map, sp.colors, EXPORT_SCALE));
    } else if (l.kind === 'background') {
      files[`layers/${l.exportName}.png`] = renderBackgroundPng(l);
    }
  }

  for (const d of Object.values(state.decorations)) {
    const url = renderDecorationPng(d);
    if (url) files[`deco/${decoFileNames[d.id]}`] = url;
  }

  for (const g of Object.values(state.groups)) {
    const { dataUrl } = renderGroupPng(state, g);
    if (dataUrl) files[`batches/${groupFileName(g.id, g.family)}`] = dataUrl;
  }

  files['README_交付清单.txt'] = [
    'Pixel Scene Studio 导出包',
    `项目: ${state.projectName}`,
    `导出时间: ${new Date().toISOString()}`,
    `装饰实例: ${Object.keys(state.decorations).length} ｜ 粒子层: ${studio.particleLayers().length} ｜ 合并组: ${Object.keys(state.groups).length}`,
    '请先阅读 docs/拼装说明.md 与 docs/色板与图层约定.md；场景数据见 scene.json。',
    '关键铁律: char_xiaoou_left_arm 必须在 char_xiaoou_body 之上（第37格修复）。',
  ].join('\n');

  return files;
}

/** 打包为 ZIP Blob（供界面下载） */
export async function buildExportZip(studio: Studio): Promise<Blob> {
  const files = await buildExportFiles(studio);
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
    if (content.startsWith('data:')) {
      const base64 = content.split(',')[1] ?? '';
      zip.file(path, base64, { base64: true });
    } else {
      zip.file(path, content);
    }
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(text: string, filename: string, mime = 'text/markdown') {
  downloadBlob(new Blob([text], { type: `${mime};charset=utf-8` }), filename);
}
