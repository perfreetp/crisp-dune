/**
 * 样例钱体渲染图生成器（程序化绘制，无外部素材）：
 * - 正面/背面：外圆 + 方孔 + 钱文 + 锈色底
 * - 侧视：扁矩形断面
 * - 字口特写：外区局部放大，带地章颗粒与穿郭坡面
 * 输出 dataURL，与真实渲染图导入走同一管线。
 */
import type { Measurements, ViewKind } from '../src/types.ts';

export interface SampleSet {
  catalogNo: string;
  provenance: string;
  measurements: Measurements;
  images: { kind: ViewKind; name: string; dataUrl: string; w: number; h: number }[];
  sidecar: Measurements;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function patinaFill(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, seed: number): void {
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  grad.addColorStop(0, '#8fae7a');
  grad.addColorStop(0.55, '#5e7d52');
  grad.addColorStop(1, '#3c5140');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  // 锈斑（确定性伪随机）
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < 220; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * 0.95;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    const rr = 1 + rnd() * 4;
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(46,84,52,.55)' : 'rgba(143,174,122,.5)';
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
  }
}

function drawFace(size: number, chars: string[], seed: number): string {
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = '#f4f2ec'; ctx.fillRect(0, 0, size, size);
  const cx = size / 2, cy = size / 2, r = size * 0.45;
  patinaFill(ctx, cx, cy, r, seed);
  // 外郭
  ctx.strokeStyle = '#2f4634'; ctx.lineWidth = size * 0.012;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.94, 0, Math.PI * 2); ctx.stroke();
  // 方孔与穿郭坡面
  const hs = size * 0.11;
  const grad = ctx.createLinearGradient(cx - hs, cy - hs, cx + hs, cy + hs);
  grad.addColorStop(0, '#20281f'); grad.addColorStop(1, '#4a5c47');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - hs, cy - hs, hs * 2, hs * 2);
  ctx.strokeStyle = '#6d8563'; ctx.lineWidth = size * 0.008;
  ctx.strokeRect(cx - hs * 1.18, cy - hs * 1.18, hs * 2.36, hs * 2.36);
  // 四字钱文（上下右左）
  ctx.fillStyle = '#d8d2bd';
  ctx.font = `600 ${size * 0.16}px "Noto Serif SC", serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const d = r * 0.58;
  const pos: [number, number][] = [[0, -1], [0, 1], [1, 0], [-1, 0]];
  chars.forEach((ch, i) => {
    ctx.fillText(ch, cx + pos[i][0] * d, cy + pos[i][1] * d);
  });
  return c.toDataURL('image/png');
}

function drawSide(w: number, h: number): string {
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#f4f2ec'; ctx.fillRect(0, 0, w, h);
  const x = w * 0.08, y = h * 0.32, rw = w * 0.84, rh = h * 0.36;
  const grad = ctx.createLinearGradient(0, y, 0, y + rh);
  grad.addColorStop(0, '#7a9468'); grad.addColorStop(0.5, '#4f6b48'); grad.addColorStop(1, '#374d36');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(x, y, rw, rh, rh * 0.5);
  ctx.fill();
  ctx.strokeStyle = '#2c3f2c'; ctx.lineWidth = 1.5; ctx.stroke();
  // 边缘锈迹
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = 'rgba(40,66,42,.5)';
    ctx.fillRect(x + Math.random() * rw, y + (Math.random() > 0.5 ? 0 : rh - 2), 2, 2);
  }
  return c.toDataURL('image/png');
}

function drawDetail(size: number): string {
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = '#3a4f3a'; ctx.fillRect(0, 0, size, size);
  // 地章颗粒
  for (let i = 0; i < 2600; i++) {
    const v = 60 + Math.random() * 60;
    ctx.fillStyle = `rgba(${v},${v + 18},${v * 0.8},.35)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.6, 1.6);
  }
  // 穿郭坡面（右下角斜入方孔）
  const hx = size * 0.55, hy = size * 0.55, hs = size * 0.42;
  const grad = ctx.createLinearGradient(hx, hy, hx + hs, hy + hs);
  grad.addColorStop(0, '#6f8866'); grad.addColorStop(0.5, '#33422f'); grad.addColorStop(1, '#151b14');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(hx, hy); ctx.lineTo(hx + hs, hy); ctx.lineTo(hx + hs, hy + hs); ctx.lineTo(hx, hy + hs);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#93a98a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + hs, hy); ctx.stroke();
  // 字口笔画凸起（左上）
  ctx.fillStyle = '#c9c2ab';
  ctx.font = `700 ${size * 0.3}px "Noto Serif SC", serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('寶', size * 0.3, size * 0.3);
  return c.toDataURL('image/png');
}

export function buildSampleSet(): SampleSet {
  const measurements: Measurements = { diameter: 24.6, hole: 8.1, thickness: 1.4, weight: 3.86 };
  return {
    catalogNo: '藏·2026·0017',
    provenance: '陕西西安坑',
    measurements,
    sidecar: measurements,
    images: [
      { kind: 'obverse', name: 'sample-obverse.png', dataUrl: drawFace(640, ['開', '元', '通', '寶'], 7), w: 640, h: 640 },
      { kind: 'reverse', name: 'sample-reverse.png', dataUrl: drawFace(640, ['月', '', '', ''], 23), w: 640, h: 640 },
      { kind: 'side', name: 'sample-side.png', dataUrl: drawSide(900, 260), w: 900, h: 260 },
      { kind: 'detail', name: 'sample-detail.png', dataUrl: drawDetail(800), w: 800, h: 800 },
    ],
  };
}
