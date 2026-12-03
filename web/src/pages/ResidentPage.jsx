import { useEffect, useMemo, useState } from 'react';
import { useSites, useTimeline } from '../lib/hooks';
import { api, cachedGet, KV_KEYS } from '../lib/api';
import { idb } from '../lib/idb';
import { enqueue } from '../lib/outbox';
import { useAuth } from '../state/AuthContext.jsx';
import { useToast } from '../state/ToastContext.jsx';
import { useRouter } from '../state/router.jsx';
import ProgressCard from '../components/ProgressCard.jsx';
import LikeAsk from '../components/LikeAsk.jsx';
import VirtualList from '../components/VirtualList.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';
import { dayLabel, relTime } from '../lib/format';

function TimelineTab() {
  const { navigate } = useRouter();
  const { sites } = useSites();
  const [siteFilter, setSiteFilter] = useState(''); // '' = 全部工地
  const timeline = useTimeline(siteFilter ? Number(siteFilter) : null);

  const groupedDates = useMemo(() => {
    const set = new Set();
    for (const it of timeline.items) set.add((it.created_at || '').slice(0, 10));
    return set;
  }, [timeline.items]);

  if (timeline.initialLoading) return <div className="page"><PageSkeleton count={3} /></div>;

  return (
    <div className="page">
      <div className="chips" style={{ marginBottom: 12 }}>
        <button className={`chip ${!siteFilter ? 'active' : ''}`} onClick={() => setSiteFilter('')}>
          全部工地
        </button>
        {sites.map((s) => (
          <button
            key={s.id}
            className={`chip ${String(siteFilter) === String(s.id) ? 'active' : ''}`}
            onClick={() => setSiteFilter(s.id)}
          >
            {s.name.length > 8 ? `${s.name.slice(0, 8)}…` : s.name}
          </button>
        ))}
      </div>
      {timeline.offline && (
        <div className="network-banner">离线：展示本机缓存的工地与最近 30 条已发布进度</div>
      )}
      {timeline.items.length === 0 && (
        <div className="empty">
          <span className="ico">🏘️</span>
          {timeline.offline ? '离线状态下没有可展示的缓存进度' : '暂无已发布的施工进度'}
        </div>
      )}

      <VirtualList
        items={timeline.items}
        estimateHeight={420}
        hasMore={timeline.hasMore}
        loading={timeline.loading}
        onLoadMore={timeline.loadMore}
        renderItem={(item, index) => {
          const prev = timeline.items[index - 1];
          const showDate = !prev || (prev.created_at || '').slice(0, 10) !== (item.created_at || '').slice(0, 10);
          return (
            <div className="tl-item">
              {showDate && (
                <div className="tl-date" style={{ position: 'static', paddingLeft: 0 }}>
                  {dayLabel(item.created_at)} · {groupedDates.size} 个日期分组
                </div>
              )}
              <ProgressCard item={item} onOpenSite={(id) => navigate(`#/site/${id}`)}>
                <LikeAsk item={item} onChange={timeline.refresh} />
              </ProgressCard>
            </div>
          );
        }}
        endText="已发布进度全部加载完成"
      />
    </div>
  );
}

function NotificationsTab() {
  const { online } = useAuth();
  const { navigate } = useRouter();
  const toast = useToast();
  const [data, setData] = useState({ items: [], unread: 0 });
  const [offline, setOffline] = useState(false);

  const load = async () => {
    try {
      const d = await cachedGet('/api/notifications', KV_KEYS.notifications);
      setData(d);
      setOffline(!!d._offline);
    } catch {
      const cached = await idb.get('kv', KV_KEYS.notifications);
      if (cached) setData(cached);
      setOffline(true);
    }
  };
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, []);

  const open = async (n) => {
    if (!n.is_read && online) {
      api.post(`/api/notifications/${n.id}/read`).catch(() => {});
    }
    navigate(`#/site/${n.site_id}?progress=${n.progress_id}`);
  };

  return (
    <div className="page">
      <div className="row-between">
        <h2 style={{ margin: 0 }}>订阅通知（未读 {data.unread}）</h2>
        {online && data.items.length > 0 && (
          <button className="btn-ghost" onClick={() => {
            api.post('/api/notifications/read-all').then(load);
            toast('已全部标为已读');
          }}>
            全部已读
          </button>
        )}
      </div>
      {offline && <div className="network-banner">离线：展示最近缓存的通知</div>}
      {data.items.length === 0 && (
        <div className="empty"><span className="ico">🔔</span>还没有通知，订阅工地后核验通过的进度会推送到这里</div>
      )}
      {data.items.map((n) => (
        <div
          className="card"
          key={n.id}
          onClick={() => open(n)}
          style={{ cursor: 'pointer', borderLeft: n.is_read ? undefined : '3px solid var(--green)' }}
        >
          <div className="row-between">
            <strong>{n.is_read ? '🔔' : '🆕'} {n.process_name}</strong>
            <span className="muted">{relTime(n.created_at)}</span>
          </div>
          <p style={{ margin: '6px 0' }}>{n.change_summary}</p>
          <p className="muted" style={{ margin: 0 }}>
            📍 {n.site_name} · 点击查看工地进度时间轴
          </p>
        </div>
      ))}
    </div>
  );
}

function SubscriptionsTab() {
  const { sites, reload, offline } = useSites();
  const toast = useToast();
  const { online } = useAuth();

  const toggle = async (site) => {
    const next = !site.subscribed;
    if (online) {
      try {
        await api.post(`/api/sites/${site.id}/${next ? 'subscribe' : 'unsubscribe'}`);
      } catch (e) {
        toast(e.message);
        return;
      }
    } else {
      await enqueue({ type: 'subscribe', payload: { siteId: site.id, on: next } });
      toast('离线：订阅变更已入队，联网后同步');
    }
    await reload();
    toast(next ? '订阅成功，核验通过后将收到通知' : '已取消订阅');
  };

  return (
    <div className="page">
      <h2>我的订阅</h2>
      {offline && <div className="network-banner">离线：订阅状态来自本机缓存</div>}
      <p className="muted">订阅工地后，社区工作人员核验通过的每条进度都会推送通知，点击通知可直达该工地时间轴。</p>
      {sites.map((s) => (
        <div className="card row-between" key={s.id}>
          <div className="grow" style={{ minWidth: 0 }}>
            <strong>{s.name}</strong>
            <p className="muted" style={{ margin: '4px 0 0' }}>📍 {s.address}</p>
          </div>
          <button className={s.subscribed ? 'btn-primary' : 'btn-outline'} onClick={() => toggle(s)}>
            {s.subscribed ? '⭐ 已订阅' : '☆ 订阅'}
          </button>
        </div>
      ))}
    </div>
  );
}

export default function ResidentPage({ tab }) {
  if (tab === 'notifications') return <NotificationsTab />;
  if (tab === 'subscriptions') return <SubscriptionsTab />;
  return <TimelineTab />;
}
