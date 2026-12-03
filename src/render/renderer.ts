// 渲染引擎：遮罩 -> 锈色颗粒层 -> 合成；厚度灰度视图；统计（需求 2/3/4/5/8）
import type {
  BrushLayerId,
  BrushLayerParams,
  CinnabarSpot,
  SideState,
  ThicknessStats,
} from '../types';
import {
  ValueNoise,
  blurCanvas,
  clamp,
  createCanvas,
  hexToRgb,
  makeRng,
  mixHex,
} from '../util/canvas';

interface RenderedLayer {
  canvas: HTMLCanvasElement;
  stats: ThicknessStats;
}

interface SideCache {
  revisionAtRender: number;
  green?: RenderedLayer;
  earth?: RenderedLayer;
  cinnabar?: HTMLCanvasElement;
  thickness?: HTMLCanvasElement;
  thicknessStats: ThicknessStats[];
}

const noiseGreen = new ValueNoise(20240601);
const noiseEarth = new ValueNoise(1357911);

/** 读遮罩 alpha（0..255） */
function maskAlpha(mask: HTMLCanvasElement): Uint8ClampedArray {
  return mask.getContext('2d')!.getImageData(0, 0, mask.width, mask.height).data;
}

/**
 * 把一个遮罩层渲染成彩色锈层：
 * - 遮罩 alpha 决定覆盖范围
 * - thickness 决定颜色深浅（deep↔base↔light）与颗粒密度
 * - 分形噪声生成颗粒/锈花，羽化在遮罩预处理时完成
 */
function renderBrushLayer(st: SideState, id: BrushLayerId): RenderedLayer {
  const params = st[id];
  const mask = st.masks[id];
  const w = mask.width;
  const h = mask.height;
  const out = createCanvas(w, h);
  const ctx = out.getContext('2d')!;

  // 羽化：模糊后整体峰值略补偿，保证厚遮罩中心仍接近不透明
  let coverageSource = mask;
  if (params.feather > 0.5) {
    coverageSource = blurCanvas(mask, params.feather);
  }
  const src = maskAlpha(coverageSource);
  const img = ctx.createImageData(w, h);
  const dst = img.data;

  const [rBase, gBase, bBase] = hexToRgb(params.colors.base);
  const noise = id === 'green' ? noiseGreen : noiseEarth;
  const density = 0.25 + params.thickness * 0.7; // 颗粒密度随厚度上升
  const grainFreq = 1 / Math.max(2, params.grainScale * 6);
  const thickness = params.thickness;

  let covered = 0;
  let thicknessSum = 0;
  let maxT = 0;

  for (let p = 0, i = 0; p < src.length; p += 4, i += 4) {
    const coverage = src[p + 3] / 255;
    if (coverage < 0.004) continue;

    const x = (i / 4) % w;
    const y = Math.floor(i / 4 / w);

    // 颗粒：fbm 大尺度斑块 + 细尺度点粒
    const n1 = noise.fbm(x * grainFreq, y * grainFreq, 4, 0.55);
    const n2 = noise.sample(x * grainFreq * 6 + 500, y * grainFreq * 6 + 500);
    // 密度阈值：低密度时细颗粒被稀疏裁掉
    const grainGate = n2 > 1 - density * 0.55 ? 1 : 0;
    const mottle = n1 * 0.75 + n2 * 0.25 * grainGate;

    // 局部厚度 = 遮罩覆盖 × 全局厚度 × (0.75 + 颗粒起伏)
    const localT = clamp(coverage * thickness * (0.7 + mottle * 0.6));
    // 颜色明暗：以层厚度为锚点，薄锈偏亮、中心接近主色、仅颗粒凸起走向 deep
    const shade = clamp(0.12 + (localT / Math.max(0.01, thickness)) * 0.55 + (mottle - 0.5) * 0.22);
    let r: number, g: number, b: number;
    if (shade < 0.5) {
      const t = shade * 2;
      [r, g, b] = hexToRgb(mixHex(params.colors.light, params.colors.base, t));
    } else {
      const t = (shade - 0.5) * 2;
      [r, g, b] = hexToRgb(mixHex(params.colors.base, params.colors.deep, t));
    }

    // 颗粒亮点（锈花/结晶）
    if (grainGate && n2 > 0.82) {
      const glint = (n2 - 0.82) / 0.18;
      const [rl, gl, bl] = hexToRgb(params.colors.light);
      r = Math.round(r + (rl - r) * glint * 0.6);
      g = Math.round(g + (gl - g) * glint * 0.6);
      b = Math.round(b + (bl - b) * glint * 0.6);
    }

    // 层自身不透明度：范围 × 层不透明度，颗粒稀疏处略透
    const alpha = clamp(coverage * params.opacity * (0.55 + 0.45 * mottle));
    dst[i] = r;
    dst[i + 1] = g;
    dst[i + 2] = b;
    dst[i + 3] = Math.round(alpha * 255);

    if (coverage > 0.05) {
      covered++;
      thicknessSum += localT;
      if (localT > maxT) maxT = localT;
    }
  }
  ctx.putImageData(img, 0, 0);

  const total = w * h;
  const stats: ThicknessStats = {
    layer: id,
    coverage: covered / total,
    meanThickness: covered ? thicknessSum / covered : 0,
    maxThickness: maxT,
  };
  return { canvas: out, stats };
}

/** 朱砂斑：柔边圆斑 + 边缘散点（需求 4），并受边界收束抑制 */
function renderCinnabar(st: SideState, guard: HTMLCanvasElement | null): HTMLCanvasElement {
  const w = st.masks.green.width;
  const h = st.masks.green.height;
  const cv = createCanvas(w, h);
  const ctx = cv.getContext('2d')!;
  const [r0, g0, b0] = hexToRgb(st.cinnabar.color);

  for (const spot of st.spots) {
    const rng = makeRng(spot.seed);
    // 主斑：径向渐变柔边
    const grad = ctx.createRadialGradient(spot.x, spot.y, spot.radius * 0.15, spot.x, spot.y, spot.radius);
    grad.addColorStop(0, `rgba(${r0},${g0},${b0},${spot.opacity})`);
    grad.addColorStop(0.7, `rgba(${r0},${g0},${b0},${spot.opacity * 0.55})`);
    grad.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, spot.radius, 0, Math.PI * 2);
    ctx.fill();

    // 边缘散点
    const count = Math.round(18 + spot.scatter * 46);
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = spot.radius * (0.55 + rng() * (0.5 + spot.scatter * 0.9));
      const x = spot.x + Math.cos(ang) * dist;
      const y = spot.y + Math.sin(ang) * dist;
      const pr = spot.radius * (0.02 + rng() * 0.09) * (0.5 + spot.scatter);
      const a = spot.opacity * (0.15 + rng() * 0.5) * (1 - clamp((dist - spot.radius) / (spot.radius * 0.8)));
      ctx.fillStyle = `rgba(${r0},${g0},${b0},${clamp(a)})`;
      ctx.beginPath();
      ctx.arc(x, y, pr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 边界收束
  if (guard) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(guard, 0, 0);
    ctx.restore();
  }
  return cv;
}

/** 厚度灰度视图：三层叠加后的相对厚度（需求 8） */
function renderThickness(st: SideState, cinnabarCv: HTMLCanvasElement): HTMLCanvasElement {
  const w = st.masks.green.width;
  const h = st.masks.green.height;
  const cv = createCanvas(w, h);
  const ctx = cv.getContext('2d')!;
  const out = ctx.createImageData(w, h);
  const greenM = maskAlpha(blurCanvas(st.masks.green, st.green.feather));
  const earthM = maskAlpha(blurCanvas(st.masks.earth, st.earth.feather));
  const cin = cinnabarCv.getContext('2d')!.getImageData(0, 0, w, h).data;

  for (let p = 0, i = 0; p < greenM.length; p += 4, i += 4) {
    const gT = (greenM[p + 3] / 255) * st.green.thickness;
    const eT = (earthM[p + 3] / 255) * st.earth.thickness;
    const cT = (cin[p + 3] / 255) * 0.6;
    // 叠压：土锈在绿锈之上，厚度累加但封顶
    const t = clamp(gT * 0.7 + eT * 0.55 + cT * 0.35);
    const v = Math.round(t * 255);
    out.data[i] = out.data[i + 1] = out.data[i + 2] = v;
    out.data[i + 3] = v > 2 ? 255 : 0;
  }
  ctx.putImageData(out, 0, 0);
  return cv;
}

export class RenderEngine {
  private cache: Record<'obv' | 'rev', SideCache> = {
    obv: { revisionAtRender: -1, thicknessStats: [] },
    rev: { revisionAtRender: -1, thicknessStats: [] },
  };

  /** 确保某一面的全分辨率层缓存是最新的 */
  private ensure(side: SideState, key: 'obv' | 'rev', guardCinnabar: HTMLCanvasElement | null): void {
    const cache = this.cache[key];
    if (cache.revisionAtRender === this.currentRevision && cache.green && cache.earth) return;

    cache.green = renderBrushLayer(side, 'green');
    cache.earth = renderBrushLayer(side, 'earth');
    cache.cinnabar = renderCinnabar(side, guardCinnabar);
    cache.thickness = renderThickness(side, cache.cinnabar);
    cache.thicknessStats = [cache.green.stats, cache.earth.stats, this.cinnabarStats(side, cache.cinnabar)];
    cache.revisionAtRender = this.currentRevision;
  }

  private currentRevision = -1;

  private cinnabarStats(side: SideState, cv: HTMLCanvasElement): ThicknessStats {
    const data = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
    let covered = 0;
    let sum = 0;
    let max = 0;
    for (let i = 3; i < data.length; i += 4) {
      const a = data[i] / 255;
      if (a > 0.05) {
        covered++;
        sum += a;
        if (a > max) max = a;
      }
    }
    const total = cv.width * cv.height;
    return {
      layer: 'cinnabar',
      coverage: covered / total,
      meanThickness: covered ? sum / covered : 0,
      maxThickness: max,
    };
  }

  /**
   * 合成最终视图到目标 ctx。
   * mode: 'color' 带锈色正背面图；'thickness' 灰度厚度视图。
   */
  composite(
    target: CanvasRenderingContext2D,
    side: SideState,
    key: 'obv' | 'rev',
    mode: 'color' | 'thickness',
    guardCinnabar: HTMLCanvasElement | null,
    revision: number,
  ): ThicknessStats[] {
    this.currentRevision = revision;
    this.ensure(side, key, guardCinnabar);
    const cache = this.cache[key];

    if (mode === 'thickness' && cache.thickness) {
      target.drawImage(cache.thickness, 0, 0);
      return cache.thicknessStats;
    }

    if (side.green.visible && cache.green) {
      target.save();
      target.globalAlpha = 1;
      target.globalCompositeOperation = side.green.blend as GlobalCompositeOperation;
      target.drawImage(cache.green.canvas, 0, 0);
      target.restore();
    }
    if (side.earth.visible && cache.earth) {
      target.save();
      target.globalCompositeOperation = side.earth.blend as GlobalCompositeOperation;
      target.drawImage(cache.earth.canvas, 0, 0);
      target.restore();
    }
    if (side.cinnabar.visible && cache.cinnabar) {
      target.save();
      target.globalCompositeOperation = side.cinnabar.blend as GlobalCompositeOperation;
      target.globalAlpha = side.cinnabar.opacity;
      target.drawImage(cache.cinnabar, 0, 0);
      target.restore();
    }
    return cache.thicknessStats;
  }

  getStats(side: SideState, key: 'obv' | 'rev', guardCinnabar: HTMLCanvasElement | null, revision: number): ThicknessStats[] {
    this.currentRevision = revision;
    this.ensure(side, key, guardCinnabar);
    return this.cache[key].thicknessStats;
  }

  getLayerCanvas(side: SideState, key: 'obv' | 'rev', layer: BrushLayerId | 'cinnabar' | 'thickness', guardCinnabar: HTMLCanvasElement | null, revision: number): HTMLCanvasElement | null {
    this.currentRevision = revision;
    this.ensure(side, key, guardCinnabar);
    const c = this.cache[key];
    if (layer === 'cinnabar') return c.cinnabar ?? null;
    if (layer === 'thickness') return c.thickness ?? null;
    const brush = c[layer as BrushLayerId];
    return brush?.canvas ?? null;
  }

  invalidate(key?: 'obv' | 'rev'): void {
    if (key) this.cache[key].revisionAtRender = -1;
    else {
      this.cache.obv.revisionAtRender = -1;
      this.cache.rev.revisionAtRender = -1;
    }
  }
}

export const renderEngine = new RenderEngine();

/** 供导出器使用的斑块信息 */
export function describeSpot(s: CinnabarSpot): string {
  return `朱砂斑@(${Math.round(s.x)},${Math.round(s.y)}) r=${Math.round(s.radius)}px 透明度=${(s.opacity * 100).toFixed(0)}% 散点=${(s.scatter * 100).toFixed(0)}%`;
}

export function layerParamsSummary(p: BrushLayerParams): string {
  return `厚度=${(p.thickness * 100).toFixed(0)}% 不透明度=${(p.opacity * 100).toFixed(0)}% 羽化=${p.feather.toFixed(0)}px 混合=${p.blend} 颗粒尺度=${p.grainScale.toFixed(1)} 收束强度=${(p.guardStrength * 100).toFixed(0)}%`;
}
