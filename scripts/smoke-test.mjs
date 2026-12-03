// 端到端冒烟测试：在隔离临时库上启动服务，验证分页、建区、下发、幂等提交、复核退回全链路。
// 运行：npm run smoke
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orchard-smoke-'));
const dataDir = path.join(tmp, 'data');
const uploadDir = path.join(tmp, 'uploads');

let pass = 0;
let fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass += 1; console.log(`  ✅ ${name}`); }
  else { fail += 1; console.log(`  ❌ ${name} ${extra}`); }
}

const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function api(p, opts = {}) {
  const res = await fetch(BASE + p, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(opts.operator ? { 'X-Operator-Id': opts.operator } : {}),
      ...(opts.idem ? { 'Idempotency-Key': opts.idem } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let json = null;
  const text = await res.text();
  try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
  return { status: res.status, json, headers: res.headers };
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitHealthy(proc) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return true;
    } catch { /* 等待启动 */ }
    if (proc.exitCode !== null) throw new Error('服务器进程提前退出: ' + proc.stderrText);
    await sleep(300);
  }
  throw new Error('服务器启动超时');
}

const server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), ORCHARD_DATA_DIR: dataDir, ORCHARD_UPLOAD_DIR: uploadDir },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d.toString(); });
server.stderr.on('data', (d) => { serverLog += d.toString(); });
server.stderrText = '';
server.stderr.on('data', (d) => { server.stderrText += d.toString(); });

try {
  await waitHealthy(server);
  console.log('\n[1] 种子数据与总览');
  const stats = (await api('/api/stats/overview')).json;
  check('3 个地块', stats.plotCount === 3, JSON.stringify(stats));
  check('62 个分区', stats.zoneCount === 62, `got ${stats.zoneCount}`);
  check('11 张待复核单', stats.pendingReview === 11, `got ${stats.pendingReview}`);
  check('5 张超 15% 偏差待复核', stats.overThresholdPending === 5, `got ${stats.overThresholdPending}`);

  console.log('\n[2] 分页拉取分区（每页 20）');
  const p1 = (await api('/api/plots/plot-001/zones?page=1&pageSize=20')).json;
  check('东岭园共 48 分区', p1.total === 48, `got ${p1.total}`);
  check('第 1 页 20 条', p1.items.length === 20);
  check('hasMore=true', p1.hasMore === true);
  const p3 = (await api('/api/plots/plot-001/zones?page=3&pageSize=20')).json;
  check('第 3 页 8 条', p3.items.length === 8, `got ${p3.items.length}`);
  const map = (await api('/api/plots/plot-001/map')).json;
  check('地图接口返回全部 48 几何', map.zones.length === 48);

  console.log('\n[3] 新建地块 → 圈分区 → 生成测产单');
  const plot = (await api('/api/plots', { method: 'POST', operator: 'u-tech-01', body: { name: '冒烟测试园', areaMu: 12.5, variety: '测试橙', treeAge: 3 } })).json;
  check('新建地块返回 id', !!plot.id);
  const zone = (await api(`/api/plots/${plot.id}/zones`, {
    method: 'POST', operator: 'u-tech-01',
    body: { code: 'T1', name: '冒烟·T1', polygon: [[100, 100], [300, 100], [300, 300], [100, 300]], variety: '测试橙', treeAge: 3, areaMu: 4.2, benchmark: 14, sampleTreeCount: 3, fruitPointsCount: 4 },
  })).json;
  check('分区与测产单创建成功', !!zone.zoneId && !!zone.orderId, JSON.stringify(zone));
  let detail = (await api(`/api/orders/${zone.orderId}`, { operator: 'u-tech-01' })).json;
  check('新单状态 draft', detail.order.status === 'draft');
  check('生成流水含操作人与时间', detail.events.length === 1 && detail.events[0].operatorName === '林晓' && !!detail.events[0].createdAt);

  console.log('\n[4] 下发（校验农户）');
  const badDispatch = await api(`/api/orders/${zone.orderId}/dispatch`, { method: 'POST', operator: 'u-tech-01', body: {} });
  check('无农户下发返回 400', badDispatch.status === 400);
  const dispatch = await api(`/api/orders/${zone.orderId}/dispatch`, { method: 'POST', operator: 'u-tech-01', body: { farmerId: 'u-farmer-01' } });
  check('下发成功', dispatch.status === 200 && dispatch.json.status === 'dispatched');

  console.log('\n[5] 农户提交 + 幂等');
  const payload = {
    points: [
      { pointIndex: 1, treeNo: 1, fruitCount: 14, photoDataUrl: PNG_1PX },
      { pointIndex: 2, treeNo: 2, fruitCount: 15, photoDataUrl: PNG_1PX },
      { pointIndex: 3, treeNo: 3, fruitCount: 13, photoDataUrl: PNG_1PX },
      { pointIndex: 4, treeNo: 1, fruitCount: 16, photoDataUrl: PNG_1PX },
    ],
  };
  const submit1 = await api(`/api/orders/${zone.orderId}/submit`, { method: 'POST', operator: 'u-farmer-01', idem: 'smoke-key-1', body: payload });
  check('首次提交 200 且待复核', submit1.status === 200 && submit1.json.status === 'submitted', JSON.stringify(submit1.json));
  check('汇总总数 58 / 均值 14.5', submit1.json.totalFruits === 58 && submit1.json.avgPointFruits === 14.5);
  const submit2 = await api(`/api/orders/${zone.orderId}/submit`, { method: 'POST', operator: 'u-farmer-01', idem: 'smoke-key-1', body: payload });
  check('相同幂等键重复提交返回 duplicate', submit2.status === 200 && submit2.json.duplicate === true);
  detail = (await api(`/api/orders/${zone.orderId}`)).json;
  check('重复提交只落 4 条点位', detail.points.length === 4, `got ${detail.points.length}`);
  check('提交流水只有 1 条', detail.events.filter((e) => e.action === 'submit').length === 1);
  const submit3 = await api(`/api/orders/${zone.orderId}/submit`, { method: 'POST', operator: 'u-farmer-01', idem: 'smoke-key-2', body: payload });
  check('待复核状态再次提交被 409 拦截', submit3.status === 409);
  check('照片已落盘且可访问', (await fetch(`${BASE}${detail.points[0].photoUrl}`)).ok);

  console.log('\n[6] 主管复核：退回必须写原因');
  const rejectNoReason = await api(`/api/orders/${zone.orderId}/review`, { method: 'POST', operator: 'u-sup-01', body: { decision: 'rejected' } });
  check('退回无原因返回 400', rejectNoReason.status === 400);
  const reject = await api(`/api/orders/${zone.orderId}/review`, { method: 'POST', operator: 'u-sup-01', body: { decision: 'rejected', reason: '冒烟：偏差超限且照片不清晰，请重新采样。' } });
  check('退回成功', reject.status === 200 && reject.json.status === 'rejected');
  detail = (await api(`/api/orders/${zone.orderId}`)).json;
  const rejEvent = detail.events.find((e) => e.action === 'review_reject');
  check('退回流水记录主管操作人与时间', !!rejEvent && rejEvent.operatorName === '陈砚' && !!rejEvent.createdAt && rejEvent.note.includes('冒烟'));
  check('单据保存退回原因', detail.order.rejectReason.includes('冒烟'));

  console.log('\n[7] 农户重新提交 → 主管通过（闭环）');
  const resubmit = await api(`/api/orders/${zone.orderId}/submit`, { method: 'POST', operator: 'u-farmer-01', idem: 'smoke-key-3', body: payload });
  check('退回后可重新提交', resubmit.status === 200 && resubmit.json.status === 'submitted');
  const approve = await api(`/api/orders/${zone.orderId}/review`, { method: 'POST', operator: 'u-sup-01', body: { decision: 'approved', note: '复核通过' } });
  check('复核通过', approve.status === 200 && approve.json.status === 'approved');
  detail = (await api(`/api/orders/${zone.orderId}`)).json;
  check('完整流水 5 条（生成/下发/提交/退回/再提交/通过=6）', detail.events.length === 6, `got ${detail.events.length}`);

  console.log('\n[8] 缩略图与列表过滤');
  const thumb = await fetch(`${BASE}/api/plots/plot-001/thumbnail.svg`);
  const thumbText = await thumb.text();
  check('地块缩略图 SVG 可访问', thumb.ok && thumb.headers.get('content-type').includes('svg') && thumbText.includes('<svg'));
  const reviewQueue = (await api('/api/orders?status=submitted', { operator: 'u-sup-01' })).json;
  check('待复核列表为种子 11 单（冒烟单已通过）', Array.isArray(reviewQueue) && reviewQueue.length === 11, `got ${reviewQueue.length}`);
  const over = reviewQueue.filter((o) => Math.abs(o.deviationPct) > 15);
  check('待复核中超阈值 5 单', over.length === 5, `got ${over.length}`);

  if (fs.existsSync(path.join(ROOT, 'web', 'dist', 'index.html'))) {
    const spa = await fetch(`${BASE}/orders`);
    const spaText = await spa.text();
    check('SPA 路由回退返回 index.html', spa.ok && spaText.includes('<div id="root"'));
  } else {
    console.log('  ⏭️  跳过 SPA 检查（尚未 build）');
  }
} catch (e) {
  fail += 1;
  console.error('\n💥 冒烟测试异常:', e);
  console.error(serverLog.slice(-2000));
} finally {
  server.kill();
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
