// 通用工具：画布、随机数、噪声

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

export function isCanvasBlank(cv: HTMLCanvasElement): boolean {
  const ctx = cv.getContext('2d')!;
  const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return false;
  }
  return true;
}

export function clearCanvas(cv: HTMLCanvasElement): void {
  cv.getContext('2d')!.clearRect(0, 0, cv.width, cv.height);
}

/** 可播种的 mulberry32 伪随机数 */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 值噪声 + 分形叠加，返回 0..1 */
export class ValueNoise {
  private perm: Uint8Array;

  constructor(seed = 1) {
    const rng = makeRng(seed);
    const p = new Uint8Array(512);
    const base = new Uint8Array(256);
    for (let i = 0; i < 256; i++) base[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [base[i], base[j]] = [base[j], base[i]];
    }
    for (let i = 0; i < 512; i++) p[i] = base[i & 255];
    this.perm = p;
  }

  private grad(ix: number, iy: number): number {
    return this.perm[(this.perm[ix & 255] + iy) & 255] / 255;
  }

  private static smooth(t: number): number {
    return t * t * (3 - 2 * t);
  }

  /** x/y 为任意尺度的采样坐标 */
  sample(x: number, y: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = ValueNoise.smooth(x - ix);
    const fy = ValueNoise.smooth(y - iy);
    const v00 = this.grad(ix, iy);
    const v10 = this.grad(ix + 1, iy);
    const v01 = this.grad(ix, iy + 1);
    const v11 = this.grad(ix + 1, iy + 1);
    const top = v00 + (v10 - v00) * fx;
    const bot = v01 + (v11 - v01) * fx;
    return top + (bot - top) * fy;
  }

  /** 分形布朗运动，输出 0..1 */
  fbm(x: number, y: number, octaves = 4, persistence = 0.5): number {
    let total = 0;
    let amp = 1;
    let freq = 1;
    let maxAmp = 0;
    for (let o = 0; o < octaves; o++) {
      total += this.sample(x * freq, y * freq) * amp;
      maxAmp += amp;
      amp *= persistence;
      freq *= 2;
    }
    return total / maxAmp;
  }
}

/** hex (#rgb / #rrggbb) 转 rgba 字符串 */
export function withAlpha(hex: string, alpha: number): string {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** 在两个 hex 颜色间线性插值，t=0 -> a, t=1 -> b，返回 #rrggbb */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const bl = Math.round(b1 + (b2 - b1) * t);
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(bl)}`;
}

export function clamp(v: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, v));
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function formatPercent(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

/** 画布高斯模糊（feather=0 时原样返回） */
export function blurCanvas(source: HTMLCanvasElement, radius: number): HTMLCanvasElement {
  if (radius <= 0.5) return source;
  const out = createCanvas(source.width, source.height);
  const ctx = out.getContext('2d')!;
  ctx.filter = `blur(${radius}px)`;
  ctx.drawImage(source, 0, 0);
  ctx.filter = 'none';
  return out;
}
