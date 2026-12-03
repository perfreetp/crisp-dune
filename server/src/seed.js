import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOAD_DIR, DATA_DIR, DB_PATH } from './db.js';
import { now, buildSummary, uid } from './util.js';

const COLORS = ['#2f72c7', '#c75c2f', '#2fa56f', '#8a5cc7', '#c7a62f', '#2fa3a8'];

function svgPhoto(label, color, sub) {
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="${color}"/>
  <rect x="0" y="420" width="800" height="180" fill="rgba(0,0,0,0.25)"/>
  <g fill="rgba(255,255,255,0.85)">
    <rect x="90" y="250" width="120" height="170"/>
    <rect x="250" y="190" width="150" height="230"/>
    <rect x="440" y="300" width="110" height="120"/>
    <rect x="590" y="220" width="130" height="200"/>
  </g>
  <g fill="rgba(0,0,0,0.35)">
    <rect x="110" y="275" width="26" height="26"/><rect x="156" y="275" width="26" height="26"/>
    <rect x="110" y="325" width="26" height="26"/><rect x="156" y="325" width="26" height="26"/>
    <rect x="278" y="220" width="30" height="30"/><rect x="334" y="220" width="30" height="30"/>
    <rect x="278" y="275" width="30" height="30"/><rect x="334" y="275" width="30" height="30"/>
    <rect x="278" y="330" width="30" height="30"/><rect x="334" y="330" width="30" height="30"/>
  </g>
  <text x="400" y="120" font-family="sans-serif" font-size="44" fill="#fff" text-anchor="middle" font-weight="700">${label}</text>
  <text x="400" y="520" font-family="sans-serif" font-size="30" fill="#fff" text-anchor="middle">${sub}</text>
</svg>`;
  const name = `seed-${uid()}.svg`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), svg, 'utf8');
  return `/uploads/${name}`;
}

function isoDaysAgo(days, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, Math.floor(Math.random() * 50), 0, 0);
  return d.toISOString();
}

function reset() {
  db.exec('PRAGMA foreign_keys = OFF;');
  for (const t of [
    'notifications', 'questions', 'likes', 'subscriptions',
    'photos', 'progress', 'upload_sessions', 'sites', 'users',
  ]) {
    db.exec(`DELETE FROM ${t};`);
  }
  const seq = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'").get();
  if (seq) db.exec("DELETE FROM sqlite_sequence WHERE name IN ('notifications','questions','likes','subscriptions','photos','progress','upload_sessions','sites','users');");
  db.exec('PRAGMA foreign_keys = ON;');
  for (const f of fs.readdirSync(UPLOAD_DIR)) {
    if (f !== 'tmp') fs.rmSync(path.join(UPLOAD_DIR, f), { recursive: true, force: true });
  }
}

function run() {
  reset();
  const t = now();
  const insertUser = db.prepare(
    'INSERT INTO users (name, role, phone, created_at) VALUES (?,?,?,?)'
  );
  const users = {
    worker: insertUser.run('王建国（施工员）', 'worker', '13800000001', t).lastInsertRowid,
    worker2: insertUser.run('李大力（施工员）', 'worker', '13800000002', t).lastInsertRowid,
    staff: insertUser.run('陈文静（社区工作人员）', 'staff', '13800000003', t).lastInsertRowid,
    resident: insertUser.run('张阿姨（居民）', 'resident', '13800000004', t).lastInsertRowid,
    resident2: insertUser.run('刘大爷（居民）', 'resident', '13800000005', t).lastInsertRowid,
  };

  const insertSite = db.prepare(
    'INSERT INTO sites (name, address, description, cover, created_at) VALUES (?,?,?,?,?)'
  );
  const sites = [
    ['幸福里小区供水管道改造', '幸福里 1–6 栋', '更换老化供水管网，同步翻新入户阀门与楼栋立管。', '解决高层水压不足与管网漏损问题。'],
    ['和平社区中心广场翻新', '和平路 88 号', '广场铺装、照明、绿化与健身设施整体提升。', '改造期间保留半幅通行通道。'],
    ['永安街雨污分流工程', '永安街南段', '新建雨水、污水两套管网，实现雨污分流。', '缓解汛期积水与河道污染。'],
    ['纺织厂宿舍外墙保温', '纺织厂宿舍 3–5 栋', '外墙保温层、涂料翻新与楼顶防水修缮。', '提升冬季节能与居住舒适度。'],
  ].map((s, i) => {
    const cover = svgPhoto(s[0], COLORS[i], '工地全景（示意图）');
    return Number(insertSite.run(s[0], s[1], s[2], cover, t).lastInsertRowid);
  });

  const insertProgress = db.prepare(
    `INSERT INTO progress (site_id, process_name, percent, expected_finish_date, status,
       change_summary, reject_reason, author_id, verifier_id, created_at, verified_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  );
  const insertPhoto = db.prepare(
    'INSERT INTO photos (progress_id, url, original_name, mime, size, created_at) VALUES (?,?,?,?,?,?)'
  );

  const iso = (offsetDays) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  };

  // 每个工地 2–3 条历史进度（均已通过）+ 部分待核验/驳回单据
  const plans = [
    {
      rows: [
        { days: 18, name: '沟槽开挖与旧管拆除', pct: 60, exp: iso(12), photos: 2 },
        { days: 11, name: '新管铺设与焊接', pct: 75, exp: iso(6), photos: 3 },
        { days: 4, name: '新管铺设与焊接', pct: 90, exp: iso(3), photos: 2 },
      ],
      pending: { days: 1, name: '管网试压与消毒', pct: 40, exp: iso(5), photos: 2 },
    },
    {
      rows: [
        { days: 15, name: '旧铺装破除与基层处理', pct: 80, exp: iso(8), photos: 2 },
        { days: 6, name: '透水砖铺装', pct: 55, exp: iso(10), photos: 3 },
      ],
      pending: { days: 0, name: '透水砖铺装', pct: 70, exp: iso(7), photos: 1 },
    },
    {
      rows: [
        { days: 20, name: '测量放线与围挡', pct: 100, exp: iso(-2), photos: 1 },
        { days: 9, name: '污水管网顶管施工', pct: 65, exp: iso(9), photos: 2 },
      ],
      rejected: { days: 2, name: '雨水检查井砌筑', pct: 30, exp: iso(11), photos: 1, reason: '照片未拍到井壁抹灰细节，且完成百分比与现场不符，请补充照片后重新上报。' },
    },
    {
      rows: [
        { days: 12, name: '脚手架搭设与基层清理', pct: 100, exp: iso(-1), photos: 2 },
        { days: 3, name: '保温板粘贴', pct: 45, exp: iso(14), photos: 2 },
      ],
    },
  ];

  const photoRows = [];
  sites.forEach((siteId, si) => {
    const plan = plans[si];
    let seq = 0;
    for (const r of plan.rows) {
      const createdAt = isoDaysAgo(r.days, 9 + seq);
      const summary = buildSummary(siteId, r.name, r.pct, r.exp, db);
      const pid = Number(
        insertProgress.run(
          siteId, r.name, r.pct, r.exp, 'approved', summary, null,
          users.worker, users.staff, createdAt, createdAt
        ).lastInsertRowid
      );
      for (let k = 0; k < r.photos; k++) {
        photoRows.push([pid, svgPhoto(r.name, COLORS[(si + k + 1) % COLORS.length], `现场照片 ${k + 1}`), `现场照片${k + 1}.svg`, 'image/svg+xml', 18432, createdAt]);
      }
      seq++;
    }
    if (plan.pending) {
      const r = plan.pending;
      const createdAt = isoDaysAgo(r.days, 14);
      insertProgress.run(
        siteId, r.name, r.pct, r.exp, 'pending_verify',
        buildSummary(siteId, r.name, r.pct, r.exp, db), null,
        users.worker, null, createdAt, null
      );
      const pid = Number(db.prepare('SELECT last_insert_rowid() AS id').get().id);
      for (let k = 0; k < r.photos; k++) {
        photoRows.push([pid, svgPhoto(r.name, COLORS[(si + k + 2) % COLORS.length], `待核验照片 ${k + 1}`), `照片${k + 1}.svg`, 'image/svg+xml', 17920, createdAt]);
      }
    }
    if (plan.rejected) {
      const r = plan.rejected;
      const createdAt = isoDaysAgo(r.days, 15);
      insertProgress.run(
        siteId, r.name, r.pct, r.exp, 'rejected',
        buildSummary(siteId, r.name, r.pct, r.exp, db), r.reason,
        users.worker, users.staff, createdAt, createdAt
      );
      const pid = Number(db.prepare('SELECT last_insert_rowid() AS id').get().id);
      photoRows.push([pid, svgPhoto(r.name, COLORS[(si + 3) % COLORS.length], '被驳回单据照片'), '照片.svg', 'image/svg+xml', 17408, createdAt]);
    }
  });
  for (const p of photoRows) insertPhoto.run(...p);

  // 居民订阅（张阿姨订阅全部工地，刘大爷订阅前两个）
  const insertSub = db.prepare(
    'INSERT INTO subscriptions (user_id, site_id, created_at) VALUES (?,?,?)'
  );
  for (const s of sites) insertSub.run(users.resident, s, t);
  for (const s of sites.slice(0, 2)) insertSub.run(users.resident2, s, t);

  // 为最近通过的单据生成订阅通知
  const insertNotif = db.prepare(
    `INSERT INTO notifications (user_id, site_id, progress_id, process_name, change_summary, is_read, created_at)
     VALUES (?,?,?,?,?,?,?)`
  );
  const approved = db.prepare(
    `SELECT p.id, p.site_id, p.process_name, p.change_summary, p.verified_at
     FROM progress p WHERE p.status = 'approved' ORDER BY p.verified_at DESC LIMIT 6`
  ).all();
  const subs = db.prepare('SELECT user_id, site_id FROM subscriptions').all();
  for (const n of approved) {
    for (const sub of subs) {
      if (sub.site_id !== n.site_id) continue;
      insertNotif.run(sub.user_id, n.site_id, n.id, n.process_name, n.change_summary, Math.random() > 0.7 ? 1 : 0, n.verified_at);
    }
  }

  // 点赞 & 问答示例
  const insertLike = db.prepare('INSERT OR IGNORE INTO likes (user_id, progress_id, created_at) VALUES (?,?,?)');
  const insertQ = db.prepare(
    `INSERT INTO questions (progress_id, user_id, content, answer, answer_user_id, answered_at, created_at)
     VALUES (?,?,?,?,?,?,?)`
  );
  const firstProgress = Number(db.prepare('SELECT id FROM progress ORDER BY id LIMIT 1').get().id);
  const secondProgress = Number(db.prepare('SELECT id FROM progress WHERE id > ? ORDER BY id LIMIT 1').get(firstProgress).id);
  insertLike.run(users.resident, firstProgress, t);
  insertLike.run(users.resident2, firstProgress, t);
  insertQ.run(
    firstProgress, users.resident, '施工期间早上几点开始？家里有老人需要休息。',
    '您好，土方作业统一安排在 8:30 之后开始，午休 12:00–14:00 停止噪音作业，给您带来不便敬请谅解。',
    users.staff, t, isoDaysAgo(3, 19)
  );
  insertQ.run(secondProgress, users.resident2, '新铺的管道保修期是多久？', null, null, null, isoDaysAgo(2, 20));

  console.log('种子数据完成:');
  console.log(`  用户 ${db.prepare('SELECT COUNT(*) c FROM users').get().c} 人`);
  console.log(`  工地 ${db.prepare('SELECT COUNT(*) c FROM sites').get().c} 个`);
  console.log(`  进度单据 ${db.prepare('SELECT COUNT(*) c FROM progress').get().c} 条`);
  console.log(`  照片 ${db.prepare('SELECT COUNT(*) c FROM photos').get().c} 张`);
  console.log(`  通知 ${db.prepare('SELECT COUNT(*) c FROM notifications').get().c} 条`);
}

run();
