import { useEffect, useMemo, useState } from 'react';
import { useSites, useTimeline } from '../lib/hooks';
import { api } from '../lib/api';
import { enqueue, subscribeOutbox, listOutbox } from '../lib/outbox';
import { useAuth } from '../state/AuthContext.jsx';
import { useToast } from '../state/ToastContext.jsx';
import { useRouter } from '../state/router.jsx';
import PhotoUploader from '../components/PhotoUploader.jsx';
import ProgressCard from '../components/ProgressCard.jsx';
import PhotoThumb from '../components/PhotoThumb.jsx';
import VirtualList from '../components/VirtualList.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';
import { dayLabel, fmtDateTime } from '../lib/format';

function ProgressForm({ sites, onQueued }) {
  const { online } = useAuth();
  const toast = useToast();
  const [siteId, setSiteId] = useState(sites[0]?.id || '');
  const [processName, setProcessName] = useState('');
  const [percent, setPercent] = useState(0);
  const [expectedFinishDate, setExpectedFinishDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [photoKeys, setPhotoKeys] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const valid = siteId && processName.trim() && photoKeys.length > 0;

  const submit = async () => {
    if (!valid) {
      toast('请填写工序名并至少选择一张现场照片');
      return;
    }
    setSubmitting(true);
    const payload = {
      siteId: Number(siteId),
      processName: processName.trim(),
      percent: Number(percent),
      expectedFinishDate,
      photoKeys,
    };
    try {
      if (online) {
        // 在线也走 outbox：由同步引擎保证照片完成后再建单，行为统一可重试
        await enqueue({ type: 'progress.create', payload });
        toast('已提交，等待照片上传完成后自动生成单据');
      } else {
        await enqueue({ type: 'progress.create', payload });
        toast('当前离线：进度与照片已进入本地队列，联网后自动补发');
      }
      setProcessName('');
      setPercent(0);
      setPhotoKeys([]);
      onQueued?.();
    } catch (e) {
      toast(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>📝 填报新进度</h3>
      <div className="stack">
        <div>
          <label>选择工地</label>
          <select value={siteId} onChange={(e) => setSiteId(Number(e.target.value))}>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label>工序名</label>
          <input
            value={processName}
            placeholder="如：沟槽开挖、新管铺设、外墙保温"
            maxLength={40}
            onChange={(e) => setProcessName(e.target.value)}
          />
        </div>
        <div>
          <label>完成百分比：{percent}%</label>
          <input
            type="range" min={0} max={100} step={1}
            value={percent}
            onChange={(e) => setPercent(Number(e.target.value))}
            style={{ padding: 0 }}
          />
          <div className="progress-track" style={{ marginTop: 8 }}>
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </div>
        <div>
          <label>预计完成日</label>
          <input
            type="date"
            value={expectedFinishDate}
            onChange={(e) => setExpectedFinishDate(e.target.value)}
          />
        </div>
        <div>
          <label>现场照片（每张独立显示上传进度，断网自动暂停续传）</label>
          <PhotoUploader siteId={Number(siteId) || undefined} selectedKeys={photoKeys} onChange={setPhotoKeys} />
        </div>
        <button className="btn-primary" disabled={submitting || !valid} onClick={submit}>
          {online ? '提交进度单据（进入待核验）' : '离线保存到补发队列'}
        </button>
      </div>
    </div>
  );
}

/** 本地队列中尚未成功补发的单据，乐观展示在时间轴顶部 */
function LocalQueueCards({ entries }) {
  const creates = entries.filter((e) => e.type === 'progress.create');
  if (!creates.length) return null;
  return (
    <>
      {creates.map((e) => (
        <div className="card" key={e.clientId} style={{ border: '1px dashed var(--amber)' }}>
          <div className="row-between">
            <span className="badge badge-queued">
              {e.status === 'failed' ? '补发失败' : e.status === 'sending' ? '补发中' : '本地待补发'}
            </span>
            <span className="muted">{fmtDateTime(e.createdAt)}</span>
          </div>
          <h3 style={{ margin: '10px 0 6px' }}>{e.payload.processName}</h3>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${e.payload.percent}%` }} />
          </div>
          <p className="muted" style={{ margin: '8px 0 0' }}>
            完成 {e.payload.percent}% · 预计 {e.payload.expectedFinishDate} 完成
            {e.error ? ` · ${e.error}` : ''}
          </p>
        </div>
      ))}
    </>
  );
}

export default function WorkerPage() {
  const { sites, loading: sitesLoading } = useSites();
  const { navigate } = useRouter();
  const timeline = useTimeline(null, { all: true });
  const [queue, setQueue] = useState([]);

  useEffect(() => {
    const refresh = async () => setQueue(await listOutbox());
    refresh();
    const off = subscribeOutbox(refresh);
    return off;
  }, []);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const item of timeline.items) {
      const key = (item.created_at || '').slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    return [...map.entries()];
  }, [timeline.items]);

  if (sitesLoading || timeline.initialLoading) {
    return <div className="page"><PageSkeleton count={3} /></div>;
  }

  return (
    <div className="page">
      <ProgressForm sites={sites} onQueued={() => timeline.refresh()} />

      <LocalQueueCards entries={queue} />

      <div className="row-between" style={{ margin: '18px 0 8px' }}>
        <h2 style={{ margin: 0 }}>我的进度记录</h2>
        <button className="btn-outline" onClick={() => navigate('#/worker/queue')}>
          查看补发队列
        </button>
      </div>
      {timeline.offline && (
        <div className="network-banner">离线：仅显示本机缓存的最近进度</div>
      )}

      <VirtualList
        items={timeline.items}
        estimateHeight={320}
        hasMore={timeline.hasMore}
        loading={timeline.loading}
        onLoadMore={timeline.loadMore}
        header={
          grouped.length ? (
            <div className="tl-date">{dayLabel(grouped[0][0])}（{grouped[0][1].length} 条）</div>
          ) : null
        }
        renderItem={(item, index) => (
          <div className="tl-item">
            <ProgressCard
              item={item}
              onOpenSite={(id) => navigate(`#/site/${id}`)}
            >
              {item.photos?.length > 0 && (
                <div className="photo-grid" style={{ marginTop: 10 }}>
                  {item.photos.map((p) => (
                    <PhotoThumb key={p.id} url={p.url} offline={timeline.offline} />
                  ))}
                </div>
              )}
              {index > 0 && (timeline.items[index - 1]?.created_at || '').slice(0, 10) !==
                (item.created_at || '').slice(0, 10) && (
                <div className="tl-date" style={{ position: 'static', paddingLeft: 0 }}>
                  {dayLabel(item.created_at)}
                </div>
              )}
            </ProgressCard>
          </div>
        )}
        endText="所有历史进度已加载"
      />
    </div>
  );
}
