import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { toast } from '../lib/toast';
import { cx, fmtDateTime, fmtMinute, fmtDev, devLevel, THRESHOLD, ROLE_LABEL } from '../lib/format';
import { useOperatorId } from '../lib/identity';
import type { Operator, OrderDetail, OrderListItem } from '../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import { LazyImage } from '../components/LazyImage';
import { Lightbox } from '../components/Lightbox';
import { ReviewSkeleton } from '../components/Skeleton';

type TabKey = 'submitted' | 'rejected' | 'approved' | 'all';

function ReviewCard({ order, highlight }: { order: OrderListItem; highlight?: boolean }) {
  const qc = useQueryClient();
  const detailQ = useQuery({
    queryKey: ['orders', 'detail', order.id],
    queryFn: () => apiFetch<OrderDetail>(`/orders/${order.id}`),
  });
  const [showPoints, setShowPoints] = useState(false);
  const [action, setAction] = useState<'idle' | 'approve' | 'reject'>('idle');
  const [reason, setReason] = useState('');
  const [lightbox, setLightbox] = useState<string | null>(null);

  const review = useMutation({
    mutationFn: (body: { decision: 'approved' | 'rejected'; reason?: string }) =>
      apiFetch<{ status: string }>(`/orders/${order.id}/review`, { method: 'POST', body }),
    onSuccess: (r) => {
      toast.success(r.status === 'approved' ? `单据 ${order.code} 已复核通过` : `单据 ${order.code} 已退回，原因已记录并通知农户`);
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['overview-stats'] });
      setAction('idle');
      setReason('');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const level = devLevel(order.deviationPct);
  const over = Math.abs(order.deviationPct) > THRESHOLD;
  const points = detailQ.data?.points || [];

  return (
    <article className={cx('card review-card', over && 'review-card-over', highlight && 'review-card-highlight')} id={`review-${order.id}`}>
      <div className="review-card-head">
        <div className="review-title-line">
          <h3>{order.zoneName}</h3>
          <span className="order-code">{order.code}</span>
          <StatusBadge status={order.status} size="sm" />
          {over && <span className="over-flag">偏差超 ±{THRESHOLD}%，建议退回</span>}
        </div>
        <Link className="link-detail" to={`/orders/${order.id}`}>单据详情 →</Link>
      </div>
      <p className="review-loc">{order.plotName} · {order.zoneCode} · {order.zoneVariety}（{order.zoneTreeAge}年 · {order.zoneAreaMu}亩） · 农户 {order.farmerName}</p>

      <div className="review-summary">
        <div className={cx('review-dev', `dev-panel-${level}`)}>
          <span className="review-dev-label">实测偏差</span>
          <strong className={cx('dev-value', `dev-${level}`)}>{fmtDev(order.deviationPct)}</strong>
          <span className="review-dev-threshold">阈值 ±{THRESHOLD}%</span>
        </div>
        <div className="review-stats-grid">
          <div><span>采样株数</span><b>{order.sampleTreeCount}</b></div>
          <div><span>点位数量</span><b>{order.fruitPointsCount}</b></div>
          <div><span>挂果总数</span><b>{order.totalFruits}</b></div>
          <div><span>平均/点位</span><b>{order.avgPointFruits}</b></div>
          <div><span>基准均值</span><b>{order.benchmark}</b></div>
          <div><span>提交时间</span><b className="time-b">{fmtMinute(order.submittedAt)}</b></div>
        </div>
      </div>

      <div className="review-evidence">
        <div className="section-head">
          <h4>采样照片留证（{points.length}）</h4>
          <button type="button" className="link-btn" onClick={() => setShowPoints((v) => !v)}>
            {showPoints ? '收起点位明细' : '查看点位挂果明细'}
          </button>
        </div>
        {detailQ.isLoading ? (
          <div className="photo-strip">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="evidence-thumb skeleton" style={{ width: 88, height: 88, borderRadius: 10 }} />)}</div>
        ) : (
          <div className="photo-strip">
            {points.map((p) => (
              <button type="button" key={p.id} className="evidence-thumb-btn" onClick={() => p.photoUrl && setLightbox(p.photoUrl)} title={`点位 ${p.pointIndex}：${p.fruitCount} 个`}>
                {p.photoUrl ? (
                  <LazyImage src={p.photoUrl} alt={`点位 ${p.pointIndex}`} className="evidence-thumb" />
                ) : (
                  <span className="evidence-thumb evidence-thumb-empty">无图</span>
                )}
                <span className={cx('evidence-count', over && 'count-flag')}>{p.fruitCount}</span>
              </button>
            ))}
          </div>
        )}
        {showPoints && (
          <div className="points-mini-table-wrap">
            <table className="data-table points-mini-table">
              <thead><tr><th>点位</th><th>采样株</th><th>挂果数</th><th>照片</th><th>记录人 / 时间</th></tr></thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.id}>
                    <td>#{p.pointIndex}</td>
                    <td>第 {p.treeNo} 株</td>
                    <td><b>{p.fruitCount}</b></td>
                    <td>{p.photoUrl ? <LazyImage src={p.photoUrl} alt="" className="table-photo" onClick={() => setLightbox(p.photoUrl!)} /> : '—'}</td>
                    <td>{p.recordedByName} · {fmtDateTime(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="review-actions">
        {action === 'idle' && (
          <>
            <button type="button" className="btn btn-success" onClick={() => setAction('approve')}>✓ 复核通过</button>
            <button type="button" className="btn btn-danger-outline" onClick={() => setAction('reject')}>↩ 退回并填写原因</button>
          </>
        )}
        {action === 'approve' && (
          <div className="review-decision-box">
            <textarea className="textarea" rows={2} placeholder="复核意见（可选，默认：汇总与记录一致，偏差在允许范围）" value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="review-decision-btns">
              <button type="button" className="btn btn-success" disabled={review.isPending}
                onClick={() => review.mutate({ decision: 'approved', reason: reason.trim() || '复核通过：分区汇总与点位记录一致，偏差在 ±15% 允许范围内。' })}>
                {review.isPending ? '提交中…' : '确认通过'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => { setAction('idle'); setReason(''); }}>取消</button>
            </div>
          </div>
        )}
        {action === 'reject' && (
          <div className="review-decision-box reject-box">
            <label className="field-label" htmlFor={`reason-${order.id}`}>退回原因（必填，将展示给农户并记入状态流水）</label>
            <textarea id={`reason-${order.id}`} className="textarea" rows={3} autoFocus
              placeholder={over ? '例如：偏差超过 15%，选点不随机 / 照片模糊无法辨识 / 漏记采样株，请核实后重新填报…' : '请说明退回原因…'}
              value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="review-decision-btns">
              <button type="button" className="btn btn-danger" disabled={review.isPending || reason.trim().length < 2}
                onClick={() => review.mutate({ decision: 'rejected', reason: reason.trim() })}>
                {review.isPending ? '提交中…' : '确认退回'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => { setAction('idle'); setReason(''); }}>取消</button>
              {reason.trim().length < 2 && <span className="field-error">退回原因至少 2 个字符</span>}
            </div>
          </div>
        )}
      </div>
      {lightbox && <Lightbox src={lightbox} onClose={() => setLightbox(null)} />}
    </article>
  );
}

function HistoryCard({ order }: { order: OrderListItem }) {
  const rejected = order.status === 'rejected';
  return (
    <article className={cx('card history-card', rejected ? 'history-reject' : 'history-approve')}>
      <div className="history-head">
        <div className="review-title-line">
          <span className="order-code">{order.code}</span>
          <StatusBadge status={order.status} size="sm" />
          <Link className="link-detail" to={`/orders/${order.id}`}>{order.zoneName} →</Link>
        </div>
        <span className={cx('history-dev', devLevel(order.deviationPct))}>{fmtDev(order.deviationPct)}</span>
      </div>
      {rejected ? (
        <p className="history-reason"><b>退回原因：</b>{order.rejectReason}</p>
      ) : (
        <p className="history-reason"><b>复核结论：</b>汇总与点位记录一致，偏差在允许范围内。</p>
      )}
      <div className="history-meta">
        {rejected ? '退回' : '复核'}人：{order.reviewedByName} · {fmtDateTime(order.reviewedAt)} · 农户 {order.farmerName}
      </div>
    </article>
  );
}

export default function ReviewPage() {
  const [sp] = useSearchParams();
  const focusId = sp.get('order');
  const [tab, setTab] = useState<TabKey>('submitted');
  const operatorId = useOperatorId();
  const opsQ = useQuery({ queryKey: ['operators'], queryFn: () => apiFetch<Operator[]>('/operators') });
  const me = opsQ.data?.find((o) => o.id === operatorId);
  const ordersQ = useQuery({ queryKey: ['orders', 'list', 'review-all'], queryFn: () => apiFetch<OrderListItem[]>('/orders') });

  const orders = ordersQ.data || [];
  const queue = useMemo(
    () => orders.filter((o) => o.status === 'submitted').sort((a, b) => Math.abs(b.deviationPct) - Math.abs(a.deviationPct)),
    [orders],
  );
  const rejected = useMemo(() => orders.filter((o) => o.status === 'rejected').sort((a, b) => (b.reviewedAt || '').localeCompare(a.reviewedAt || '')), [orders]);
  const approved = useMemo(() => orders.filter((o) => o.status === 'approved').sort((a, b) => (b.reviewedAt || '').localeCompare(a.reviewedAt || '')), [orders]);

  const overCount = queue.filter((o) => Math.abs(o.deviationPct) > THRESHOLD).length;
  const avgAbs = queue.length ? (queue.reduce((s, o) => s + Math.abs(o.deviationPct), 0) / queue.length).toFixed(1) : '0';

  // 从详情页跳转过来时定位高亮
  useEffect(() => {
    if (focusId && orders.length) {
      const el = document.getElementById(`review-${focusId}`);
      if (el) {
        setTab('submitted');
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
      }
    }
  }, [focusId, orders.length]);

  if (ordersQ.isLoading) return <ReviewSkeleton />;
  if (ordersQ.isError) {
    return (
      <div className="page">
        <div className="card error-card">
          <h2>复核数据加载失败</h2>
          <p>{(ordersQ.error as Error)?.message}</p>
          <button className="btn btn-primary" onClick={() => ordersQ.refetch()}>重新加载</button>
        </div>
      </div>
    );
  }

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: 'submitted', label: '待复核', count: queue.length },
    { key: 'rejected', label: '已退回', count: rejected.length },
    { key: 'approved', label: '已通过', count: approved.length },
    { key: 'all', label: '全部', count: orders.length },
  ];

  return (
    <div className="page review-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">主管复核台</h1>
          <p className="page-sub">按分区查看测产汇总与采样照片；偏差超过 ±{THRESHOLD}% 的分区退回并必须填写原因，全程记录操作人与时间</p>
        </div>
        <div className="review-operator">
          <span className={cx('role-dot', `role-dot-${me?.role || 'unknown'}`)} />
          当前操作人：<b>{me ? `${me.name}（${ROLE_LABEL[me.role]}）` : operatorId}</b>
        </div>
      </div>

      <section className="review-kpi-row">
        <div className="card review-kpi"><span>待复核分区</span><strong>{queue.length}</strong></div>
        <div className={cx('card review-kpi', overCount > 0 && 'kpi-alert')}><span>偏差超 ±15%</span><strong>{overCount}</strong></div>
        <div className="card review-kpi"><span>待复核平均绝对偏差</span><strong>{avgAbs}%</strong></div>
        <div className="card review-kpi"><span>累计已退回 / 已通过</span><strong>{rejected.length} / {approved.length}</strong></div>
      </section>

      <div className="card filter-bar review-tabs-bar">
        <div className="tab-bar">
          {tabs.map((t) => (
            <button key={t.key} type="button" className={cx('tab-btn', tab === t.key && 'tab-btn-active')} onClick={() => setTab(t.key)}>
              {t.label}<span className="tab-count">{t.count}</span>
            </button>
          ))}
        </div>
        <span className="rule-hint">偏差 =（实测平均每点位挂果数 − 基准单点挂果数）÷ 基准</span>
      </div>

      {tab === 'submitted' && (
        <div className="review-list">
          {queue.length === 0 ? (
            <div className="card empty-card"><p>🎉 暂无待复核单据，所有上报都已处理完毕。</p></div>
          ) : queue.map((o) => <ReviewCard key={o.id} order={o} highlight={focusId === o.id} />)}
        </div>
      )}

      {tab === 'rejected' && (
        <div className="history-list">{rejected.map((o) => <HistoryCard key={o.id} order={o} />)}</div>
      )}
      {tab === 'approved' && (
        <div className="history-list">{approved.map((o) => <HistoryCard key={o.id} order={o} />)}</div>
      )}
      {tab === 'all' && (
        <div className="history-list">
          {[...queue, ...rejected, ...approved].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).map((o) => (
            o.status === 'submitted'
              ? <ReviewCard key={o.id} order={o} />
              : <HistoryCard key={o.id} order={o} />
          ))}
        </div>
      )}
    </div>
  );
}
