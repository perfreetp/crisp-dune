// 生成离线可用的 SVG 模拟图片（种子采样照片 / 地块缩略图）
// 真实使用时农户拍照经 Canvas 压缩后以 dataURL 上传，服务端落盘为 jpg。
import { mulberry32 } from './util.js';

const PHOTO_W = 640;
const PHOTO_H = 480;

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/**
 * 采样点位“照片”占位图：模拟果园树冠 + 挂果 + 底部取证条
 */
export function seedPhotoSvg({ code = 'CY', index = 1, fruitCount = 12, variety = '脐橙', seed = 1 }) {
  const rnd = mulberry32(seed * 7919 + index * 131 + 17);
  const fruits = [];
  const shown = Math.min(fruitCount, 26);
  for (let i = 0; i < shown; i++) {
    const cx = 90 + rnd() * 460;
    const cy = 90 + rnd() * 250;
    const r = 10 + rnd() * 9;
    const hue = variety.includes('橘') || variety.includes('橙') ? 28 + rnd() * 14 : variety.includes('苹果') ? 355 + rnd() * 12 : 95 + rnd() * 30;
    fruits.push(
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="hsl(${hue.toFixed(0)} ${72 + rnd() * 18}% ${48 + rnd() * 10}%)" stroke="rgba(0,0,0,.18)" stroke-width="1.5"/>` +
        `<circle cx="${(cx - r * 0.3).toFixed(1)}" cy="${(cy - r * 0.35).toFixed(1)}" r="${(r * 0.28).toFixed(1)}" fill="rgba(255,255,255,.55)"/>`
    );
  }
  // 叶片点缀
  const leaves = [];
  for (let i = 0; i < 26; i++) {
    const cx = 60 + rnd() * 520;
    const cy = 60 + rnd() * 300;
    leaves.push(
      `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${16 + rnd() * 14}" ry="${7 + rnd() * 6}" fill="hsl(${110 + rnd() * 30} ${40 + rnd() * 20}% ${28 + rnd() * 14}%)" opacity=".85" transform="rotate(${(rnd() * 180).toFixed(0)} ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PHOTO_W}" height="${PHOTO_H}" viewBox="0 0 ${PHOTO_W} ${PHOTO_H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#cfe8f7"/><stop offset=".55" stop-color="#e8f3e4"/><stop offset="1" stop-color="#b9d69a"/>
    </linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="rgba(20,32,16,.82)"/><stop offset="1" stop-color="rgba(20,32,16,.94)"/>
    </linearGradient>
  </defs>
  <rect width="${PHOTO_W}" height="${PHOTO_H}" fill="url(#sky)"/>
  <rect y="330" width="${PHOTO_W}" height="150" fill="#8aa868"/>
  <path d="M300 480 C305 400 315 360 320 320 L345 320 C350 365 360 410 365 480 Z" fill="#7a5a3a"/>
  ${leaves.join('\n  ')}
  ${fruits.join('\n  ')}
  <rect y="392" width="${PHOTO_W}" height="88" fill="url(#bar)"/>
  <text x="24" y="428" font-family="Segoe UI, Microsoft YaHei, sans-serif" font-size="24" fill="#ffffff" font-weight="700">${esc(code)} · 点位 ${index}</text>
  <text x="24" y="462" font-family="Segoe UI, Microsoft YaHei, sans-serif" font-size="20" fill="#d9f2c7">${esc(variety)} 挂果 ${fruitCount} 个 · 采样留证（模拟照片）</text>
  <circle cx="596" cy="436" r="22" fill="none" stroke="#ffd166" stroke-width="4"/>
  <path d="M585 436 l8 8 l15 -16" fill="none" stroke="#ffd166" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
}

const ZONE_PALETTE = ['#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16'];

/**
 * 地块缩略图：地块边界 + 切分分区 + 标注
 */
export function plotThumbnailSvg({ plot, zones = [] }) {
  const W = 1000;
  const H = 640;
  const pts = (poly) => poly.map((p) => p.join(',')).join(' ');
  const zoneEls = zones
    .map((z, i) => {
      const color = ZONE_PALETTE[i % ZONE_PALETTE.length];
      const c = centroid(z.polygon);
      return `<polygon points="${pts(z.polygon)}" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="2.5"/>
      <text x="${c.x.toFixed(0)}" y="${(c.y + 5).toFixed(0)}" text-anchor="middle" font-family="Segoe UI, Microsoft YaHei, sans-serif" font-size="17" font-weight="700" fill="#1f2937" opacity=".9">${esc(z.code || z.name || '')}</text>`;
    })
    .join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" rx="18" fill="#f1f5e9"/>
  <rect width="${W}" height="${H}" rx="18" fill="url(#tg)" opacity=".5"/>
  <defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e7f3d8"/><stop offset="1" stop-color="#d7e8c2"/></linearGradient></defs>
  <polygon points="${pts(plot.polygon)}" fill="#cfe3b4" fill-opacity="0.55" stroke="#3f6212" stroke-width="7" stroke-linejoin="round"/>
  ${zoneEls}
  <g transform="translate(24,30)">
    <rect x="0" y="0" rx="10" width="${Math.min(560, 200 + String(plot.name || '').length * 22)}" height="40" fill="rgba(255,255,255,.88)"/>
    <text x="16" y="27" font-family="Segoe UI, Microsoft YaHei, sans-serif" font-size="20" font-weight="700" fill="#365314">${esc(plot.name || '地块')} · ${plot.area_mu ?? ''} 亩 · ${esc(plot.variety || '')}</text>
  </g>
</svg>`;
}

export function centroid(poly) {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p[0];
    y += p[1];
  }
  return { x: x / poly.length, y: y / poly.length };
}
