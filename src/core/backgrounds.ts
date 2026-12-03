// 程序化灰模/背景像素层：全部输出设计坐标系下的矩形/渐变绘制操作，
// 由 ECharts custom series 的 renderItem 落屏（渲染层始终是 ECharts）。
export interface BgOp {
  kind: 'rect' | 'gradient';
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  stops?: { offset: number; color: string }[];
  opacity?: number;
}

/** 确定性伪随机（同一图层每次重建结果一致） */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ridge(
  ops: BgOp[],
  x0: number,
  width: number,
  baseY: number,
  amp: number,
  color: string,
  seed: number,
  colW = 2,
) {
  const r = rng(seed);
  const p1 = r() * 10;
  const p2 = r() * 10;
  for (let x = x0; x < x0 + width; x += colW) {
    const t = (x - x0) / width;
    const h =
      amp * (0.55 + 0.45 * Math.sin(t * Math.PI * 2.2 + p1)) +
      amp * 0.35 * Math.sin(t * Math.PI * 5.1 + p2) +
      r() * 4;
    const top = Math.round(baseY - Math.max(6, h));
    ops.push({ kind: 'rect', x, y: top, w: colW + 0.5, h: baseY - top + 6, fill: color });
  }
}

export function buildBackgroundOps(bg: string): BgOp[] {
  const ops: BgOp[] = [];
  switch (bg) {
    case 'sky': {
      // 黄昏天空四段色带（色板 night 家族）
      ops.push({
        kind: 'gradient', x: 0, y: 0, w: 480, h: 168,
        stops: [
          { offset: 0, color: '#1d1a3a' },
          { offset: 0.42, color: '#2e2a5e' },
          { offset: 0.78, color: '#4a4488' },
          { offset: 1, color: '#6f66b8' },
        ],
      });
      // 星点 / 晚霞颗粒
      const r = rng(101);
      for (let i = 0; i < 90; i++) {
        const x = Math.floor(r() * 480);
        const y = Math.floor(r() * 120);
        const c = r() > 0.5 ? '#fff3c4' : '#b9a8e8';
        ops.push({ kind: 'rect', x, y, w: r() > 0.8 ? 2 : 1, h: 1, fill: c, opacity: 0.35 + r() * 0.5 });
      }
      // 顶部暗角压条
      ops.push({ kind: 'rect', x: 0, y: 0, w: 480, h: 10, fill: '#17182b', opacity: 0.35 });
      break;
    }
    case 'mountains': {
      ridge(ops, -10, 500, 168, 62, '#4a4488', 7); // 远山
      ridge(ops, -10, 500, 172, 40, '#3a3566', 21, 3); // 近一层山
      // 山顶受光像素
      const r = rng(31);
      for (let i = 0; i < 40; i++) {
        const x = Math.floor(r() * 480);
        const y = 120 + Math.floor(r() * 34);
        ops.push({ kind: 'rect', x, y, w: 2, h: 1, fill: '#6f66b8', opacity: 0.8 });
      }
      break;
    }
    case 'hills': {
      ridge(ops, -10, 500, 182, 26, '#2e2a5e', 42, 3); // 紫丘
      ridge(ops, -10, 500, 196, 18, '#274d33', 53, 2); // 草丘
      break;
    }
    case 'ground': {
      ops.push({ kind: 'rect', x: 0, y: 188, w: 480, h: 82, fill: '#2f6b3f' });
      ops.push({ kind: 'rect', x: 0, y: 188, w: 480, h: 3, fill: '#3f8f4f' });
      const r = rng(77);
      for (let i = 0; i < 320; i++) {
        const x = Math.floor(r() * 480);
        const y = 192 + Math.floor(r() * 76);
        const c = r() > 0.5 ? '#274d33' : '#3f8f4f';
        ops.push({ kind: 'rect', x, y, w: 1 + Math.floor(r() * 2), h: 1, fill: c, opacity: 0.8 });
      }
      // 地面横向像素层线
      for (let y = 206; y < 270; y += 12) {
        ops.push({ kind: 'rect', x: 0, y, w: 480, h: 1, fill: '#274d33', opacity: 0.5 });
      }
      break;
    }
    case 'path': {
      // 从画面底部通向角色的泥路（梯形列）
      for (let y = 196; y < 270; y += 2) {
        const t = (y - 196) / 74;
        const halfW = 10 + t * 52;
        const cx = 240 + Math.sin(t * 2.2) * 6;
        ops.push({ kind: 'rect', x: Math.round(cx - halfW), y, w: Math.round(halfW * 2), h: 2, fill: '#8a5f3c' });
      }
      const r = rng(99);
      for (let i = 0; i < 120; i++) {
        const y = 200 + Math.floor(r() * 68);
        const t = (y - 196) / 74;
        const halfW = 10 + t * 52;
        const cx = 240 + Math.sin(t * 2.2) * 6;
        const x = Math.round(cx - halfW + r() * halfW * 2);
        ops.push({ kind: 'rect', x, y, w: 2, h: 1, fill: r() > 0.5 ? '#a97c50' : '#6b4a2f' });
      }
      break;
    }
  }
  return ops;
}
