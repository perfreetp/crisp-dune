// 三次贝塞尔缓动:控制点 (x1,y1) (x2,y2),端点固定 (0,0)→(1,1)
// x 单调(控制点 x 钳制在 [0,1]),y 允许过冲。

export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  return function ease(x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i++) {
      t = (lo + hi) / 2;
      if (sampleX(t) < x) lo = t;
      else hi = t;
    }
    return sampleY(t);
  };
}

export const EASING_PRESETS = [
  { name: '线性', x1: 0.33, y1: 0.33, x2: 0.67, y2: 0.67 },
  { name: '缓入', x1: 0.42, y1: 0, x2: 1, y2: 1 },
  { name: '缓出', x1: 0, y1: 0, x2: 0.58, y2: 1 },
  { name: '缓入出', x1: 0.42, y1: 0, x2: 0.58, y2: 1 },
  { name: '底部停顿', x1: 0.55, y1: 0.9, x2: 0.45, y2: 0.1 },
  { name: '过冲', x1: 0.3, y1: 1.35, x2: 0.6, y2: 1 },
];
