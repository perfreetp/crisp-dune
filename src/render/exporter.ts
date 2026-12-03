// 导出：带锈正背面图、分层示意图、每层遮罩/厚度说明，打包 zip（需求 9）
import JSZip from 'jszip';
import type { SideId, SideState, ThicknessStats } from '../types';
import { store } from '../store';
import { renderEngine, layerParamsSummary, describeSpot } from './renderer';
import { createCanvas, downloadBlob, formatPercent } from '../util/canvas';
import { drawGeometryOverlay } from '../util/geometry';

const SIDE_LABEL: Record<SideId, string> = { obv: '正面', rev: '背面' };
const LAYER_LABEL: Record<string, string> = {
  green: '底层·贴骨绿锈',
  earth: '中层·浮土锈',
  cinnabar: '局部·朱砂斑',
};

function canvasToPng(cv: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    cv.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 编码失败'))), 'image/png');
  });
}

/** 合成某一面的带锈成品图（全分辨率） */
function composeFinal(side: SideState, key: SideId): HTMLCanvasElement {
  if (!side.image) throw new Error(`缺少${SIDE_LABEL[key]}图像`);
  const cv = createCanvas(side.image.naturalWidth, side.image.naturalHeight);
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(side.image, 0, 0);
  renderEngine.composite(ctx, side, key, 'color', store.getCinnabarGuardMap(key), store.revision);
  return cv;
}

/** 分层示意图：底图 + 三层独立预览 + 厚度灰度，带中文标注 */
function composeSchematic(side: SideState, key: SideId, stats: ThicknessStats[]): HTMLCanvasElement {
  if (!side.image) throw new Error('no image');
  const w = side.image.naturalWidth;
  const h = side.image.naturalHeight;
  const pad = 28;
  const labelH = 44;
  const cell = Math.round(Math.min(w, h) * 0.42);
  const cols = 3;
  const rows = 2;
  const sheetW = pad * 2 + cols * cell + (cols - 1) * pad;
  const sheetH = pad * 2 + rows * (cell + labelH) + (rows - 1) * pad + 80;
  const sheet = createCanvas(sheetW, sheetH);
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, sheetW, sheetH);

  ctx.fillStyle = '#222';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(`钱币锈蚀分层示意图 · ${SIDE_LABEL[key]}`, pad, pad);

  const guard = store.getCinnabarGuardMap(key);
  const cells: { title: string; draw: () => void; sub: string }[] = [
    {
      title: '底图（展开图）',
      sub: side.imageName || '—',
      draw: () => ctx.drawImage(side.image!, 0, 0),
    },
    {
      title: LAYER_LABEL.green,
      sub: layerParamsSummary(side.green),
      draw: () => {
        const c = renderEngine.getLayerCanvas(side, key, 'green', guard, store.revision);
        if (c) ctx.drawImage(c, 0, 0);
      },
    },
    {
      title: LAYER_LABEL.earth,
      sub: layerParamsSummary(side.earth),
      draw: () => {
        const c = renderEngine.getLayerCanvas(side, key, 'earth', guard, store.revision);
        if (c) ctx.drawImage(c, 0, 0);
      },
    },
    {
      title: LAYER_LABEL.cinnabar,
      sub: side.spots.length ? `${side.spots.length} 处朱砂斑` : '无朱砂斑',
      draw: () => {
        const c = renderEngine.getLayerCanvas(side, key, 'cinnabar', guard, store.revision);
        if (c) ctx.drawImage(c, 0, 0);
      },
    },
    {
      title: '厚度灰度视图',
      sub: '越亮 = 叠加相对厚度越大',
      draw: () => {
        const c = renderEngine.getLayerCanvas(side, key, 'thickness', guard, store.revision);
        if (c) ctx.drawImage(c, 0, 0);
      },
    },
    {
      title: '带锈合成 + 几何对齐',
      sub: '青线=外郭/地章 橙线=穿郭/方孔',
      draw: () => {
        ctx.drawImage(side.image!, 0, 0);
        renderEngine.composite(ctx, side, key, 'color', guard, store.revision);
        if (side.geometry) drawGeometryOverlay(ctx, side.geometry, 1);
      },
    },
  ];

  cells.forEach((cellDef, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (cell + pad);
    const y = pad + 60 + row * (cell + labelH + pad);
    // 缩略底框
    ctx.fillStyle = '#1b1d22';
    ctx.fillRect(x, y, cell, cell);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cell, cell);
    ctx.clip();
    const scale = cell / Math.max(w, h);
    const ox = x + (cell - w * scale) / 2;
    const oy = y + (cell - h * scale) / 2;
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    cellDef.draw();
    ctx.restore();
    // 标注
    ctx.fillStyle = '#222';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(cellDef.title, x, y + cell + 6);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#555';
    wrapText(ctx, cellDef.sub, x, y + cell + 30, cell, 18);
  });

  // 统计行
  const statY = sheetH - 46;
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#444';
  const line = stats
    .map((s) => `${LAYER_LABEL[s.layer]}：覆盖 ${formatPercent(s.coverage)}，均厚 ${(s.meanThickness * 100).toFixed(1)}%，峰值 ${(s.maxThickness * 100).toFixed(1)}%`)
    .join('　');
  wrapText(ctx, line, pad, statY, sheetW - pad * 2, 20);
  return sheet;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number): void {
  let line = '';
  let yy = y;
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW) {
      ctx.fillText(line, x, yy);
      line = ch;
      yy += lh;
    } else {
      line += ch;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

/** 生成说明文档（Markdown） */
function buildReadme(sides: SideId[]): string {
  const now = new Date().toISOString();
  const lines: string[] = [];
  lines.push('# 钱币分层做锈导出说明');
  lines.push('');
  lines.push(`导出时间：${now}`);
  const preset = store.getActivePreset();
  lines.push(`坑口预设：${preset ? `${preset.name}（${preset.desc}）` : '未使用预设'}`);
  lines.push('');

  for (const key of sides) {
    const st = store.sides[key];
    if (!st.image) continue;
    const stats = renderEngine.getStats(st, key, store.getCinnabarGuardMap(key), store.revision);
    lines.push(`## ${SIDE_LABEL[key]}（${st.imageName}）`);
    if (st.geometry) {
      const g = st.geometry;
      lines.push(
        `- 几何对齐：圆心(${g.cx.toFixed(1)},${g.cy.toFixed(1)})，直径 ${g.diameter.toFixed(1)}px，穿口边长 ${g.holeSize.toFixed(1)}px，旋转 ${(g.holeRotation * 180 / Math.PI).toFixed(1)}°`,
      );
    }
    for (const id of ['green', 'earth'] as const) {
      const s = stats.find((x) => x.layer === id)!;
      lines.push(`### ${LAYER_LABEL[id]}`);
      lines.push(`- 遮罩范围：见 masks/${key}-${id}-mask.png（白色为覆盖区）`);
      lines.push(`- 参数：${layerParamsSummary(st[id])}`);
      lines.push(`- 统计：覆盖钱体 ${formatPercent(s.coverage)}，平均相对厚度 ${(s.meanThickness * 100).toFixed(1)}%，峰值 ${(s.maxThickness * 100).toFixed(1)}%`);
    }
    const cin = stats.find((x) => x.layer === 'cinnabar')!;
    lines.push(`### ${LAYER_LABEL.cinnabar}`);
    lines.push(`- 参数：颜色 ${st.cinnabar.color}，不透明度 ${(st.cinnabar.opacity * 100).toFixed(0)}%，混合 ${st.cinnabar.blend}，收束强度 ${(st.cinnabar.guardStrength * 100).toFixed(0)}%`);
    lines.push(`- 统计：覆盖 ${formatPercent(cin.coverage)}，均厚 ${(cin.meanThickness * 100).toFixed(1)}%`);
    st.spots.forEach((s, i) => lines.push(`  ${i + 1}. ${describeSpot(s)}`));
    lines.push('');
  }
  lines.push('## 文件清单');
  lines.push('- `final/`：带锈色正背面成品图');
  lines.push('- `layers/`：分层示意图（含几何对齐与厚度视图）');
  lines.push('- `masks/`：每层遮罩范围（灰度）与厚度灰度图');
  return lines.join('\n');
}

export interface ExportResult {
  zipBlob: Blob;
  count: number;
}

export async function exportProject(): Promise<ExportResult> {
  const sides: SideId[] = (['obv', 'rev'] as SideId[]).filter((k) => store.sides[k].image);
  if (sides.length === 0) throw new Error('请先导入至少一面展开图');

  const zip = new JSZip();
  let count = 0;
  for (const key of sides) {
    const st = store.sides[key];
    const guard = store.getCinnabarGuardMap(key);
    const stats = renderEngine.getStats(st, key, guard, store.revision);

    const finalCv = composeFinal(st, key);
    zip.file(`final/${key}-rusted.png`, await canvasToPng(finalCv));
    count++;

    zip.file(`layers/${key}-schematic.png`, await canvasToPng(composeSchematic(st, key, stats)));

    for (const id of ['green', 'earth'] as const) {
      zip.file(`masks/${key}-${id}-mask.png`, await canvasToPng(st.masks[id]));
      const layerCv = renderEngine.getLayerCanvas(st, key, id, guard, store.revision);
      if (layerCv) zip.file(`masks/${key}-${id}-rust.png`, await canvasToPng(layerCv));
    }
    const thickCv = renderEngine.getLayerCanvas(st, key, 'thickness', guard, store.revision);
    if (thickCv) zip.file(`masks/${key}-thickness.png`, await canvasToPng(thickCv));
    const cinCv = renderEngine.getLayerCanvas(st, key, 'cinnabar', guard, store.revision);
    if (cinCv) zip.file(`masks/${key}-cinnabar.png`, await canvasToPng(cinCv));
  }

  zip.file('README.md', buildReadme(sides));
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return { zipBlob, count };
}

export async function exportAndDownload(): Promise<void> {
  const { zipBlob } = await exportProject();
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  downloadBlob(zipBlob, `coin-rust-${stamp}.zip`);
}
