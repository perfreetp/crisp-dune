export const STATUS_TEXT = {
  in_progress: '施工中',
  pending_verify: '待核验',
  approved: '已通过',
  rejected: '已驳回',
};

export const ROLE_TEXT = {
  worker: '施工员',
  staff: '社区工作人员',
  resident: '居民',
};

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${fmtDate(iso)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const that = new Date(d);
  that.setHours(0, 0, 0, 0);
  const diff = Math.round((today - that) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff === 2) return '前天';
  return fmtDate(iso);
}

export function relTime(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} 天前`;
  return fmtDate(iso);
}

// 稳定的客户端文件指纹（名称+大小+修改时间+切片采样），用于跨刷新断点续传去重
export async function clientFileKey(file) {
  const headBuf = await file.slice(0, Math.min(file.size, 64 * 1024)).arrayBuffer();
  const tailBuf = file.size > 128 * 1024
    ? await file.slice(file.size - 64 * 1024).arrayBuffer()
    : new ArrayBuffer(0);
  const meta = new TextEncoder().encode(`${file.name}:${file.size}:${file.lastModified}:`);
  // subtle.digest 仅接受 BufferSource，需先把各段合并为一个 ArrayBuffer
  const total = meta.byteLength + headBuf.byteLength + tailBuf.byteLength;
  const merged = new Uint8Array(total);
  let offset = 0;
  merged.set(meta, offset); offset += meta.byteLength;
  merged.set(new Uint8Array(headBuf), offset); offset += headBuf.byteLength;
  merged.set(new Uint8Array(tailBuf), offset);
  const buf = await crypto.subtle.digest('SHA-256', merged);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
