import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, newIdempotencyKey } from '../lib/api';
import { toast } from '../lib/toast';
import { cx, fmtDateTime, fmtMinute, fmtDev, devLevel, ROLE_LABEL } from '../lib/format';
import { setOperatorId, useOperatorId } from '../lib/identity';
import { compressImage } from '../lib/image';
import type { Operator, OrderDetail, OrderListItem, OverviewStats, PlotSummary } from '../lib/types';
import { StatusBadge } from '../components/StatusBadge';
import { Timeline } from '../components/Timeline';
import { LazyImage } from '../components/LazyImage';
import { Lightbox } from '../components/Lightbox';
import { OrdersSkeleton, MobileSkeleton } from '../components/Skeleton';

const FARMER_IDS = ['u-farmer-01', 'u-farmer-02', 'u-farmer-03'];

// ================= 下发弹窗 =================
function DispatchModal({ order, onClose }: { order: OrderListItem; onClose: () => void }) {
  const qc = useQueryClient();
  const farmersQ = useQuery({ queryKey: ['operators'], queryFn: () => apiFetch<Operator[]>('/operators') });
  const farmers = (farmersQ.data || []).filter((o) => o.role === 'farmer');
  const [farmerId, setFarmerId] = useState(order.farmerId || farmers[0]?.id || '');
  const dispatch = useMutation({
    mutationFn: (fid: string) => apiFetch(`/orders/${order.id}/dispatch`, { method: 'POST', body: { farmerId: fid } }),
    onSuccess: () => {
      toast.success(`测产单 ${order.code} 已下发给农户`);
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['plot-map'] });
      qc.invalidateQueries({ queryKey: ['plots'] });
      qc.invalidateQueries({ queryKey: ['overview-stats'] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="下发测产单">
        <div className="modal-head">
          <h2>下发测产单</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">✕</button>
        </div>
        <div className="modal-body">
          <p className="modal-desc">单据 <b>{order.code}</b>（{order.zoneName} · {order.sampleTreeCount} 株 / {order.fruitPointsCount} 点位）下发后，农户可在手机窄屏页面逐点位填报挂果数并拍照。</p>
          <label className="field">
            <span className="field-label">负责农户 *</span>
            <select className="input" value={farmerId} onChange={(e) => setFarmerId(e.target.value)}>
              {farmers.map((f) => <option key={f.id} value={f.id}>{f.name}（{f.title}）</option>)}
            </select>
          </label>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-outline" onClick={onClose}>取消</button>
          <button type="button" className="btn btn-primary" disabled={!farmerId || dispatch.isPending}
            onClick={() => dispatch.mutate(farmerId)}>
            {dispatch.isPending ? '下发中…' : '确认下发'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ================= 测产单列表 =================
const TABS = [
  { key: '', label: '全部' },
  { key: 'draft', label: '待下发' },
  { key: 'dispatched', label: '已下发' },
  { key: 'submitted', label: '待复核' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '已退回' },
];

export function OrdersPage() {
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const status = sp.get('status') || '';
  const plotId = sp.get('plotId') || '';
  const [q, setQ] = useState(sp.get('q') || '');
  const [dispatchFor, setDispatchFor] = useState<OrderListItem | null>(null);

  const plotsQ = useQuery({ queryKey: ['plots'], queryFn: () => apiFetch<PlotSummary[]>('/plots') });
  const statsQ = useQuery({ queryKey: ['overview-stats'], queryFn: () => apiFetch<OverviewStats>('/stats/overview') });
  const listQ = useQuery({
    queryKey: ['orders', 'list', status, plotId, sp.get('q') || ''],
    queryFn: () => {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (plotId) params.set('plotId', plotId);
      const qq = sp.get('q') || '';
      if (qq) params.set('q', qq);
      return apiFetch<OrderListItem[]>(`/orders?${params.toString()}`);
    },
  });

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp);
    if (v) next.set(k, v); else next.delete(k);
    setSp(next, { replace: true });
  };

  const counts = statsQ.data?.byStatus;
  const orders = listQ.data || [];

  return (
    <div className="page orders-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">测产单</h1>
          <p className="page-sub">每个采样分区一张测产单：指定采样株数与挂果点位数量，下发后由农户手机填报</p>
        </div>
      </div>

      <div className="card filter-bar">
        <div className="tab-bar" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={status === t.key}
              className={cx('tab-btn', status === t.key && 'tab-btn-active')}
              onClick={() => setParam('status', t.key)}>
              {t.label}
              {counts && t.key && <span className="tab-count">{counts[t.key as keyof OverviewStats['byStatus']]}</span>}
            </button>
          ))}
        </div>
        <div className="filter-controls">
          <select className="input input-sm" value={plotId} onChange={(e) => setParam('plotId', e.target.value)} aria-label="按地块筛选">
            <option value="">全部地块</option>
            {plotsQ.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input className="input input-sm" placeholder="搜索单号 / 分区 / 农户" value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') setParam('q', q); }}
            aria-label="搜索测产单" />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setParam('q', q)}>搜索</button>
        </div>
      </div>

      {listQ.isLoading ? <OrdersSkeleton /> : listQ.isError ? (
        <div className="card error-card">
          <h2>测产单列表加载失败</h2>
          <p>{(listQ.error as Error)?.message}</p>
          <button className="btn btn-primary" onClick={() => listQ.refetch()}>重新加载</button>
        </div>
      ) : orders.length === 0 ? (
        <div className="card empty-card"><p>没有符合条件的测产单。可到<a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>地块概览</a>进入分区编辑圈选分区。</p></div>
      ) : (
        <div className="order-list">
          {orders.map((o) => {
            const dl = devLevel(o.deviationPct);
            return (
              <div key={o.id} className="card order-row" role="link" tabIndex={0}
                onClick={() => navigate(`/orders/${o.id}`)}
                onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/orders/${o.id}`); }}>
                <div className="order-row-head">
                  <div className="order-code-line">
                    <span className="order-code">{o.code}</span>
                    <StatusBadge status={o.status} size="sm" />
                    {o.status === 'submitted' && Math.abs(o.deviationPct) > 15 && <span className="over-flag">偏差超限 {fmtDev(o.deviationPct)}</span>}
                  </div>
                  <span className="order-time">更新于 {fmtDateTime(o.updatedAt)}</span>
                </div>
                <div className="order-row-body">
                  <div className="order-loc">
                    <strong>{o.plotName}</strong>
                    <span>{o.zoneCode} · {o.zoneName}（{o.zoneVariety} · {o.zoneTreeAge}年 · {o.zoneAreaMu}亩）</span>
                  </div>
                  <div className="order-specs">
                    <span>采样 <b>{o.sampleTreeCount}</b> 株</span>
                    <span>点位 <b>{o.fruitPointsCount}</b> 个</span>
                    <span>农户 <b>{o.farmerName || '未分配'}</b></span>
                  </div>
                  <div className={cx('order-dev', o.status === 'draft' || o.status === 'dispatched' ? 'dev-pending' : `dev-${dl}`)}>
                    {o.status === 'draft' || o.status === 'dispatched' ? (
                      <span className="dev-na">尚未填报</span>
                    ) : (
                      <>
                        <span className="dev-value">{fmtDev(o.deviationPct)}</span>
                        <span className="dev-sub">均值 {o.avgPointFruits}/{o.benchmark}</span>
                      </>
                    )}
                  </div>
                  <div className="order-row-actions" onClick={(e) => e.stopPropagation()}>
                    {o.status === 'draft' && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setDispatchFor(o)}>下发</button>
                    )}
                    {(o.status === 'dispatched' || o.status === 'rejected') && (
                      <Link className="btn btn-outline btn-sm" to={`/m/${o.id}`} target="_blank">手机填报</Link>
                    )}
                    {o.status === 'submitted' && (
                      <Link className="btn btn-primary btn-sm" to="/review">去复核</Link>
                    )}
                    <Link className="btn btn-ghost btn-sm" to={`/orders/${o.id}`}>详情</Link>
                  </div>
                </div>
                {o.status === 'rejected' && o.rejectReason && (
                  <div className="order-reject-line">退回原因：{o.rejectReason}（{o.reviewedByName} · {fmtMinute(o.reviewedAt)}）</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {dispatchFor && <DispatchModal order={dispatchFor} onClose={() => setDispatchFor(null)} />}
    </div>
  );
}

// ================= 测产单详情 =================
export function OrderDetailPage() {
  const { orderId = '' } = useParams();
  const detailQ = useQuery({ queryKey: ['orders', 'detail', orderId], queryFn: () => apiFetch<OrderDetail>(`/orders/${orderId}`) });
  const operatorId = useOperatorId();
  const opsQ = useQuery({ queryKey: ['operators'], queryFn: () => apiFetch<Operator[]>('/operators') });
  const me = opsQ.data?.find((o) => o.id === operatorId);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  if (detailQ.isLoading) return <OrdersSkeleton />;
  if (detailQ.isError || !detailQ.data) {
    return (
      <div className="page">
        <div className="card error-card">
          <h2>测产单加载失败</h2>
          <p>{(detailQ.error as Error)?.message}</p>
          <Link className="btn btn-primary" to="/orders">返回测产单列表</Link>
        </div>
      </div>
    );
  }

  const { order, zone, plot, points, events } = detailQ.data;
  const dl = devLevel(order.deviationPct);

  return (
    <div className="page order-detail-page">
      <div className="detail-back">
        <Link to="/orders" className="back-link">← 测产单列表</Link>
        <span className="current-role-hint">当前身份：{me ? `${me.name}（${ROLE_LABEL[me.role]}）` : operatorId}</span>
      </div>

      <div className="card detail-hero">
        <div className="detail-hero-main">
          <div className="order-code-line">
            <h1>{order.code}</h1>
            <StatusBadge status={order.status} />
            {order.status === 'submitted' && Math.abs(order.deviationPct) > 15 && <span className="over-flag">偏差超过 ±15%</span>}
          </div>
          <p className="detail-loc">
            <Link to={`/plots/${order.plotId}/zones`}>{order.plotName}</Link>
            {' / '}{order.zoneCode} · {order.zoneName}
          </p>
          <div className="detail-meta-grid">
            <div><span>品种</span><b>{order.zoneVariety || zone?.variety}</b></div>
            <div><span>树龄 / 面积</span><b>{order.zoneTreeAge ?? zone?.treeAge} 年 · {order.zoneAreaMu ?? zone?.areaMu} 亩</b></div>
            <div><span>采样株数</span><b>{order.sampleTreeCount} 株</b></div>
            <div><span>挂果点位</span><b>{order.fruitPointsCount} 个</b></div>
            <div><span>负责农户</span><b>{order.farmerName || '未分配'}</b></div>
            <div><span>建档人 / 时间</span><b>{order.createdByName} · {fmtMinute(order.createdAt)}</b></div>
          </div>
        </div>
        <div className="detail-actions">
          {order.status === 'draft' && <button type="button" className="btn btn-primary" onClick={() => setDispatchOpen(true)}>下发测产单</button>}
          {(order.status === 'dispatched' || order.status === 'rejected') && (
            <Link className="btn btn-primary" to={`/m/${order.id}`} target="_blank">打开农户手机填报页 ↗</Link>
          )}
          {order.status === 'submitted' && <Link className="btn btn-primary" to={`/review?order=${order.id}`}>前往复核台</Link>}
          {order.status === 'approved' && <span className="detail-done">✓ 已复核通过</span>}
          {order.status === 'rejected' && <Link className="btn btn-danger" to={`/m/${order.id}`} target="_blank">农户重新填报 ↗</Link>}
        </div>
      </div>

      {points.length > 0 && (
        <section className="card deviation-card">
          <div className={cx('deviation-panel', `dev-panel-${dl}`)}>
            <div className="dev-big">
              <span className="dev-big-label">分区实测偏差（相对基准 {order.benchmark} 个/点位）</span>
              <strong className={cx('dev-value', `dev-${dl}`)}>{fmtDev(order.deviationPct)}</strong>
            </div>
            <div className="dev-stats">
              <div><span>挂果总数</span><b>{order.totalFruits} 个</b></div>
              <div><span>平均每点位</span><b>{order.avgPointFruits} 个</b></div>
              <div><span>基准均值</span><b>{order.benchmark} 个</b></div>
              <div><span>阈值</span><b>±15%</b></div>
            </div>
            <div className="dev-threshold-bar" aria-hidden>
              <div className="dev-bar-track">
                <div className="dev-bar-mid" />
                <div className={cx('dev-bar-marker', `dev-marker-${dl}`)} style={{ left: `${Math.max(2, Math.min(98, 50 + order.deviationPct / 0.6))}%` }} />
              </div>
              <div className="dev-bar-labels"><span>-30%</span><span>-15%</span><span>0</span><span>+15%</span><span>+30%</span></div>
            </div>
          </div>
        </section>
      )}

      {order.status === 'rejected' && order.rejectReason && (
        <section className="card reject-card">
          <h2>退回原因</h2>
          <p>{order.rejectReason}</p>
          <span className="reject-meta">退回人：{order.reviewedByName} · {fmtDateTime(order.reviewedAt)}</span>
        </section>
      )}

      <section className="card points-card">
        <div className="section-head">
          <h2>点位填报与拍照留证（{points.length}/{order.fruitPointsCount}）</h2>
        </div>
        {points.length === 0 ? (
          <div className="empty-text">单据尚未填报，农户提交后在此展示每个点位的挂果数与照片。</div>
        ) : (
          <div className="points-grid">
            {points.map((p) => (
              <div className="point-card-read" key={p.id}>
                <div className="point-card-head">
                  <span className="point-index">点位 {p.pointIndex}</span>
                  <span className="point-tree">第 {p.treeNo} 株</span>
                </div>
                <div className="point-count"><b>{p.fruitCount}</b><span>个挂果</span></div>
                {p.photoUrl ? (
                  <LazyImage src={p.photoUrl} alt={`点位 ${p.pointIndex} 采样照片`} className="point-photo"
                    onClick={() => setLightbox(p.photoUrl!)} />
                ) : <div className="point-photo point-photo-none">无照片</div>}
                <div className="point-recorder">{p.recordedByName} · {fmtMinute(p.createdAt)}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card events-card">
        <div className="section-head"><h2>状态变更流水</h2><span className="section-hint">每条记录均含操作人与时间</span></div>
        <Timeline events={events} />
        <p className="idempotent-note">🔒 提交接口携带幂等键，网络重试或重复提交只会落一条记录。</p>
      </section>

      {dispatchOpen && <DispatchModal order={order} onClose={() => setDispatchOpen(false)} />}
      {lightbox && <Lightbox src={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}

// ================= 农户手机窄屏填报页 =================
interface PForm {
  pointIndex: number;
  treeNo: number;
  count: string;
  photoUrl: string | null;
  photoDataUrl: string | null;
}

export function FarmerFillPage() {
  const { orderId = '' } = useParams();
  const detailQ = useQuery({ queryKey: ['orders', 'detail', orderId], queryFn: () => apiFetch<OrderDetail>(`/orders/${orderId}`) });
  const operatorsQ = useQuery({ queryKey: ['operators'], queryFn: () => apiFetch<Operator[]>('/operators') });
  const [farmerId, setFarmerId] = useState('');
  const [forms, setForms] = useState<PForm[]>([]);
  const [initializedFor, setInitializedFor] = useState('');
  const [activePhotoIdx, setActivePhotoIdx] = useState<number | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [done, setDone] = useState<{ totalFruits: number; avgPointFruits: number; deviationPct: number; duplicate?: boolean } | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const idemRef = useRef('');
  if (!idemRef.current) idemRef.current = newIdempotencyKey();

  const data = detailQ.data;
  const order = data?.order;

  useEffect(() => {
    if (!data || initializedFor === data.order.id) return;
    setInitializedFor(data.order.id);
    const n = data.order.fruitPointsCount;
    const existing = new Map(data.points.map((p) => [p.pointIndex, p]));
    setForms(Array.from({ length: n }, (_, i) => {
      const idx = i + 1;
      const p = existing.get(idx);
      return {
        pointIndex: idx,
        treeNo: p?.treeNo ?? ((i % data.order.sampleTreeCount) + 1),
        count: p ? String(p.fruitCount) : '',
        photoUrl: p?.photoUrl || null,
        photoDataUrl: null,
      };
    }));
    const fid = data.order.farmerId || FARMER_IDS[0];
    setFarmerId(fid);
    setOperatorId(fid);
    setDone(null);
    setSubmitError('');
  }, [data, initializedFor]);

  const onPickFile = (idx: number) => { setActivePhotoIdx(idx); fileRef.current?.click(); };

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || activePhotoIdx == null) return;
    setCompressing(true);
    try {
      const dataUrl = await compressImage(file);
      setForms((fs) => fs.map((f) => (f.pointIndex === activePhotoIdx ? { ...f, photoDataUrl: dataUrl } : f)));
    } catch {
      toast.error('照片处理失败，请换一张重试');
    } finally {
      setCompressing(false);
      setActivePhotoIdx(null);
    }
  };

  const setCount = (idx: number, v: string) => {
    if (!/^\d*$/.test(v)) return;
    setForms((fs) => fs.map((f) => (f.pointIndex === idx ? { ...f, count: v } : f)));
  };
  const bumpCount = (idx: number, delta: number) => {
    setForms((fs) => fs.map((f) => {
      if (f.pointIndex !== idx) return f;
      const cur = f.count === '' ? 0 : Number(f.count);
      return { ...f, count: String(Math.max(0, cur + delta)) };
    }));
  };

  const completed = forms.filter((f) => f.count.trim() !== '' && Number.isInteger(Number(f.count)) && Number(f.count) >= 0 && (f.photoDataUrl || f.photoUrl)).length;
  const allReady = forms.length > 0 && completed === forms.length;

  const submit = useMutation({
    mutationFn: () => apiFetch(`/orders/${orderId}/submit`, {
      method: 'POST',
      idempotencyKey: idemRef.current,
      body: {
        points: forms.map((f) => ({
          pointIndex: f.pointIndex,
          treeNo: f.treeNo,
          fruitCount: Number(f.count),
          ...(f.photoDataUrl ? { photoDataUrl: f.photoDataUrl } : f.photoUrl ? { photoUrl: f.photoUrl } : {}),
        })),
      },
    }),
    onSuccess: (resp: { totalFruits: number; avgPointFruits: number; deviationPct: number; duplicate?: boolean }) => {
      setDone(resp);
      setSubmitError('');
      toast.success(resp.duplicate ? '检测到重复提交，服务端只保留了一条记录' : '提交成功，单据已进入待复核');
      void detailQ.refetch();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onError: (e: Error) => {
      setSubmitError(e.message);
      toast.error(e.message);
    },
  });

  if (detailQ.isLoading) return <MobileSkeleton />;
  if (detailQ.isError || !data || !order) {
    return (
      <div className="m-page">
        <div className="m-error">
          <h2>单据加载失败</h2>
          <p>{(detailQ.error as Error)?.message || '请确认网络与本地服务'}</p>
          <button className="btn btn-primary" onClick={() => detailQ.refetch()}>重新加载</button>
        </div>
      </div>
    );
  }

  const farmer = operatorsQ.data?.find((o) => o.id === farmerId);
  const readonly = order.status === 'submitted' || order.status === 'approved';

  // ---------- 提交成功页 ----------
  if (done) {
    return (
      <div className="m-page">
        <div className="m-success">
          <div className="m-success-check">✓</div>
          <h1>提交成功</h1>
          <p>测产单 <b>{order.code}</b> 已{done.duplicate ? '（重复请求已幂等去重）' : ''}进入主管复核队列</p>
          <div className="m-success-stats">
            <div><span>挂果总数</span><b>{done.totalFruits}</b></div>
            <div><span>平均/点位</span><b>{done.avgPointFruits}</b></div>
            <div><span>偏差</span><b className={devLevel(Math.abs(done.deviationPct)) === 'over' ? 'dev-over' : 'dev-ok'}>{fmtDev(done.deviationPct)}</b></div>
          </div>
          <p className="m-idem-hint">🔒 本次提交使用幂等键 {idemRef.current.slice(0, 8)}…，网络重试或重复点击不会产生重复单据。</p>
          <Link className="btn btn-primary btn-block" to="/">返回协作台首页</Link>
        </div>
      </div>
    );
  }

  // ---------- 只读：已提交 / 已通过 ----------
  if (readonly) {
    return (
      <div className="m-page">
        <MobileHeader code={order.code} farmerId={farmerId} farmers={operatorsQ.data?.filter((o) => o.role === 'farmer') || []} onChangeFarmer={setFarmerId} />
        <div className="m-hero">
          <div className="m-hero-row"><h1>{order.zoneName}</h1><StatusBadge status={order.status} /></div>
          <p>{order.plotName} · {order.zoneCode} · {order.zoneVariety} · {order.fruitPointsCount} 点位</p>
          {order.status === 'approved' && <div className="m-banner m-banner-ok">✓ 主管已复核通过{order.reviewedByName ? `（${order.reviewedByName} · ${fmtDateTime(order.reviewedAt)}）` : ''}</div>}
          {order.status === 'submitted' && <div className="m-banner m-banner-wait">⏳ 已提交，等待主管复核（{order.submittedAt ? fmtDateTime(order.submittedAt) : ''}）</div>}
          <div className="m-summary-row">
            <div><span>挂果总数</span><b>{order.totalFruits}</b></div>
            <div><span>平均/点位</span><b>{order.avgPointFruits}</b></div>
            <div><span>偏差</span><b className={cx('dev-value', `dev-${devLevel(order.deviationPct)}`)}>{fmtDev(order.deviationPct)}</b></div>
          </div>
        </div>
        <div className="m-points-read">
          {data.points.map((p) => (
            <div className="m-point-read-card" key={p.id}>
              <div className="m-point-read-head"><b>点位 {p.pointIndex}</b><span>第 {p.treeNo} 株 · 挂果 {p.fruitCount} 个</span></div>
              {p.photoUrl && <LazyImage src={p.photoUrl} alt={`点位 ${p.pointIndex} 照片`} className="m-photo-read" onClick={() => setLightbox(p.photoUrl!)} />}
            </div>
          ))}
        </div>
        {lightbox && <Lightbox src={lightbox} onClose={() => setLightbox(null)} />}
      </div>
    );
  }

  // ---------- 草稿（未下发） ----------
  if (order.status === 'draft') {
    return (
      <div className="m-page">
        <MobileHeader code={order.code} farmerId={farmerId} farmers={operatorsQ.data?.filter((o) => o.role === 'farmer') || []} onChangeFarmer={setFarmerId} />
        <div className="m-error">
          <h2>测产单尚未下发</h2>
          <p>{order.code} 还在技术员处待下发，请等待下发后再填报。</p>
          <Link className="btn btn-outline btn-block" to="/">返回首页</Link>
        </div>
      </div>
    );
  }

  // ---------- 填报：已下发 / 已退回 ----------
  return (
    <div className="m-page m-fill-page">
      <MobileHeader code={order.code} farmerId={farmerId} farmers={operatorsQ.data?.filter((o) => o.role === 'farmer') || []} onChangeFarmer={(id) => { setFarmerId(id); setOperatorId(id); }} />

      <div className="m-hero">
        <div className="m-hero-row"><h1>{order.zoneName}</h1><StatusBadge status={order.status} /></div>
        <p>{order.plotName} · {order.zoneCode} · {order.zoneVariety}（{order.zoneTreeAge}年 · {order.zoneAreaMu}亩）</p>
        <div className="m-spec-line">指定采样 <b>{order.sampleTreeCount}</b> 株 · 挂果点位 <b>{order.fruitPointsCount}</b> 个 · 基准 {order.benchmark} 个/点位</div>
        {order.status === 'rejected' && order.rejectReason && (
          <div className="m-banner m-banner-reject">
            <strong>单据被退回，请按原因重新填报：</strong>
            <p>{order.rejectReason}</p>
            <em>退回人 {order.reviewedByName} · {fmtDateTime(order.reviewedAt)}</em>
          </div>
        )}
      </div>

      <div className="m-point-list">
        {forms.map((f) => {
          const photo = f.photoDataUrl || f.photoUrl;
          const doneOne = f.count.trim() !== '' && Number(f.count) >= 0 && !!photo;
          return (
            <section className={cx('point-card', doneOne && 'point-card-done')} key={f.pointIndex}>
              <div className="point-card-head">
                <span className="point-index">点位 {f.pointIndex}</span>
                <span className="point-tree">第 {f.treeNo} 株</span>
                <span className={cx('point-check', doneOne && 'point-check-on')}>{doneOne ? '✓ 已完成' : '待填写'}</span>
              </div>
              <div className="point-card-body">
                <div className="stepper">
                  <button type="button" className="step-btn" onClick={() => bumpCount(f.pointIndex, -1)} aria-label="减少挂果数">−</button>
                  <input className="step-input" inputMode="numeric" value={f.count} placeholder="0"
                    onChange={(e) => setCount(f.pointIndex, e.target.value)} aria-label={`点位 ${f.pointIndex} 挂果数`} />
                  <button type="button" className="step-btn" onClick={() => bumpCount(f.pointIndex, 1)} aria-label="增加挂果数">＋</button>
                  <span className="step-unit">个挂果</span>
                </div>
                <button type="button" className={cx('photo-slot', photo && 'photo-slot-filled')} onClick={() => onPickFile(f.pointIndex)}>
                  {photo ? (
                    <img src={photo} alt={`点位 ${f.pointIndex} 拍照留证`} />
                  ) : (
                    <span className="photo-slot-placeholder">
                      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 8h3l2-2h6l2 2h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                      {compressing && activePhotoIdx === f.pointIndex ? '处理中…' : '拍照 / 上传'}
                    </span>
                  )}
                  {photo && <span className="photo-retake">重新拍摄</span>}
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {submitError && <div className="m-submit-error" role="alert">{submitError}</div>}

      <div className="m-submit-bar">
        <div className="m-progress-info">
          <div className="m-progress-track"><div className="m-progress-fill" style={{ width: `${(completed / Math.max(1, forms.length)) * 100}%` }} /></div>
          <span>已完成 {completed}/{forms.length} 个点位{farmer ? ` · ${farmer.name} 填报` : ''}</span>
        </div>
        <button type="button" className="btn btn-primary btn-block btn-lg"
          disabled={!allReady || submit.isPending}
          onClick={() => {
            setSubmitError('');
            if (!allReady) { setSubmitError('请完成每个点位的挂果数填写与拍照留证'); return; }
            submit.mutate();
          }}>
          {submit.isPending ? '提交中（失败会自动重试）…' : '提交测产单（幂等防重）'}
        </button>
      </div>

      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden-file" onChange={onFileChange} />
    </div>
  );
}

function MobileHeader({ code, farmerId, farmers, onChangeFarmer }: {
  code: string; farmerId: string; farmers: Operator[]; onChangeFarmer: (id: string) => void;
}) {
  return (
    <header className="m-topbar">
      <div className="m-brand">🌳 果园测产 · 农户填报</div>
      <select className="select select-sm m-farmer-select" value={farmerId} onChange={(e) => onChangeFarmer(e.target.value)} aria-label="选择农户身份">
        {farmers.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <div className="m-code">{code}</div>
    </header>
  );
}
