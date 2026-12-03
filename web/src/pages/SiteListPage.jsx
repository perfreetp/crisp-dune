import { useSites } from '../lib/hooks';
import { useRouter } from '../state/router.jsx';
import { PageSkeleton } from '../components/Skeleton';
import { STATUS_TEXT } from '../lib/format';

export default function SiteListPage() {
  const { sites, loading, offline } = useSites();
  const { navigate } = useRouter();

  if (loading) return <div className="page"><PageSkeleton count={2} /></div>;

  return (
    <div className="page">
      {offline && <div className="network-banner">离线模式：展示本机已缓存的工地信息</div>}
      <h2>工地总览（{sites.length}）</h2>
      {sites.map((s) => (
        <div className="card" key={s.id} onClick={() => navigate(`#/site/${s.id}`)} style={{ cursor: 'pointer' }}>
          <div className="row gap6">
            <img
              src={s.cover}
              alt={s.name}
              style={{ width: 84, height: 64, objectFit: 'cover', borderRadius: 10 }}
            />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="row-between">
                <strong style={{ fontSize: 15 }}>{s.name}</strong>
                {s.subscribed && <span className="badge badge-approved">已订阅</span>}
              </div>
              <p className="muted" style={{ margin: '4px 0' }}>📍 {s.address}</p>
              {s.latestProgress && (
                <p className="muted" style={{ margin: 0 }}>
                  最新：{s.latestProgress.process_name} · {s.latestProgress.percent}% ·{' '}
                  {STATUS_TEXT[s.latestProgress.status]}
                </p>
              )}
            </div>
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 13, color: '#475569' }}>{s.description}</p>
        </div>
      ))}
      {sites.length === 0 && <div className="empty"><span className="ico">📭</span>暂无已缓存工地</div>}
    </div>
  );
}
