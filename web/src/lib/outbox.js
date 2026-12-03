/**
 * 离线操作队列（outbox）
 * 条目类型：
 *  - progress.create  施工员进度单据（依赖照片全部上传完成）
 *  - progress.like    居民点赞/取消
 *  - question.ask     居民提问
 *  - subscribe        订阅/退订
 * 状态：queued | sending | failed | done
 */
import { idb } from './idb';
import { api } from './api';
import { isOnline, subscribeNetwork } from './network';
import { drain as drainUploads, listUploads, setUploadCompletedHandler } from './uploadManager';

const listeners = new Set();
let busy = false;

function notify() {
  for (const fn of listeners) fn();
}
export function subscribeOutbox(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function listOutbox(status) {
  const rows = await idb.all('outbox');
  const sorted = rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return status ? sorted.filter((r) => r.status === status) : sorted;
}

export async function enqueue(entry) {
  const row = {
    clientId: entry.clientId || crypto.randomUUID(),
    status: 'queued',
    attempts: 0,
    error: null,
    createdAt: new Date().toISOString(),
    ...entry,
  };
  await idb.put('outbox', row);
  notify();
  scheduleSync();
  return row;
}

export async function updateEntry(clientId, patch) {
  const row = await idb.get('outbox', clientId);
  if (!row) return;
  await idb.put('outbox', { ...row, ...patch });
  notify();
}

export async function removeEntry(clientId) {
  await idb.del('outbox', clientId);
  notify();
}

async function sendOne(entry) {
  switch (entry.type) {
    case 'progress.create': {
      // 确保照片全部完成，否则保持排队
      const uploads = await listUploads();
      const pending = (entry.payload.photoKeys || []).map((k) =>
        uploads.find((u) => u.clientFileKey === k)
      );
      const blocked = pending.find((u) => !u || u.status !== 'completed');
      if (blocked) {
        return { wait: true, reason: '等待照片上传完成' };
      }
      const photos = pending.map((u) => ({ photoId: u.photoId }));
      const created = await api.post('/api/progress', { ...entry.payload, photos });
      return { data: created };
    }
    case 'progress.like':
      return { data: await api.post(`/api/progress/${entry.payload.progressId}/like`) };
    case 'question.ask': {
      const data = await api.post(
        `/api/progress/${entry.payload.progressId}/questions`,
        { content: entry.payload.content }
      );
      return { data };
    }
    case 'subscribe': {
      const path = `/api/sites/${entry.payload.siteId}/${entry.payload.on ? 'subscribe' : 'unsubscribe'}`;
      return { data: await api.post(path) };
    }
    default:
      throw new Error(`未知队列类型 ${entry.type}`);
  }
}

// 应用启动即注册网络监听；回调立即执行也只会进入带 busy 守卫的 runSync
const unsub = subscribeNetwork((s) => { if (s.online) void runSync(); });

// 任一照片上传完成即重新触发同步，解除“等待照片上传完成”的阻塞
setUploadCompletedHandler(() => { void runSync(); });

/** 补发全部 queued/failed 条目；失败的保留并标记，可在“失败列表”单独重试 */
export function syncOutbox() {
  return runSync();
}

async function runSync() {
  if (busy || !isOnline()) return;
  busy = true;
  try {
    await drainUploads();
    const rows = (await listOutbox()).filter((r) => r.status === 'queued' || r.status === 'failed');
    for (const entry of rows) {
      if (!isOnline()) break;
      await updateEntry(entry.clientId, { status: 'sending' });
      try {
        const result = await sendOne(entry);
        if (result?.wait) {
          await updateEntry(entry.clientId, { status: 'queued', error: result.reason });
          continue;
        }
        await updateEntry(entry.clientId, {
          status: 'done',
          error: null,
          serverData: result.data,
          syncedAt: new Date().toISOString(),
        });
      } catch (err) {
        await updateEntry(entry.clientId, {
          status: 'failed',
          attempts: entry.attempts + 1,
          error: err.message || '补发失败',
        });
      }
    }
  } finally {
    busy = false;
    notify();
  }
}

export function scheduleSync() {
  // 微任务后触发，允许同一轮多次入队合并
  Promise.resolve().then(() => syncOutbox());
}

export async function retryEntry(clientId) {
  await updateEntry(clientId, { status: 'queued', error: null });
  scheduleSync();
}

export async function retryAllFailed() {
  const failed = await listOutbox('failed');
  for (const f of failed) await updateEntry(f.clientId, { status: 'queued', error: null });
  scheduleSync();
}

export async function queueCounts() {
  const rows = await listOutbox();
  return {
    queued: rows.filter((r) => r.status === 'queued' || r.status === 'sending').length,
    failed: rows.filter((r) => r.status === 'failed').length,
    done: rows.filter((r) => r.status === 'done').length,
  };
}
