import { useEffect, useState } from 'react';
import { listOutbox, retryEntry, retryAllFailed, removeEntry, subscribeOutbox } from '../lib/outbox';
import { listUploads, retryUpload, removeUpload, subscribeUploads } from '../lib/uploadManager';
import { useAuth } from '../state/AuthContext.jsx';
import PhotoThumb from './PhotoThumb.jsx';

const TYPE_TEXT = {
  'progress.create': '进度单据补发',
  'progress.like': '点赞同步',
  'question.ask': '提问同步',
  subscribe: '订阅同步',
};

export default function OutboxPanel() {
  const { online } = useAuth();
  const [entries, setEntries] = useState([]);
  const [uploads, setUploads] = useState([]);

  useEffect(() => {
    const refresh = async () => {
      setEntries(await listOutbox());
      setUploads(await listUploads());
    };
    refresh();
    const off1 = subscribeOutbox(refresh);
    const off2 = subscribeUploads(refresh);
    const t = setInterval(refresh, 3000);
    return () => { off1(); off2(); clearInterval(t); };
  }, []);

  const activeUploads = uploads.filter((u) => u.status !== 'completed');
  const failedEntries = entries.filter((e) => e.status === 'failed');
  const pendingEntries = entries.filter((e) => e.status === 'queued' || e.status === 'sending');
  const doneEntries = entries.filter((e) => e.status === 'done');

  return (
    <div className="page">
      <div className="card" style={{ background: online ? 'var(--green-light)' : 'var(--amber-light)' }}>
        <strong>{online ? '🟢 网络已连接' : '📵 网络离线中'}</strong>
        <p className="muted" style={{ margin: '6px 0 0' }}>
          离线填写的进度、点赞与提问会保存在本机；恢复联网后按顺序自动补发，失败条目可在下方单独重试。
        </p>
      </div>

      {activeUploads.length > 0 && (
        <>
          <h3>照片上传（{activeUploads.length}）</h3>
          {activeUploads.map((u) => (
            <div className="card" key={u.clientFileKey}>
              <div className="row gap6">
                <div style={{ width: 88 }}>
                  <PhotoThumb upload={u} />
                </div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{u.filename}</div>
                  <div className="muted">{(u.size / 1024).toFixed(0)} KB · {u.totalChunks} 个分片</div>
                  <div className="progress-track" style={{ margin: '8px 0 6px' }}>
                    <div className="progress-fill" style={{ width: `${u.progress}%` }} />
                  </div>
                  <div className="muted">
                    {u.status === 'uploading' && `上传中 ${u.progress}%（${u.received.length}/${u.totalChunks}）`}
                    {u.status === 'paused' && `已暂停 ${u.progress}%，联网后从断点续传`}
                    {u.status === 'queued' && '等待上传'}
                    {u.status === 'failed' && `失败：${u.error}`}
                  </div>
                </div>
              </div>
              <div className="row" style={{ marginTop: 10, gap: 8 }}>
                {u.status === 'failed' && (
                  <button className="btn-primary" onClick={() => retryUpload(u.clientFileKey)}>重试上传</button>
                )}
                <button className="btn-outline" onClick={() => removeUpload(u.clientFileKey)}>移除</button>
              </div>
            </div>
          ))}
        </>
      )}

      <div className="row-between" style={{ margin: '16px 0 8px' }}>
        <h3 style={{ margin: 0 }}>补发失败（{failedEntries.length}）</h3>
        {failedEntries.length > 0 && (
          <button className="btn-ghost" onClick={retryAllFailed}>全部重试</button>
        )}
      </div>
      {failedEntries.length === 0 && <div className="empty">没有补发失败的条目</div>}
      {failedEntries.map((e) => (
        <div className="card" key={e.clientId} style={{ borderLeft: '3px solid var(--red)' }}>
          <div className="row-between">
            <strong>{TYPE_TEXT[e.type] || e.type}</strong>
            <span className="badge badge-failed">失败 {e.attempts} 次</span>
          </div>
          <p className="muted" style={{ margin: '6px 0' }}>{e.error}</p>
          {e.type === 'progress.create' && (
            <p className="muted">工序：{e.payload?.processName} · {e.payload?.percent}%</p>
          )}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn-primary" onClick={() => retryEntry(e.clientId)}>重试</button>
            <button className="btn-outline" onClick={() => removeEntry(e.clientId)}>放弃删除</button>
          </div>
        </div>
      ))}

      <h3 style={{ margin: '16px 0 8px' }}>待补发（{pendingEntries.length}）</h3>
      {pendingEntries.length === 0 && <div className="empty">队列已清空</div>}
      {pendingEntries.map((e) => (
        <div className="card" key={e.clientId}>
          <div className="row-between">
            <strong>{TYPE_TEXT[e.type] || e.type}</strong>
            <span className={`badge ${e.status === 'sending' ? 'badge-pending_verify' : 'badge-queued'}`}>
              {e.status === 'sending' ? '补发中…' : '排队中'}
            </span>
          </div>
          {e.type === 'progress.create' && (
            <p className="muted" style={{ margin: '6px 0 0' }}>
              工序：{e.payload?.processName} · {e.payload?.percent}%
              {e.error ? ` · ${e.error}` : ''}
            </p>
          )}
        </div>
      ))}

      {doneEntries.length > 0 && (
        <>
          <h3 style={{ margin: '16px 0 8px' }}>已补发（{doneEntries.length}）</h3>
          {doneEntries.slice(-5).reverse().map((e) => (
            <div className="card" key={e.clientId} style={{ opacity: 0.75 }}>
              <div className="row-between">
                <strong>{TYPE_TEXT[e.type] || e.type}</strong>
                <span className="badge badge-approved">已同步</span>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
