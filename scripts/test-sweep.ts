// 端到端验证:直接调用 worker 的 compute,检查分区结果合理性
import { compute } from '../src/worker/sweep.worker.js';
import { DEFAULT_PARAMS } from '../src/types.js';
import { maxReach, getPreset } from '../src/robot/presets.js';

const params = { ...DEFAULT_PARAMS, stepDeg: 20, wristStepDeg: 90 }; // 粗一点,跑得快
const t0 = Date.now();
const r = compute(1, params);
const dt = Date.now() - t0;

console.log(`采样 ${r.sampleCount.toLocaleString()} · 栅格 ${r.cells.length} · 耗时 ${dt}ms · maxPos ${r.maxPos.toFixed(4)} · maxWrist ${r.maxWrist.toFixed(3)}`);

// 1) 栅格数量与边界
console.assert(r.cells.length > 500, '应有大量分区单元');
const R = maxReach(getPreset(params.robotId)) + params.baseHeight;
for (const axis of ['minX', 'maxX', 'minY', 'maxY', 'minZ', 'maxZ'] as const) {
  console.assert(Math.abs(r.bounds[axis]) <= R + 1e-6, `${axis} 超出包络`);
}
console.log('边界', Object.fromEntries(Object.entries(r.bounds).map(([k, v]) => [k, +v.toFixed(2)])));

// 2) 等级分布:安全与警示/危险应同时存在
const hist = [0, 0, 0, 0];
for (const c of r.cells) hist[c.level]++;
console.log('等级分布 安全/注意/警示/危险:', hist.join(' / '));
console.assert(hist[0] > 0, '应有安全区');
console.assert(hist[2] + hist[3] > 0, '应有警示/危险区');
console.assert(hist[3] < r.cells.length * 0.9, '不应整片都是危险区');

// 3) 奇异位形字段
const sample = r.cells.find((c) => c.level >= 2) ?? r.cells[0];
console.assert(sample.singularConfig.length === 6, '奇异位形应含 6 个关节角');
console.log('示例危险单元:', JSON.stringify({ ...sample, singularConfig: sample.singularConfig.map((v) => +v.toFixed(1)) }));

// 4) 底座高度变化应使 z 边界整体上移
const r2 = compute(2, { ...params, baseHeight: params.baseHeight + 0.5 });
console.assert(r2.bounds.minZ > r.bounds.minZ + 0.3, '抬高底座后可达域应上移');
console.log(`底座 +0.5m:minZ ${r.bounds.minZ.toFixed(2)} → ${r2.bounds.minZ.toFixed(2)} ✓`);

console.log('端到端验证通过 ✓');
