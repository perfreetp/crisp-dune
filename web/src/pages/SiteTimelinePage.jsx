import { useEffect, useMemo, useRef } from 'react';
import { useSites, useTimeline } from '../lib/hooks';
import { useAuth } from '../state/AuthContext.jsx';
import { useRouter } from '../state/router.jsx';
import ProgressCard from '../components/ProgressCard.jsx';
import LikeAsk from '../components/LikeAsk.jsx';
import VirtualList from '../components/VirtualList.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';
import { dayLabel, fmtDate } from '../lib/format';

/**
 * 单个工地的进度时间轴：
 *  - 按日期倒序、游标增量加载
 *  - 虚拟渲染仅保留视口附近条目
 *  - 通知跳转带 ?progress=id，自动翻页直到目标单据并高亮滚动
 */
export default function SiteTimelinePage({ siteId }) {
  const { user } = useAuth();
  const { params, navigate } = useRouter();
  const { sites } = useSites();
  const isResident = user.role === 'resident';
  const timeline = useTimeline(siteId, { all: !isResident });
  const targetId = params.progress ? Number(params.progress) : null;
  const autoPaging = useRef(targetId != null);
  const scrolled = useRef(false);

  const site = sites.find((s) => s.id === siteId);

  // 自动翻页直到目标单据出现
  useEffect(() => {
    if (!targetId || !autoPaging.current) return;
    const hit = timeline.items.find((x) => x.id === targetId);
    if (hit) {
      autoPaging.current = false;
    } else if (timeline.hasMore && !timeline.loading && !timeline.offline) {
      timeline.loadMore();
    } else {
      autoPaging.current = false;
    }
  }, [targetId, timeline.items, timeline.hasMore, timeline.loading, timeline.offline]);

  // 目标渲染后滚动定位并高亮
  useEffect(() => {
    if (!targetId || scrolled.current) return;
    const el = document.querySelector(`[data-progress-id="${targetId}"]`);
    if (el) {
      scrolled.current = true;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [targetId, timeline.items]);

  const dateCount = useMemo(() => {
    const m = new Map();
    for (const it of timeline.items) {
      const k = (it.created_at || '').slice(0, 10);
      m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
  }, [timeline.items]);

  if (timeline.initialLoading) {
    return (
      <div className="page">
        <button className="btn-outline" onClick={() => window.history.back()}>
          ← 返回
        </button>
        <PageSkeleton count={3} />
      </div>
    );
  }

  return (
    <div className="page">
      <button className="btn-outline" style={{ marginBottom: 10 }} onClick={() => window.history.back()}>
        ← 返回
      </button>
      <div className="card">
        <div className="row gap6">
          {site?.cover && (
            <img src={site.cover} alt="" style={{ width: 96, height: 72, objectFit: 'cover', borderRadius: 10 }} />
          )}
          <div className="grow" style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>{site?.name || `工地 #${siteId}`}</h2>
            <p className="muted" style={{ margin: '6px 0' }}>📍 {site?.address}</p>
            {site?.description && <p style={{ margin: 0, fontSize: 13 }}>{site.description}</p>}
          </div>
        </div>
        <p className="muted" style={{ margin: '10px 0 0' }}>
          共 {timeline.items.length} 条进度 · {dateCount.size} 个施工日期 · 倒序时间轴
        </p>
      </div>

      {timeline.offline && (
        <div className="network-banner">离线：展示本机缓存的该工地最近进度</div>
      )}

      {timeline.items.length === 0 && (
        <div className="empty"><span className="ico">📭</span>暂无进度记录</div>
      )}

      <VirtualList
        items={timeline.items}
        estimateHeight={380}
        hasMore={timeline.hasMore}
        loading={timeline.loading}
        onLoadMore={timeline.loadMore}
        renderItem={(item, index) => {
          const prev = timeline.items[index - 1];
          const showDate = !prev || (prev.created_at || '').slice(0, 10) !== (item.created_at || '').slice(0, 10);
          return (
            <div className="tl-item" data-progress-id={item.id}>
              {showDate && (
                <div className="tl-date" style={{ position: 'static', paddingLeft: 0 }}>
                  {dayLabel(item.created_at)}（{fmtDate(item.created_at)} · {dateCount.get((item.created_at || '').slice(0, 10))} 条）
                </div>
              )}
              <ProgressCard item={item} highlight={targetId === item.id}>
                {isResident && <LikeAsk item={item} onChange={timeline.refresh} />}
              </ProgressCard>
            </div>
          );
        }}
        endText="该工地时间轴已全部加载"
      />
    </div>
  );
}
