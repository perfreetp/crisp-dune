/**
 * 照片分片上传管理器
 *  - 每张照片独立状态与进度，订阅式更新 UI
 *  - 分片（256KB）存 IndexedDB，断网自动暂停；恢复后与服务端对账，只传缺失分片
 *  - clientFileKey 内容指纹去重：同一文件不重复上传
 *  - 联网后由 outbox 调度器驱动 drain()
 */
import { idb } from './idb';
import { api } from './api';
import { isOnline, subscribeNetwork } from './network';
import { clientFileKey } from './format';

const CHUNK_SIZE = 256 * 1024;
const MAX_RETRY = 3;
const listeners = new Set();
let running = false;

// 照片全部完成后的回调，由 outbox 注册，用于解除“等待照片”阻塞
let onUploadCompleted = null;
export function setUploadCompletedHandler(fn) {
  onUploadCompleted = fn;
}

// 启动即注册：subscribeNetwork 会立即执行一次回调，runDrain 自带 running 守卫，安全
const unsubNetwork = subscribeNetwork((s) => {
  if (s.online) void runDrain();
});

function notify() {
  for (const fn of listeners) fn();
}

export function subscribeUploads(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function listUploads() {
  const rows = await idb.all('uploads');
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getUpload(key) {
  return idb.get('uploads', key);
}

async function saveUpload(rec) {
  await idb.put('uploads', rec);
  notify();
}

/** 选择/拍摄照片后登记；返回 clientFileKey */
export async function registerUpload(file, { siteId } = {}) {
  const key = await clientFileKey(file);
  const existing = await idb.get('uploads', key);
  if (existing) {
    // 同一文件已登记过：复用记录，绝不重复上传
    if (siteId && !existing.siteIds.includes(siteId)) {
      existing.siteIds.push(siteId);
      await saveUpload(existing);
    }
    return key;
  }
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
  const rec = {
    clientFileKey: key,
    filename: file.name,
    mime: file.type || 'application/octet-stream',
    size: file.size,
    totalChunks,
    chunkSize: CHUNK_SIZE,
    received: [],          // 服务端已确认的分片序号
    stored: [],            // 本地已缓存的分片序号
    status: 'queued',      // queued | uploading | paused | completed | failed
    progress: 0,           // 0-100
    photoId: null,
    url: null,
    error: null,
    retries: 0,
    siteIds: siteId ? [siteId] : [],
    createdAt: new Date().toISOString(),
    // 保存 File 句柄供当前会话使用；刷新后句柄丢失则由分片缓存重建
    fileRef: file,
  };
  // 全部分片先落本地（离线也能排队）
  for (let i = 0; i < totalChunks; i++) {
    const blob = file.slice(i * CHUNK_SIZE, Math.min((i + 1) * CHUNK_SIZE, file.size));
    await idb.put('chunks', { key: `${key}:${i}`, uploadKey: key, index: i, blob });
    rec.stored.push(i);
  }
  await saveUpload(rec);
  drain();
  return key;
}

async function reconcile(rec) {
  // 与服务端对账：会话可能在别的标签页/刷新前已传过一部分
  const init = await api.post('/api/uploads/init', {
    filename: rec.filename,
    mime: rec.mime,
    totalSize: rec.size,
    chunkSize: rec.chunkSize,
    clientFileKey: rec.clientFileKey,
  });
  rec.uploadId = init.uploadId;
  rec.received = init.received || [];
  if (init.status === 'completed' && init.photoId) {
    rec.status = 'completed';
    rec.photoId = init.photoId;
    rec.progress = 100;
    await saveUpload(rec);
    await fetchCompletedUrl(rec);
    return true;
  }
  await saveUpload(rec);
  return false;
}

async function fetchCompletedUrl(rec) {
  const st = await api.get(`/api/uploads/${rec.uploadId}/status`);
  if (st.url) {
    rec.url = st.url;
    rec.photoId = st.photoId;
    await saveUpload(rec);
  }
}

async function uploadOne(rec) {
  if (rec.status === 'completed') return;
  if (!isOnline()) {
    rec.status = 'paused';
    rec.error = '网络已断开，已暂停，恢复后自动续传';
    await saveUpload(rec);
    return;
  }
  rec.status = 'uploading';
  rec.error = null;
  await saveUpload(rec);

  try {
    if (!rec.uploadId) {
      const done = await reconcile(rec);
      if (done) return;
    }
    const missing = [];
    for (let i = 0; i < rec.totalChunks; i++) {
      if (!rec.received.includes(i)) missing.push(i);
    }
    for (const i of missing) {
      if (!isOnline()) throw new Error('NETWORK_OFFLINE');
      let chunk = await idb.get('chunks', `${rec.clientFileKey}:${i}`);
      if (!chunk && rec.fileRef) {
        // 分片缓存被清理：用 File 句柄重新切片
        const blob = rec.fileRef.slice(i * CHUNK_SIZE, Math.min((i + 1) * CHUNK_SIZE, rec.size));
        chunk = { key: `${rec.clientFileKey}:${i}`, uploadKey: rec.clientFileKey, index: i, blob };
        await idb.put('chunks', chunk);
      }
      if (!chunk) throw new Error(`本地分片 ${i} 丢失，请重新选择照片`);
      await api.postRaw(`/api/uploads/${rec.uploadId}/chunk/${i}`, chunk.blob);
      if (!rec.received.includes(i)) rec.received.push(i);
      rec.received.sort((a, b) => a - b);
      rec.progress = Math.round((rec.received.length / rec.totalChunks) * 100);
      await saveUpload(rec);
    }
    const comp = await api.post(`/api/uploads/${rec.uploadId}/complete`);
    rec.status = 'completed';
    rec.progress = 100;
    rec.photoId = comp.photo.id;
    rec.url = comp.photo.url;
    rec.error = null;
    await saveUpload(rec);
    // 清理本地分片（照片本身已在服务端；离线浏览由 SW 媒体缓存负责）
    for (let i = 0; i < rec.totalChunks; i++) {
      await idb.del('chunks', `${rec.clientFileKey}:${i}`);
    }
    // 照片完成可能解除 outbox 单据的“等待照片”阻塞，通知重新补发
    onUploadCompleted?.();
  } catch (err) {
    if (err.message === 'NETWORK_OFFLINE' || !isOnline()) {
      rec.status = 'paused';
      rec.error = '网络已断开，已暂停，恢复后从断点续传';
    } else {
      rec.retries += 1;
      if (rec.retries >= MAX_RETRY) {
        rec.status = 'failed';
        rec.error = err.message || '上传失败';
      } else {
        rec.status = 'paused';
        rec.error = `${err.message}，将自动重试（${rec.retries}/${MAX_RETRY}）`;
        rec.uploadId = undefined; // 下次强制重新对账
      }
    }
    await saveUpload(rec);
  }
}

/** 处理所有未完成的上传；串行避免抢占带宽，进度更可读 */
export function drain() {
  return runDrain();
}

async function runDrain() {
  if (running || !isOnline()) return;
  running = true;
  try {
    const recs = await listUploads();
    const pending = recs.filter((r) => ['queued', 'uploading', 'paused'].includes(r.status));
    for (const rec of pending) {
      if (!isOnline()) break;
      await uploadOne(rec);
    }
  } finally {
    running = false;
    notify();
  }
}

export async function retryUpload(key) {
  const rec = await idb.get('uploads', key);
  if (!rec) return;
  rec.retries = 0;
  rec.status = 'queued';
  rec.error = null;
  rec.uploadId = undefined;
  await saveUpload(rec);
  drain();
}

export async function removeUpload(key) {
  const rec = await idb.get('uploads', key);
  if (rec) {
    for (let i = 0; i < rec.totalChunks; i++) {
      await idb.del('chunks', `${key}:${i}`);
    }
  }
  await idb.del('uploads', key);
  notify();
}

export function uploadSummary(rec) {
  switch (rec.status) {
    case 'queued': return '等待上传';
    case 'uploading': return `上传中 ${rec.progress}%（${rec.received.length}/${rec.totalChunks} 片）`;
    case 'paused': return `已暂停 ${rec.progress}% · ${rec.error || '等待网络'}`;
    case 'completed': return '上传完成';
    case 'failed': return `上传失败 · ${rec.error || ''}`;
    default: return rec.status;
  }
}
