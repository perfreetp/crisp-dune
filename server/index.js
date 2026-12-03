// 果园测产协作台 —— Node 内置 HTTP + node:sqlite 本地模拟接口服务
// 生产模式同时托管 web/dist 构建产物，单端口（默认 8787）提供完整应用。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { db, UPLOAD_DIR } from './db.js';
import { nowIso, uid } from './util.js';
import { plotThumbnailSvg } from './svg.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'web', 'dist');
const PORT = Number(process.env.PORT || 8787);
const MAX_BODY = 40 * 1024 * 1024; // 照片 base64 上限 40MB

const STATUS_LABEL = {
  draft: '待下发',
  dispatched: '已下发',
  submitted: '待复核',
  approved: '复核通过',
  rejected: '已退回',
};

// ---------------- 基础工具 ----------------
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function sendError(res, status, error, extra = {}) {
  sendJson(res, status, { error, ...extra });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      const raw = Buffer.concat(chunks).toString('utf8');
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('JSON 解析失败'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function currentOperator(req) {
  const id = req.headers['x-operator-id'] || 'u-tech-01';
  const row = db.prepare('SELECT * FROM operators WHERE id=?').get(id);
  return row || { id: 'unknown', name: '未知操作人', role: 'unknown', title: '' };
}

function parsePoly(s) {
  try { return JSON.parse(s); } catch { return []; }
}

function orderDTO(r) {
  return {
    id: r.id, code: r.code, zoneId: r.zone_id, plotId: r.plot_id,
    status: r.status, statusLabel: STATUS_LABEL[r.status] || r.status,
    sampleTreeCount: r.sample_tree_count, fruitPointsCount: r.fruit_points_count,
    farmerId: r.farmer_id, farmerName: r.farmer_name,
    totalFruits: r.total_fruits, avgPointFruits: r.avg_point_fruits,
    benchmark: r.benchmark, deviationPct: r.deviation_pct,
    submittedAt: r.submitted_at,
    reviewedBy: r.reviewed_by, reviewedByName: r.reviewed_by_name, reviewedAt: r.reviewed_at,
    reviewDecision: r.review_decision, rejectReason: r.reject_reason,
    idempotencyKey: r.idempotency_key,
    createdBy: r.created_by, createdByName: r.created_by_name, createdAt: r.created_at,
    dispatchedAt: r.dispatched_at, updatedAt: r.updated_at,
    zoneCode: r.zone_code || null, zoneName: r.zone_name || null,
    zoneVariety: r.zone_variety || null, zoneTreeAge: r.zone_tree_age ?? null,
    zoneAreaMu: r.zone_area_mu ?? null, zonePolygon: r.zone_polygon ? parsePoly(r.zone_polygon) : null,
    plotName: r.plot_name || null, plotCode: r.plot_code || null,
  };
}

const ORDER_LIST_SQL = `
  SELECT o.*, z.code AS zone_code, z.name AS zone_name, z.variety AS zone_variety,
         z.tree_age AS zone_tree_age, z.area_mu AS zone_area_mu, z.polygon AS zone_polygon,
         p.name AS plot_name, p.code AS plot_code
  FROM orders o
  LEFT JOIN zones z ON z.id = o.zone_id
  LEFT JOIN plots p ON p.id = o.plot_id`;

function getOrderOr404(res, id) {
  const row = db.prepare(`${ORDER_LIST_SQL} WHERE o.id=?`).get(id);
  if (!row) { sendError(res, 404, '测产单不存在'); return null; }
  return row;
}

function writePhotoFromDataUrl(orderId, pointId, dataUrl) {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/s.exec(dataUrl || '');
  if (!m) return null;
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const dir = path.join(UPLOAD_DIR, 'photos', orderId);
  fs.mkdirSync(dir, { recursive: true });
  const file = `${pointId}.${ext}`;
  fs.writeFileSync(path.join(dir, file), Buffer.from(m[2], 'base64'));
  return `/uploads/photos/${orderId}/${file}`;
}

// ---------------- API 路由 ----------------
async function handleApi(req, res, url) {
  const p = url.pathname;
  const method = req.method;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key, X-Operator-Id',
    });
    return res.end();
  }

  // 健康检查
  if (p === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, service: 'orchard-yield-api', time: nowIso(), sqlite: 'node:sqlite' });
  }

  // 操作人
  if (p === '/api/operators' && method === 'GET') {
    return sendJson(res, 200, db.prepare('SELECT id,name,role,title,phone FROM operators ORDER BY role,id').all());
  }

  // 总览统计
  if (p === '/api/stats/overview' && method === 'GET') {
    const plots = db.prepare('SELECT COUNT(*) c, COALESCE(SUM(area_mu),0) area FROM plots').get();
    const zones = db.prepare('SELECT COUNT(*) c FROM zones').get().c;
    const orders = db.prepare('SELECT status, COUNT(*) c FROM orders GROUP BY status').all();
    const byStatus = { draft: 0, dispatched: 0, submitted: 0, approved: 0, rejected: 0 };
    for (const r of orders) byStatus[r.status] = r.c;
    const over = db.prepare("SELECT COUNT(*) c FROM orders WHERE status='submitted' AND ABS(deviation_pct) > 15").get().c;
    return sendJson(res, 200, {
      plotCount: plots.c, totalAreaMu: +plots.area.toFixed(1), zoneCount: zones, orderCount: byStatus.draft + byStatus.dispatched + byStatus.submitted + byStatus.approved + byStatus.rejected,
      byStatus, pendingReview: byStatus.submitted, overThresholdPending: over,
    });
  }

  // 地块列表
  if (p === '/api/plots' && method === 'GET') {
    const plots = db.prepare('SELECT * FROM plots ORDER BY created_at DESC').all();
    const result = plots.map((pl) => {
      const zc = db.prepare('SELECT COUNT(*) c FROM zones WHERE plot_id=?').get(pl.id).c;
      const oc = db.prepare('SELECT status, COUNT(*) c FROM orders WHERE plot_id=? GROUP BY status').all(pl.id);
      const byStatus = { draft: 0, dispatched: 0, submitted: 0, approved: 0, rejected: 0 };
      for (const r of oc) byStatus[r.status] = r.c;
      const over = db.prepare("SELECT COUNT(*) c FROM orders WHERE plot_id=? AND status='submitted' AND ABS(deviation_pct) > 15").get(pl.id).c;
      return {
        id: pl.id, code: pl.code, name: pl.name, address: pl.address, variety: pl.variety,
        treeAge: pl.tree_age, areaMu: pl.area_mu, polygon: parsePoly(pl.polygon),
        createdByName: pl.created_by_name, createdAt: pl.created_at, updatedAt: pl.updated_at,
        zoneCount: zc, orderByStatus: byStatus, overThresholdPending: over,
        thumbnailUrl: `/api/plots/${pl.id}/thumbnail.svg`,
      };
    });
    return sendJson(res, 200, result);
  }

  // 新建地块
  if (p === '/api/plots' && method === 'POST') {
    const body = await readBody(req);
    const op = currentOperator(req);
    if (!body.name || !String(body.name).trim()) return sendError(res, 400, '地块名称必填');
    const id = uid('plot');
    const polygon = Array.isArray(body.polygon) && body.polygon.length >= 3
      ? body.polygon
      : [[160, 130], [840, 110], [880, 500], [180, 530]];
    const code = body.code || `DK-${String(Date.now()).slice(-4)}`;
    const ts = nowIso();
    db.prepare(`INSERT INTO plots (id,code,name,address,variety,tree_age,area_mu,polygon,created_by,created_by_name,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id, code, String(body.name).trim(), body.address || '', body.variety || '未指定',
      Number(body.treeAge) || 0, Number(body.areaMu) || 0, JSON.stringify(polygon),
      op.id, op.name, ts, ts);
    return sendJson(res, 201, { id, code, name: body.name });
  }

  // 地块缩略图 SVG
  let m = /^\/api\/plots\/([^/]+)\/thumbnail\.svg$/.exec(p);
  if (m && method === 'GET') {
    const pl = db.prepare('SELECT * FROM plots WHERE id=?').get(m[1]);
    if (!pl) return sendError(res, 404, '地块不存在');
    const zones = db.prepare('SELECT code,name,polygon FROM zones WHERE plot_id=? ORDER BY sort_no').all(pl.id)
      .map((z) => ({ code: z.code, name: z.name, polygon: parsePoly(z.polygon) }));
    const svg = plotThumbnailSvg({ plot: { ...pl, polygon: parsePoly(pl.polygon) }, zones });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(svg);
  }

  // 地块地图数据（全部分区几何，供地图编辑器）
  m = /^\/api\/plots\/([^/]+)\/map$/.exec(p);
  if (m && method === 'GET') {
    const pl = db.prepare('SELECT * FROM plots WHERE id=?').get(m[1]);
    if (!pl) return sendError(res, 404, '地块不存在');
    const zones = db.prepare(`SELECT z.*, o.id AS o_id, o.status AS o_status, o.code AS o_code
      FROM zones z LEFT JOIN orders o ON o.zone_id=z.id WHERE z.plot_id=? ORDER BY z.sort_no, z.id`).all(pl.id);
    return sendJson(res, 200, {
      plot: {
        id: pl.id, code: pl.code, name: pl.name, address: pl.address, variety: pl.variety,
        treeAge: pl.tree_age, areaMu: pl.area_mu, polygon: parsePoly(pl.polygon),
      },
      zones: zones.map((z) => ({
        id: z.id, code: z.code, name: z.name, polygon: parsePoly(z.polygon),
        variety: z.variety, treeAge: z.tree_age, areaMu: z.area_mu,
        benchmark: z.benchmark_point_fruits, sortNo: z.sort_no,
        orderId: z.o_id, orderCode: z.o_code, orderStatus: z.o_status || null,
      })),
    });
  }

  // 地块详情
  m = /^\/api\/plots\/([^/]+)$/.exec(p);
  if (m && method === 'GET') {
    const pl = db.prepare('SELECT * FROM plots WHERE id=?').get(m[1]);
    if (!pl) return sendError(res, 404, '地块不存在');
    return sendJson(res, 200, {
      id: pl.id, code: pl.code, name: pl.name, address: pl.address, variety: pl.variety,
      treeAge: pl.tree_age, areaMu: pl.area_mu, polygon: parsePoly(pl.polygon),
      createdByName: pl.created_by_name, createdAt: pl.created_at, updatedAt: pl.updated_at,
      thumbnailUrl: `/api/plots/${pl.id}/thumbnail.svg`,
    });
  }

  // 更新地块（重新圈定边界 / 修改建档信息）
  if (m && method === 'PATCH') {
    const pl = db.prepare('SELECT * FROM plots WHERE id=?').get(m[1]);
    if (!pl) return sendError(res, 404, '地块不存在');
    const body = await readBody(req);
    const op = currentOperator(req);
    const ts = nowIso();
    const sets = [];
    const args = [];
    const colMap = { name: 'name', address: 'address', variety: 'variety', treeAge: 'tree_age', areaMu: 'area_mu' };
    for (const [k, col] of Object.entries(colMap)) {
      if (body[k] !== undefined) { sets.push(`${col}=?`); args.push(body[k]); }
    }
    if (Array.isArray(body.polygon) && body.polygon.length >= 3) {
      sets.push('polygon=?'); args.push(JSON.stringify(body.polygon));
    }
    sets.push('updated_at=?'); args.push(ts);
    args.push(pl.id);
    db.prepare(`UPDATE plots SET ${sets.join(', ')} WHERE id=?`).run(...args);
    console.log(`[audit] 地块 ${pl.code} 被 ${op.name}(${op.role}) 更新：${sets.filter((s) => !s.startsWith('updated')).join(', ')} @ ${ts}`);
    return sendJson(res, 200, { ok: true, updatedAt: ts });
  }

  // 分区分页列表（每页 20 条，供虚拟滚动）
  m = /^\/api\/plots\/([^/]+)\/zones$/.exec(p);
  if (m && method === 'GET') {
    const plotId = m[1];
    const pl = db.prepare('SELECT id FROM plots WHERE id=?').get(plotId);
    if (!pl) return sendError(res, 404, '地块不存在');
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const pageSize = Math.min(200, Math.max(1, Number(url.searchParams.get('pageSize') || 20)));
    const q = (url.searchParams.get('q') || '').trim();
    const where = q ? 'AND (z.name LIKE ? OR z.code LIKE ? OR z.variety LIKE ?)' : '';
    const args = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
    const total = db.prepare(`SELECT COUNT(*) c FROM zones z WHERE z.plot_id=? ${where}`).get(plotId, ...args).c;
    const rows = db.prepare(`
      SELECT z.*, o.id AS o_id, o.code AS o_code, o.status AS o_status, o.sample_tree_count,
             o.fruit_points_count, o.farmer_name, o.total_fruits, o.avg_point_fruits, o.deviation_pct
      FROM zones z LEFT JOIN orders o ON o.zone_id=z.id
      WHERE z.plot_id=? ${where}
      ORDER BY z.sort_no, z.id LIMIT ? OFFSET ?`).all(plotId, ...args, pageSize, (page - 1) * pageSize);
    const items = rows.map((z) => ({
      id: z.id, plotId: z.plot_id, code: z.code, name: z.name, polygon: parsePoly(z.polygon),
      variety: z.variety, treeAge: z.tree_age, areaMu: z.area_mu, benchmark: z.benchmark_point_fruits,
      sortNo: z.sort_no, createdAt: z.created_at, updatedAt: z.updated_at,
      order: z.o_id ? {
        id: z.o_id, code: z.o_code, status: z.o_status, statusLabel: STATUS_LABEL[z.o_status] || z.o_status,
        sampleTreeCount: z.sample_tree_count, fruitPointsCount: z.fruit_points_count,
        farmerName: z.farmer_name, totalFruits: z.total_fruits, avgPointFruits: z.avg_point_fruits,
        deviationPct: z.deviation_pct,
      } : null,
    }));
    return sendJson(res, 200, { items, total, page, pageSize, hasMore: page * pageSize < total });
  }

  // 新建分区 + 自动生成测产单
  if (m && method === 'POST') {
    const plotId = m[1];
    const pl = db.prepare('SELECT * FROM plots WHERE id=?').get(plotId);
    if (!pl) return sendError(res, 404, '地块不存在');
    const body = await readBody(req);
    const op = currentOperator(req);
    if (!Array.isArray(body.polygon) || body.polygon.length < 3) return sendError(res, 400, '分区多边形至少需要 3 个顶点');

    const existing = db.prepare('SELECT COUNT(*) c FROM zones WHERE plot_id=?').get(plotId).c;
    const zoneId = uid('z');
    const zoneCode = String(body.code || `N${existing + 1}`);
    const zoneName = String(body.name || `${pl.name}·${zoneCode}`);
    const ts = nowIso();
    const sampleTrees = Number(body.sampleTreeCount) || 6;
    const pointCount = Number(body.fruitPointsCount) || 16;
    const benchmark = Number(body.benchmark) || 14;
    const orderId = uid('ord');
    const orderCode = `CY${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(existing + 1).padStart(3, '0')}`;

    db.exec('BEGIN');
    try {
      db.prepare(`INSERT INTO zones (id,plot_id,code,name,polygon,variety,tree_age,area_mu,benchmark_point_fruits,sort_no,created_by,created_by_name,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        zoneId, plotId, zoneCode, zoneName, JSON.stringify(body.polygon),
        body.variety || pl.variety || '未指定', Number(body.treeAge) ?? pl.tree_age ?? 0,
        Number(body.areaMu) || 0, benchmark, existing + 1, op.id, op.name, ts, ts);
      db.prepare(`INSERT INTO orders (id,code,zone_id,plot_id,status,sample_tree_count,fruit_points_count,benchmark,created_by,created_by_name,created_at,updated_at)
        VALUES (?,?,?,?, 'draft', ?,?,?, ?,?,?,?)`).run(
        orderId, orderCode, zoneId, plotId, sampleTrees, pointCount, benchmark, op.id, op.name, ts, ts);
      db.prepare(`INSERT INTO status_events (id,order_id,action,from_status,to_status,operator_id,operator_name,operator_role,note,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
        uid('ev'), orderId, 'create_order', null, 'draft', op.id, op.name, op.role,
        `圈定分区 ${zoneCode}（${body.variety || pl.variety}），生成测产单，指定采样 ${sampleTrees} 株、挂果点位 ${pointCount} 个`, ts);
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    }
    return sendJson(res, 201, { zoneId, orderId, orderCode });
  }

  // 自动切分（网格批量生成分区 + 测产单）
  m = /^\/api\/plots\/([^/]+)\/auto-split$/.exec(p);
  if (m && method === 'POST') {
    const plotId = m[1];
    const pl = db.prepare('SELECT * FROM plots WHERE id=?').get(plotId);
    if (!pl) return sendError(res, 404, '地块不存在');
    const body = await readBody(req);
    const op = currentOperator(req);
    const cols = Math.min(12, Math.max(1, Number(body.cols) || 4));
    const rows = Math.min(12, Math.max(1, Number(body.rows) || 3));
    const poly = parsePoly(pl.polygon);
    const xs = poly.map((q) => q[0]);
    const ys = poly.map((q) => q[1]);
    const x0 = Math.min(...xs) + 12, x1 = Math.max(...xs) - 12;
    const y0 = Math.min(...ys) + 12, y1 = Math.max(...ys) - 12;
    const cw = (x1 - x0) / cols, ch = (y1 - y0) / rows;
    const ts = nowIso();
    const created = [];
    const baseCount = db.prepare('SELECT COUNT(*) c FROM zones WHERE plot_id=?').get(plotId).c;
    db.exec('BEGIN');
    try {
      let idx = baseCount;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          idx += 1;
          const ax = x0 + c * cw + 4, ay = y0 + r * ch + 4;
          const bx = x0 + (c + 1) * cw - 4, by = y0 + (r + 1) * ch - 4;
          const code = String(body.codePrefix || 'G') + String(idx).padStart(2, '0');
          const zoneId = uid('z');
          const orderId = uid('ord');
          const orderCode = `CY${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(idx).padStart(3, '0')}`;
          const area = +((Number(body.areaMu) || pl.area_mu || 10) / (cols * rows)).toFixed(2);
          db.prepare(`INSERT INTO zones (id,plot_id,code,name,polygon,variety,tree_age,area_mu,benchmark_point_fruits,sort_no,created_by,created_by_name,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
            zoneId, plotId, code, `${pl.name}·${code}`,
            JSON.stringify([[ax, ay], [bx, ay], [bx, by], [ax, by]]),
            body.variety || pl.variety || '未指定', Number(body.treeAge) ?? pl.tree_age ?? 0, area,
            Number(body.benchmark) || 14, idx, op.id, op.name, ts, ts);
          db.prepare(`INSERT INTO orders (id,code,zone_id,plot_id,status,sample_tree_count,fruit_points_count,benchmark,created_by,created_by_name,created_at,updated_at)
            VALUES (?,?,?,?, 'draft', 6, 16, 14, ?,?,?,?)`).run(
            orderId, orderCode, zoneId, plotId, op.id, op.name, ts, ts);
          db.prepare(`INSERT INTO status_events (id,order_id,action,from_status,to_status,operator_id,operator_name,operator_role,note,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
            uid('ev'), orderId, 'create_order', null, 'draft', op.id, op.name, op.role,
            `自动切分生成 ${code} 分区与测产单（6 株 / 16 点位）`, ts);
          created.push({ zoneId, orderId, code });
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    }
    return sendJson(res, 201, { created: created.length, items: created });
  }

  // 分区属性更新（若关联测产单仍为草稿，同步规格）
  m = /^\/api\/zones\/([^/]+)$/.exec(p);
  if (m && method === 'PATCH') {
    const zoneId = m[1];
    const z = db.prepare('SELECT * FROM zones WHERE id=?').get(zoneId);
    if (!z) return sendError(res, 404, '分区不存在');
    const body = await readBody(req);
    const op = currentOperator(req);
    const ts = nowIso();
    const fields = [];
    const args = [];
    const map = {
      name: 'name', code: 'code', variety: 'variety', treeAge: 'tree_age',
      areaMu: 'area_mu', benchmark: 'benchmark_point_fruits', polygon: 'polygon',
    };
    for (const [k, col] of Object.entries(map)) {
      if (body[k] !== undefined) {
        fields.push(`${col}=?`);
        args.push(k === 'polygon' ? JSON.stringify(body[k]) : body[k]);
      }
    }
    fields.push('updated_at=?', 'updated_by=?');
    args.push(ts, op.name);
    args.push(zoneId);
    db.prepare(`UPDATE zones SET ${fields.join(', ')} WHERE id=?`).run(...args);

    if (body.sampleTreeCount !== undefined || body.fruitPointsCount !== undefined) {
      const o = db.prepare("SELECT id,status FROM orders WHERE zone_id=? ORDER BY created_at DESC LIMIT 1").get(zoneId);
      if (o && o.status === 'draft') {
        const of = [];
        const oa = [];
        if (body.sampleTreeCount !== undefined) { of.push('sample_tree_count=?'); oa.push(Number(body.sampleTreeCount)); }
        if (body.fruitPointsCount !== undefined) { of.push('fruit_points_count=?'); oa.push(Number(body.fruitPointsCount)); }
        of.push('updated_at=?'); oa.push(ts); oa.push(o.id);
        db.prepare(`UPDATE orders SET ${of.join(', ')} WHERE id=?`).run(...oa);
      }
    }
    return sendJson(res, 200, { ok: true });
  }

  // 测产单列表
  if (p === '/api/orders' && method === 'GET') {
    const status = url.searchParams.get('status');
    const plotId = url.searchParams.get('plotId');
    const q = (url.searchParams.get('q') || '').trim();
    const where = [];
    const args = [];
    if (status) { where.push('o.status=?'); args.push(status); }
    if (plotId) { where.push('o.plot_id=?'); args.push(plotId); }
    if (q) { where.push('(o.code LIKE ? OR z.name LIKE ? OR z.code LIKE ? OR p.name LIKE ? OR o.farmer_name LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
    const sql = `${ORDER_LIST_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.updated_at DESC, o.created_at DESC`;
    return sendJson(res, 200, db.prepare(sql).all(...args).map(orderDTO));
  }

  // 测产单详情
  m = /^\/api\/orders\/([^/]+)$/.exec(p);
  if (m && method === 'GET') {
    const row = getOrderOr404(res, m[1]);
    if (!row) return;
    const points = db.prepare('SELECT * FROM points WHERE order_id=? ORDER BY point_index').all(m[1]);
    const events = db.prepare('SELECT * FROM status_events WHERE order_id=? ORDER BY created_at, rowid').all(m[1]);
    const zone = db.prepare('SELECT * FROM zones WHERE id=?').get(row.zone_id);
    const plot = db.prepare('SELECT * FROM plots WHERE id=?').get(row.plot_id);
    return sendJson(res, 200, {
      order: orderDTO(row),
      zone: zone ? { ...zone, polygon: parsePoly(zone.polygon), benchmark: zone.benchmark_point_fruits } : null,
      plot: plot ? { ...plot, polygon: parsePoly(plot.polygon) } : null,
      points: points.map((pt) => ({
        id: pt.id, pointIndex: pt.point_index, treeNo: pt.tree_no, fruitCount: pt.fruit_count,
        photoUrl: pt.photo_url, note: pt.note, recordedByName: pt.recorded_by_name, createdAt: pt.created_at,
      })),
      events: events.map((e) => ({
        id: e.id, action: e.action, fromStatus: e.from_status, toStatus: e.to_status,
        operatorId: e.operator_id, operatorName: e.operator_name, operatorRole: e.operator_role,
        note: e.note, createdAt: e.created_at,
      })),
    });
  }

  // 下发
  m = /^\/api\/orders\/([^/]+)\/dispatch$/.exec(p);
  if (m && method === 'POST') {
    const row = getOrderOr404(res, m[1]);
    if (!row) return;
    if (row.status !== 'draft') return sendError(res, 409, `当前状态为「${STATUS_LABEL[row.status]}」，不能下发`);
    const body = await readBody(req);
    const op = currentOperator(req);
    const farmer = db.prepare("SELECT * FROM operators WHERE id=? AND role='farmer'").get(body.farmerId);
    if (!farmer) return sendError(res, 400, '请选择负责农户');
    const ts = nowIso();
    db.prepare(`UPDATE orders SET status='dispatched', farmer_id=?, farmer_name=?, dispatched_at=?, updated_at=? WHERE id=?`)
      .run(farmer.id, farmer.name, ts, ts, row.id);
    db.prepare(`INSERT INTO status_events (id,order_id,action,from_status,to_status,operator_id,operator_name,operator_role,note,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
      uid('ev'), row.id, 'dispatch', 'draft', 'dispatched', op.id, op.name, op.role,
      `测产单下发给农户 ${farmer.name}（${farmer.title || ''}），等待逐点位填报`, ts);
    return sendJson(res, 200, { ok: true, status: 'dispatched' });
  }

  // 农户提交（幂等：相同 Idempotency-Key 只落一条记录）
  m = /^\/api\/orders\/([^/]+)\/submit$/.exec(p);
  if (m && method === 'POST') {
    const orderId = m[1];
    const row = getOrderOr404(res, orderId);
    if (!row) return;
    return handleSubmit(req, res, orderId, row, req.headers['idempotency-key'] || null);
  }

  // 主管复核
  m = /^\/api\/orders\/([^/]+)\/review$/.exec(p);
  if (m && method === 'POST') {
    const row = getOrderOr404(res, m[1]);
    if (!row) return;
    if (row.status !== 'submitted') return sendError(res, 409, `单据当前为「${STATUS_LABEL[row.status]}」，仅待复核单据可复核`);
    const body = await readBody(req);
    const op = currentOperator(req);
    if (op.role !== 'supervisor') {
      // 演示环境允许切换身份；仍记录实际操作人
    }
    const decision = body.decision === 'approved' ? 'approved' : body.decision === 'rejected' ? 'rejected' : null;
    if (!decision) return sendError(res, 400, '复核决定必须为 approved 或 rejected');
    const reason = String(body.reason || body.note || '').trim();
    if (decision === 'rejected' && reason.length < 2) return sendError(res, 400, '退回必须填写退回原因');
    const ts = nowIso();
    if (decision === 'approved') {
      db.prepare(`UPDATE orders SET status='approved', reviewed_by=?, reviewed_by_name=?, reviewed_at=?, review_decision='approved', reject_reason=NULL, updated_at=? WHERE id=?`)
        .run(op.id, op.name, ts, ts, row.id);
      db.prepare(`INSERT INTO status_events (id,order_id,action,from_status,to_status,operator_id,operator_name,operator_role,note,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
        uid('ev'), row.id, 'review_approve', 'submitted', 'approved', op.id, op.name, op.role,
        reason || '复核通过：分区汇总与点位记录一致。', ts);
    } else {
      db.prepare(`UPDATE orders SET status='rejected', reviewed_by=?, reviewed_by_name=?, reviewed_at=?, review_decision='rejected', reject_reason=?, updated_at=? WHERE id=?`)
        .run(op.id, op.name, ts, reason, ts, row.id);
      db.prepare(`INSERT INTO status_events (id,order_id,action,from_status,to_status,operator_id,operator_name,operator_role,note,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
        uid('ev'), row.id, 'review_reject', 'submitted', 'rejected', op.id, op.name, op.role,
        `退回原因：${reason}`, ts);
    }
    return sendJson(res, 200, { ok: true, status: decision });
  }

  return sendError(res, 404, `接口不存在: ${method} ${p}`);
}

// 提交处理单独函数（保证 body 只读一次）
async function handleSubmit(req, res, orderId, row, keyFromHeader) {
  const body = await readBody(req);
  const key = keyFromHeader || body.idempotencyKey;
  if (!key || typeof key !== 'string') return sendError(res, 400, '缺少幂等键 Idempotency-Key');

  // 幂等命中：直接返回首次结果，不重复落库
  const existed = db.prepare('SELECT response_json FROM submissions WHERE idempotency_key=?').get(key);
  if (existed) {
    return sendJson(res, 200, { ...JSON.parse(existed.response_json), duplicate: true });
  }

  if (!['dispatched', 'rejected'].includes(row.status)) {
    return sendError(res, 409, `单据当前为「${STATUS_LABEL[row.status]}」，不能提交填报`);
  }

  const op = currentOperator(req);
  const points = Array.isArray(body.points) ? body.points : [];
  const expected = row.fruit_points_count;
  if (points.length !== expected) return sendError(res, 400, `点位数量应为 ${expected} 个，实际 ${points.length} 个`);

  const byIndex = new Map();
  for (const pt of points) {
    const idx = Number(pt.pointIndex);
    const count = Number(pt.fruitCount);
    if (!Number.isInteger(idx) || idx < 1 || idx > expected) return sendError(res, 400, `点位序号非法: ${pt.pointIndex}`);
    if (!Number.isFinite(count) || count < 0 || !Number.isInteger(count)) return sendError(res, 400, `点位 ${idx} 挂果数必须为非负整数`);
    byIndex.set(idx, pt);
  }
  for (let i = 1; i <= expected; i++) {
    if (!byIndex.has(i)) return sendError(res, 400, `缺少点位 ${i} 的填报数据`);
  }
  for (let i = 1; i <= expected; i++) {
    const pt = byIndex.get(i);
    const hasPhoto = !!pt.photoDataUrl || (typeof pt.photoUrl === 'string' && pt.photoUrl.startsWith('/uploads/'));
    if (!hasPhoto) return sendError(res, 400, `点位 ${i} 必须拍照留证`);
  }

  const zone = db.prepare('SELECT benchmark_point_fruits FROM zones WHERE id=?').get(row.zone_id);
  const benchmark = zone?.benchmark_point_fruits ?? row.benchmark ?? 14;
  const ts = nowIso();

  // 照片落盘 + 点位重写（退回后重新提交）
  db.prepare('DELETE FROM points WHERE order_id=?').run(orderId);
  let total = 0;
  for (let i = 1; i <= expected; i++) {
    const pt = byIndex.get(i);
    const pointId = `pt-${orderId.replace(/^ord-/, '')}-${String(i).padStart(2, '0')}`.replace(/[^a-zA-Z0-9-]/g, '');
    let photoUrl = pt.photoUrl;
    if (pt.photoDataUrl) {
      photoUrl = writePhotoFromDataUrl(orderId, pointId, pt.photoDataUrl) || photoUrl;
    }
    const count = Number(pt.fruitCount);
    total += count;
    db.prepare(`INSERT INTO points (id,order_id,point_index,tree_no,fruit_count,photo_url,note,recorded_by,recorded_by_name,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
      uid('pt'), orderId, i, Number(pt.treeNo) || ((i - 1) % row.sample_tree_count + 1),
      count, photoUrl || null, pt.note || null, op.id, op.name, ts);
  }

  const avg = +(total / expected).toFixed(2);
  const deviation = +(((avg - benchmark) / benchmark) * 100).toFixed(1);
  const fromStatus = row.status;

  db.prepare(`UPDATE orders SET status='submitted', total_fruits=?, avg_point_fruits=?, benchmark=?, deviation_pct=?,
    submitted_at=?, idempotency_key=?, review_decision=NULL, reject_reason=NULL, reviewed_by=NULL, reviewed_by_name=NULL, reviewed_at=NULL, updated_at=?
    WHERE id=?`).run(total, avg, benchmark, deviation, ts, key, ts, orderId);

  db.prepare(`INSERT INTO status_events (id,order_id,action,from_status,to_status,operator_id,operator_name,operator_role,note,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
    uid('ev'), orderId, 'submit', fromStatus, 'submitted', op.id, op.name, op.role,
    `${fromStatus === 'rejected' ? '退回后重新填报：' : ''}逐点位提交 ${expected} 个挂果点位与拍照留证，挂果总数 ${total} 个，平均 ${avg} 个/点位，偏差 ${deviation > 0 ? '+' : ''}${deviation}%`, ts);

  const response = {
    orderId, code: row.code, status: 'submitted', totalFruits: total,
    avgPointFruits: avg, benchmark, deviationPct: deviation, pointCount: expected, submittedAt: ts,
  };
  db.prepare('INSERT INTO submissions (idempotency_key,order_id,response_json,created_at) VALUES (?,?,?,?)')
    .run(key, orderId, JSON.stringify(response), ts);
  return sendJson(res, 200, response);
}

// ---------------- 静态资源 / SPA ----------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json; charset=utf-8',
};

function serveFile(res, filePath, status = 200) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(status, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

function serveStatic(req, res, url) {
  const p = decodeURIComponent(url.pathname);
  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }

  if (p.startsWith('/uploads/')) {
    const rel = p.slice('/uploads/'.length);
    const filePath = path.join(UPLOAD_DIR, rel);
    if (!filePath.startsWith(UPLOAD_DIR)) { res.writeHead(403); return res.end(); }
    return serveFile(res, filePath);
  }

  if (fs.existsSync(DIST_DIR)) {
    const filePath = path.join(DIST_DIR, p);
    if (filePath.startsWith(DIST_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return serveFile(res, filePath);
    }
    return serveFile(res, path.join(DIST_DIR, 'index.html')); // SPA 回退
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><title>果园测产协作台 · 接口服务</title>
<body style="font-family:system-ui;padding:40px;line-height:1.8">
<h1>果园地块测产协作台 · API 服务已启动</h1>
<p>前端构建产物尚未生成。请在项目根目录执行：</p>
<pre style="background:#f4f4f5;padding:16px;border-radius:8px">npm install
npm run build
npm start</pre>
<p>或开发模式运行 <code>npm run dev</code>（Vite 5173 端口，自动代理 /api 到本服务 ${PORT}）。</p>
<p>接口健康检查：<a href="/api/health">/api/health</a></p>
</body>`);
}

// ---------------- 服务器 ----------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const started = Date.now();
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (e) {
    console.error(`[error] ${req.method} ${url.pathname}`, e);
    if (!res.headersSent) sendError(res, e.status || 500, e.message || '服务器内部错误');
  }
  const ms = Date.now() - started;
  if (url.pathname.startsWith('/api/')) {
    console.log(`${req.method} ${url.pathname} -> ${res.statusCode} ${ms}ms`);
  }
});

function printBanner(port) {
  const nets = os.networkInterfaces();
  const lan = Object.values(nets).flat().find((n) => n && n.family === 'IPv4' && !n.internal);
  console.log('');
  console.log('  🌳 果园地块测产协作台 · 本地模拟接口服务');
  console.log(`  API 地址:   http://127.0.0.1:${port}/api/health`);
  console.log(`  应用地址:   http://127.0.0.1:${port}/`);
  if (lan) console.log(`  手机访问:   http://${lan.address}:${port}/m/ord-0001 （同一局域网）`);
  console.log(`  前端产物:   ${fs.existsSync(DIST_DIR) ? 'web/dist 已就绪（生产模式）' : '未构建（开发模式请用 npm run dev）'}`);
  console.log('');
}

function listenWithFallback(port, left = 12) {
  server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && left > 0) {
      console.warn(`⚠️  端口 ${port} 已被占用，自动尝试 ${port + 1} …`);
      listenWithFallback(port + 1, left - 1);
    } else {
      console.error('服务启动失败:', e);
      process.exit(1);
    }
  });
  server.listen(port, '0.0.0.0', () => printBanner(port));
}

listenWithFallback(PORT);
