import crypto from 'node:crypto';

export const now = () => new Date().toISOString();

export const uid = () => crypto.randomUUID();

export function json(res, status, body) {
  if (res.headersSent) {
    try { res.end(); } catch { /* ignore */ }
    return;
  }
  const payload = JSON.stringify(body ?? {});
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

export function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 20 * 1024 * 1024) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

/** 根据上一条同工地单据生成变更摘要 */
export function buildSummary(siteId, processName, percent, expectedDate, db) {
  const prev = db
    .prepare(
      `SELECT process_name, percent, expected_finish_date FROM progress
       WHERE site_id = ? AND status = 'approved'
       ORDER BY created_at DESC, id DESC LIMIT 1`
    )
    .get(siteId);
  const parts = [];
  if (!prev) {
    parts.push(`${processName}首次上报，当前完成 ${percent}%`);
  } else {
    if (prev.process_name !== processName) {
      parts.push(`工序由「${prev.process_name}」转入「${processName}」`);
    }
    if (prev.percent !== percent) {
      parts.push(`完成度 ${prev.percent}% → ${percent}%`);
    } else {
      parts.push(`完成度维持 ${percent}%`);
    }
    if (prev.expected_finish_date !== expectedDate) {
      parts.push(`预计完成日 ${prev.expected_finish_date} → ${expectedDate}`);
    }
  }
  parts.push(`预计 ${expectedDate} 完成`);
  return parts.join('，');
}

export function readCookies(req) {
  const out = {};
  const header = req.headers.cookie;
  if (!header) return out;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx < 0) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}
