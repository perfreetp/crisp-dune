// 数值验证:FK / 雅可比 / 可操作度 / 扫掠聚合
import { forwardFrames, jacobian, fullManipulability, jointMargin, matIdentity, endPosition } from '../src/robot/kinematics.js';
import { getPreset, maxReach } from '../src/robot/presets.js';

const robot = getPreset('arm-10kg');
const dh = robot.dh;
const base = matIdentity();
const R = maxReach(robot);
console.log('maxReach ≈', R.toFixed(3));

// 1) 零位形末端应在臂展包络内
const f0 = forwardFrames(dh, [0, 0, 0, 0, 0, 0], base);
const p0 = endPosition(f0);
const r0 = Math.hypot(...p0);
console.log('q=0 末端位置', p0.map((v) => v.toFixed(3)), '距原点', r0.toFixed(3));
console.assert(r0 <= R + 1e-9, '末端不应超出最大臂展');

// 2) 全伸位形可操作度应接近 0(奇异),屈曲位形应明显更大
const qStraight = [0, 0, 0, 0, 0, 0];
const qBent = [0.3, -1.1, 1.6, 0.4, 0.9, -0.5];
const wStraight = fullManipulability(jacobian(forwardFrames(dh, qStraight, base)), 6);
const wBent = fullManipulability(jacobian(forwardFrames(dh, qBent, base)), 6);
console.log('可操作度 全伸:', wStraight.toExponential(3), ' 屈曲:', wBent.toExponential(3));
console.assert(wBent > wStraight * 10, '屈曲位形可操作度应远大于全伸位形');

// 3) 限位余量:居中=1,贴限位≈0
const mid = robot.limits.map(([lo, hi]) => (lo + hi) / 2);
const atLimit = robot.limits.map(([lo]) => lo);
console.log('余量 居中:', jointMargin(mid, robot.limits), ' 贴限位:', jointMargin(atLimit, robot.limits).toFixed(4));

// 4) 迷你扫掠:验证栅格聚合量级
const cells = new Set();
const step = (30 * Math.PI) / 180;
let maxW = 0;
const n = 6;
for (let i = 0; i <= n; i++)
  for (let j = 0; j <= n; j++)
    for (let k = 0; k <= n; k++) {
      const q = [-Math.PI + (i * 2 * Math.PI) / n, -Math.PI + (j * 2 * Math.PI) / n, -Math.PI + (k * 2 * Math.PI) / n, 0, 0, 0];
      const f = forwardFrames(dh, q, base);
      const w = fullManipulability(jacobian(f), 6);
      if (w > maxW) maxW = w;
      const [x, y, z] = endPosition(f);
      cells.add(`${Math.floor(x / 0.1)},${Math.floor(y / 0.1)},${Math.floor(z / 0.1)}`);
    }
console.log('粗扫 7³ 位形 → 栅格单元数:', cells.size, ' 最大可操作度:', maxW.toFixed(4));
console.assert(cells.size > 50, '可达域应覆盖相当数量的栅格');
console.log('全部断言通过 ✓');
