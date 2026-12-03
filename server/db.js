// SQLite 数据层 + 确定性种子数据
// 使用 Node 22+ 内置的 node:sqlite（零原生依赖）
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nowIso, uid, mulberry32, hoursAgoIso } from './util.js';
import { seedPhotoSvg } from './svg.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.ORCHARD_DATA_DIR
  ? path.resolve(process.env.ORCHARD_DATA_DIR)
  : path.join(__dirname, 'data');
export const UPLOAD_DIR = process.env.ORCHARD_UPLOAD_DIR
  ? path.resolve(process.env.ORCHARD_UPLOAD_DIR)
  : path.join(__dirname, 'uploads');
const SEED_PHOTO_DIR = path.join(UPLOAD_DIR, 'photos', 'seed');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(SEED_PHOTO_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'orchard.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS operators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,          -- technician | supervisor | farmer
  title TEXT,
  phone TEXT
);
CREATE TABLE IF NOT EXISTS plots (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT,
  variety TEXT,
  tree_age REAL DEFAULT 0,
  area_mu REAL DEFAULT 0,
  polygon TEXT NOT NULL,      -- JSON: [[x,y],...] 坐标系 1000x640
  created_by TEXT,
  created_by_name TEXT,
  created_at TEXT,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS zones (
  id TEXT PRIMARY KEY,
  plot_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  polygon TEXT NOT NULL,
  variety TEXT,
  tree_age REAL DEFAULT 0,
  area_mu REAL DEFAULT 0,
  benchmark_point_fruits REAL DEFAULT 14,  -- 基准单点挂果数（偏差判定基线）
  sort_no INTEGER DEFAULT 0,
  created_by TEXT,
  created_by_name TEXT,
  created_at TEXT,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  zone_id TEXT NOT NULL,
  plot_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',     -- draft|dispatched|submitted|approved|rejected
  sample_tree_count INTEGER DEFAULT 5,     -- 指定采样株数
  fruit_points_count INTEGER DEFAULT 12,   -- 指定挂果点位数量
  farmer_id TEXT,
  farmer_name TEXT,
  total_fruits INTEGER DEFAULT 0,
  avg_point_fruits REAL DEFAULT 0,
  benchmark REAL DEFAULT 14,
  deviation_pct REAL DEFAULT 0,             -- 相对基准偏差 %
  submitted_at TEXT,
  reviewed_by TEXT,
  reviewed_by_name TEXT,
  reviewed_at TEXT,
  review_decision TEXT,
  reject_reason TEXT,
  idempotency_key TEXT,
  created_by TEXT,
  created_by_name TEXT,
  created_at TEXT,
  dispatched_at TEXT,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS points (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  point_index INTEGER NOT NULL,
  tree_no INTEGER DEFAULT 1,
  fruit_count INTEGER DEFAULT 0,
  photo_url TEXT,
  note TEXT,
  recorded_by TEXT,
  recorded_by_name TEXT,
  created_at TEXT,
  UNIQUE(order_id, point_index)
);
CREATE TABLE IF NOT EXISTS status_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  operator_id TEXT,
  operator_name TEXT,
  operator_role TEXT,
  note TEXT,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS submissions (
  idempotency_key TEXT PRIMARY KEY,
  order_id TEXT,
  response_json TEXT NOT NULL,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_zones_plot ON zones(plot_id);
CREATE INDEX IF NOT EXISTS idx_orders_plot ON orders(plot_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_points_order ON points(order_id);
CREATE INDEX IF NOT EXISTS idx_events_order ON status_events(order_id);
`);

// ---------- 种子数据 ----------
const OPERATORS = [
  ['u-tech-01', '林晓', 'technician', '技术员 · 农艺师 T017', '138****2201'],
  ['u-sup-01', '陈砚', 'supervisor', '主管 · 质检复核 S003', '139****8830'],
  ['u-farmer-01', '周大山', 'farmer', '农户 · 东岭村', '137****5512'],
  ['u-farmer-02', '李秀兰', 'farmer', '农户 · 西河乡', '136****7745'],
  ['u-farmer-03', '王德福', 'farmer', '农户 · 北坡村', '135****9023'],
];

// 地图坐标空间 1000 x 640
const PLOT1_POLY = [
  [70, 120], [180, 60], [360, 45], [520, 70], [700, 55], [860, 110], [930, 240],
  [905, 400], [840, 540], [640, 585], [430, 575], [260, 600], [120, 540], [60, 400], [55, 250],
];
const PLOT2_POLY = [
  [90, 150], [200, 95], [420, 80], [640, 95], [830, 120], [915, 230], [900, 420],
  [820, 540], [600, 560], [380, 545], [180, 560], [85, 450], [70, 280],
];
const PLOT3_POLY = [
  [80, 180], [220, 100], [470, 90], [700, 120], [880, 190], [920, 330], [870, 480],
  [700, 560], [480, 575], [260, 555], [110, 480], [60, 330],
];

const GRID = (x0, y0, x1, y1, cols, rows, inset = 4) => {
  const cw = (x1 - x0) / cols;
  const ch = (y1 - y0) / rows;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ax = x0 + c * cw + inset;
      const ay = y0 + r * ch + inset;
      const bx = x0 + (c + 1) * cw - inset;
      const by = y0 + (r + 1) * ch - inset;
      cells.push({
        code: `${String.fromCharCode(65 + c)}${r + 1}`,
        polygon: [[ax, ay], [bx, ay], [bx, by], [ax, by]],
      });
    }
  }
  return cells;
};

const PLOT_SEEDS = [
  {
    id: 'plot-001', code: 'DK-01', name: '东岭脐橙园', address: '江西省赣州市信丰县东岭村',
    variety: '赣南脐橙', treeAge: 8, areaMu: 86.5, polygon: PLOT1_POLY,
    grid: GRID(95, 95, 905, 545, 8, 6), short: '东岭', farmer: OPERATORS[2],
    status: {
      submitted: { 2: 0.24, 7: -0.22, 13: 0.09, 19: -0.06, 25: 0.20, 31: -0.23, 37: 0.04, 42: -0.1 },
      approved: new Set([0, 5, 10, 20, 30, 40]),
      rejected: { 3: -0.21, 15: 0.22, 28: -0.21 },
      dispatched: new Set([1, 8, 14, 21, 27, 33, 39, 44, 46, 47]),
      reasons: {
        3: '该分区实测单点挂果均值较基准偏低约21%，但照片点位多集中在树冠外围向阳枝，选点不随机；请按随机点位重新采样并补拍内膛果。',
        15: '汇总挂果总数与指定采样株数不匹配：8 株采样树仅记录了 6 株的点位，存在漏株；请补全采样株后重新提交。',
        28: '实测均值低于基准 20% 以上，且多张照片模糊、无法辨识果实数量，留证不充分；请重拍清晰照片并复核挂果数。',
      },
    },
  },
  {
    id: 'plot-002', code: 'XH-02', name: '西河蜜橘基地', address: '江西省抚州市南丰县西河乡',
    variety: '南丰蜜橘', treeAge: 5, areaMu: 52.0, polygon: PLOT2_POLY,
    grid: GRID(120, 120, 880, 500, 4, 2), short: '西河', farmer: OPERATORS[3],
    status: {
      submitted: { 1: -0.2, 5: 0.07 },
      approved: new Set([0]),
      rejected: { 3: 0.24 },
      dispatched: new Set([2, 6]),
      reasons: {
        3: '偏差超过 15% 阈值，且相邻点位照片场景高度雷同、疑似重复计数；请更换独立点位重新采样上报。',
      },
    },
  },
  {
    id: 'plot-003', code: 'BP-03', name: '北坡苹果园', address: '陕西省延安市洛川县北坡村',
    variety: '红富士苹果', treeAge: 12, areaMu: 64.0, polygon: PLOT3_POLY,
    grid: GRID(120, 140, 880, 520, 3, 2), short: '北坡', farmer: OPERATORS[4],
    status: {
      submitted: { 2: 0.03 },
      approved: new Set([0]),
      rejected: {},
      dispatched: new Set([1, 4]),
      reasons: {},
    },
  },
];

const VARIETY_POOL = {
  '赣南脐橙': ['赣南脐橙', '赣南脐橙', '纽荷尔脐橙'],
  '南丰蜜橘': ['南丰蜜橘', '南丰蜜橘', '南丰蜜橘'],
  '红富士苹果': ['红富士苹果', '红富士苹果', '嘎啦苹果'],
};

function seedDatabase() {
  const countRow = db.prepare('SELECT COUNT(*) AS c FROM plots').get();
  if (countRow.c > 0) return false;

  const insOperator = db.prepare('INSERT INTO operators (id,name,role,title,phone) VALUES (?,?,?,?,?)');
  for (const o of OPERATORS) insOperator.run(...o);

  const insPlot = db.prepare(`INSERT INTO plots (id,code,name,address,variety,tree_age,area_mu,polygon,created_by,created_by_name,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insZone = db.prepare(`INSERT INTO zones (id,plot_id,code,name,polygon,variety,tree_age,area_mu,benchmark_point_fruits,sort_no,created_by,created_by_name,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insOrder = db.prepare(`INSERT INTO orders (id,code,zone_id,plot_id,status,sample_tree_count,fruit_points_count,farmer_id,farmer_name,total_fruits,avg_point_fruits,benchmark,deviation_pct,submitted_at,reviewed_by,reviewed_by_name,reviewed_at,review_decision,reject_reason,created_by,created_by_name,created_at,dispatched_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insPoint = db.prepare(`INSERT INTO points (id,order_id,point_index,tree_no,fruit_count,photo_url,note,recorded_by,recorded_by_name,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const insEvent = db.prepare(`INSERT INTO status_events (id,order_id,action,from_status,to_status,operator_id,operator_name,operator_role,note,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);

  const tech = OPERATORS[0];
  const sup = OPERATORS[1];
  let orderSeq = 0;
  let photoCount = 0;

  const tx = db;
  try {
    tx.exec('BEGIN');
    for (const plotCfg of PLOT_SEEDS) {
      const plotCreated = hoursAgoIso(26 * 24 + Math.floor(plotCfg.areaMu));
      insPlot.run(plotCfg.id, plotCfg.code, plotCfg.name, plotCfg.address, plotCfg.variety,
        plotCfg.treeAge, plotCfg.areaMu, JSON.stringify(plotCfg.polygon), tech[0], tech[1], plotCreated, plotCreated);

      const n = plotCfg.grid.length;
      for (let i = 0; i < n; i++) {
        const cell = plotCfg.grid[i];
        const rnd = mulberry32(20261204 + plotCfg.id.charCodeAt(5) * 1000 + i * 37);
        const zoneId = `z-${plotCfg.id.slice(-2)}-${String(i + 1).padStart(2, '0')}`;
        const zoneCreated = hoursAgoIso(24 * 24 + i * 5);
        const varietyList = VARIETY_POOL[plotCfg.variety] || [plotCfg.variety];
        const variety = varietyList[Math.floor(rnd() * varietyList.length)];
        const treeAge = Math.max(2, Math.round(plotCfg.treeAge + (rnd() * 4 - 2)));
        const areaMu = +((plotCfg.areaMu / n) * (0.9 + rnd() * 0.2)).toFixed(2);
        const benchmark = Math.round(12 + rnd() * 6); // 12..18 基准单点挂果

        insZone.run(zoneId, plotCfg.id, cell.code, `${plotCfg.short}·${cell.code}`, JSON.stringify(cell.polygon),
          variety, treeAge, areaMu, benchmark, i + 1, tech[0], tech[1], zoneCreated, zoneCreated);

        orderSeq += 1;
        const seq = orderSeq;
        const orderId = `ord-${String(seq).padStart(4, '0')}`;
        const orderCode = `CY20261120-${String(seq).padStart(3, '0')}`;
        const sampleTrees = 5 + Math.floor(rnd() * 4);          // 5..8 采样株
        const pointCount = 12 + (i % 5) * 2;                     // 12..20 点位
        const baseH = 100 + seq * 3;
        const tCreated = hoursAgoIso(baseH);
        const tDispatch = hoursAgoIso(baseH - 20);
        const tSubmit = hoursAgoIso(baseH - 52);
        const tReview = hoursAgoIso(baseH - 78);

        // 状态判定
        const st = plotCfg.status;
        let status = 'draft';
        let devTarget = null;
        let reviewDecision = null;
        let rejectReason = null;
        if (st.submitted[i] !== undefined) { status = 'submitted'; devTarget = st.submitted[i]; }
        else if (st.approved.has(i)) { status = 'approved'; devTarget = (rnd() * 0.1 - 0.05); reviewDecision = 'approved'; }
        else if (st.rejected[i] !== undefined) { status = 'rejected'; devTarget = st.rejected[i]; reviewDecision = 'rejected'; rejectReason = st.reasons[i]; }
        else if (st.dispatched.has(i)) { status = 'dispatched'; }

        const farmer = plotCfg.farmer;
        const isFilled = ['submitted', 'approved', 'rejected'].includes(status);

        let totalFruits = 0;
        let avgActual = 0;
        let deviation = 0;
        if (isFilled) {
          const tight = Math.abs(devTarget) > 0.15 ? 0.1 : 0.28;
          const targetAvg = benchmark * (1 + devTarget);
          const pointRows = [];
          for (let k = 1; k <= pointCount; k++) {
            const prnd = mulberry32(90000 + seq * 1000 + k * 13);
            const count = Math.max(2, Math.round(targetAvg + (prnd() - 0.5) * targetAvg * tight * 2));
            const treeNo = ((k - 1) % sampleTrees) + 1;
            pointRows.push({ k, treeNo, count });
            totalFruits += count;
          }
          avgActual = +(totalFruits / pointCount).toFixed(2);
          deviation = +(((avgActual - benchmark) / benchmark) * 100).toFixed(1);

          for (const p of pointRows) {
            photoCount += 1;
            const pointId = `pt-${String(seq).padStart(4, '0')}-${String(p.k).padStart(2, '0')}`;
            const svg = seedPhotoSvg({ code: orderCode, index: p.k, fruitCount: p.count, variety, seed: seq * 31 + p.k });
            fs.writeFileSync(path.join(SEED_PHOTO_DIR, `${pointId}.svg`), svg, 'utf8');
            insPoint.run(pointId, orderId, p.k, p.treeNo, p.count,
              `/uploads/photos/seed/${pointId}.svg`, null, farmer[0], farmer[1], tSubmit);
          }
        }

        insOrder.run(
          orderId, orderCode, zoneId, plotCfg.id, status, sampleTrees, pointCount,
          status === 'draft' ? null : farmer[0],
          status === 'draft' ? null : farmer[1],
          totalFruits, avgActual, benchmark, deviation,
          isFilled ? tSubmit : null,
          reviewDecision ? sup[0] : null,
          reviewDecision ? sup[1] : null,
          reviewDecision ? tReview : null,
          reviewDecision, rejectReason,
          tech[0], tech[1], tCreated,
          ['dispatched', 'submitted', 'approved', 'rejected'].includes(status) ? tDispatch : null,
          reviewDecision ? tReview : (isFilled ? tSubmit : tCreated)
        );

        // 状态流水（操作人 + 时间）
        insEvent.run(uid('ev'), orderId, 'create_order', null, 'draft', tech[0], tech[1], 'technician',
          `在分区 ${cell.code} 生成测产单，指定采样 ${sampleTrees} 株、挂果点位 ${pointCount} 个`, tCreated);
        if (status !== 'draft') {
          insEvent.run(uid('ev'), orderId, 'dispatch', 'draft', 'dispatched', tech[0], tech[1], 'technician',
            `测产单下发给农户 ${farmer[1]}（${farmer[3] || ''}）`, tDispatch);
        }
        if (isFilled) {
          insEvent.run(uid('ev'), orderId, 'submit', status === 'rejected' ? 'dispatched' : 'dispatched', 'submitted',
            farmer[0], farmer[1], 'farmer',
            `逐点位填报 ${pointCount} 个挂果点位并上传拍照留证，挂果总数 ${totalFruits} 个，平均 ${avgActual} 个/点位`, tSubmit);
        }
        if (status === 'approved') {
          insEvent.run(uid('ev'), orderId, 'review_approve', 'submitted', 'approved', sup[0], sup[1], 'supervisor',
            '复核通过：分区汇总与点位记录一致，偏差在 ±15% 允许范围内。', tReview);
        }
        if (status === 'rejected') {
          insEvent.run(uid('ev'), orderId, 'review_reject', 'submitted', 'rejected', sup[0], sup[1], 'supervisor',
            `退回原因：${rejectReason}`, tReview);
        }
      }
    }
    tx.exec('COMMIT');
  } catch (e) {
    try { tx.exec('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
  console.log(`[seed] 已写入种子数据：3 个地块 / ${orderSeq} 个分区与测产单 / ${photoCount} 张模拟采样照片`);
  return true;
}

seedDatabase();

export function resetDatabase() {
  db.close();
  for (const f of ['orchard.db', 'orchard.db-wal', 'orchard.db-shm']) {
    try { fs.rmSync(path.join(DATA_DIR, f), { force: true }); } catch { /* ignore */ }
  }
  fs.rmSync(SEED_PHOTO_DIR, { recursive: true, force: true });
}

export { nowIso, uid };
