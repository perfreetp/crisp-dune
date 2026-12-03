import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { recordPerfSample } from '../lib/perf';
import { toast } from '../lib/toast';
import { cx, fmtMinute } from '../lib/format';
import type { OverviewStats, PlotSummary } from '../lib/types';
import { LazyImage } from '../components/LazyImage';
import { OverviewSkeleton } from '../components/Skeleton';
import { StatusBadge } from '../components/StatusBadge';

const PIPELINE = [
  { key: 'plot', label: '地块建档' },
  { key: 'zone', label: '地图切分' },
  { key: 'dispatch', label: '测产下发' },
  { key: 'fill', label: '点位填报' },
  { key: 'review', label: '主管复核' },
];

function NewPlotModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', address: '', variety: '赣南脐橙', treeAge: 6, areaMu: 20 });
  const create = useMutation({
    mutationFn: () => apiFetch<{ id: string }>('/plots', { method: 'POST', body: form }),
    onSuccess: (p) => {
      toast.success('地块已建档，请在地图上圈出边界并切分采样分区');
      qc.invalidateQueries({ queryKey: ['plots'] });
      qc.invalidateQueries({ queryKey: ['overview-stats'] });
      navigate(`/plots/${p.id}/zones`);
    },
    onError: (e: Error) => toast.error(e.message || '建档失败'),
  });
  const set = (k: string, v: string | number) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="新建地块">
        <div className="modal-head">
          <h2>新建地块建档</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">✕</button>
        </div>
        <div className="modal-body form-grid">
          <label className="field field-full">
            <span className="field-label">地块名称 *</span>
            <input className="input" value={form.name} placeholder="例如：东坡脐橙园"
              onChange={(e) => set('name', e.target.value)} autoFocus />
          </label>
          <label className="field field-full">
            <span className="field-label">位置 / 地址</span>
            <input className="input" value={form.address} placeholder="省 / 县 / 村"
              onChange={(e) => set('address', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">主栽品种</span>
            <input className="input" list="variety-list" value={form.variety}
              onChange={(e) => set('variety', e.target.value)} />
            <datalist id="variety-list">
              {['赣南脐橙', '纽荷尔脐橙', '南丰蜜橘', '红富士苹果', '沃柑', '砂糖橘', '阳光玫瑰葡萄'].map((v) => <option key={v} value={v} />)}
            </datalist>
          </label>
          <label className="field">
            <span className="field-label">树龄（年）</span>
            <input className="input" type="number" min={0} max={60} value={form.treeAge}
              onChange={(e) => set('treeAge', Number(e.target.value))} />
          </label>
          <label className="field field-full">
            <span className="field-label">面积（亩）</span>
            <input className="input" type="number" min={0} step={0.1} value={form.areaMu}
              onChange={(e) => set('areaMu', Number(e.target.value))} />
          </label>
          <p className="field-hint field-full">建档后进入分区编辑：在地图上圈出地块边界，再切分若干采样分区，每个分区自动生成一张测产单。</p>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-outline" onClick={onClose}>取消</button>
          <button type="button" className="btn btn-primary" disabled={!form.name.trim() || create.isPending}
            onClick={() => create.mutate()}>
            {create.isPending ? '提交中…' : '创建并去圈地'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const [showNew, setShowNew] = useState(false);
  const plotsQ = useQuery({ queryKey: ['plots'], queryFn: () => apiFetch<PlotSummary[]>('/plots') });
  const statsQ = useQuery({ queryKey: ['overview-stats'], queryFn: () => apiFetch<OverviewStats>('/stats/overview') });

  // 首屏概览挂载后采集 FCP（性能面板读取）
  useEffect(() => {
    const t = setTimeout(() => recordPerfSample(), 60);
    return () => clearTimeout(t);
  }, []);

  if (plotsQ.isLoading || statsQ.isLoading) return <OverviewSkeleton />;
  if (plotsQ.isError || statsQ.isError) {
    return (
      <div className="page">
        <div className="card error-card">
          <h2>概览数据加载失败</h2>
          <p>{(plotsQ.error as Error)?.message || (statsQ.error as Error)?.message || '本地接口服务不可用'}</p>
          <button className="btn btn-primary" onClick={() => { plotsQ.refetch(); statsQ.refetch(); }}>重新加载</button>
        </div>
      </div>
    );
  }

  const plots = plotsQ.data || [];
  const stats = statsQ.data!;
  const statusCount = stats.byStatus;

  return (
    <div className="page overview-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">地块概览</h1>
          <p className="page-sub">地块建档 → 地图圈选切分 → 测产单下发 → 农户点位填报拍照 → 主管复核退回，全链路协作</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowNew(true)}>＋ 新建地块</button>
      </div>

      <section className="stat-grid" aria-label="关键指标">
        <div className="card stat-card">
          <span className="stat-icon stat-icon-green">🗺️</span>
          <div className="stat-text"><strong>{stats.plotCount}</strong><span>建档地块 · {stats.totalAreaMu} 亩</span></div>
        </div>
        <div className="card stat-card">
          <span className="stat-icon stat-icon-teal">✂️</span>
          <div className="stat-text"><strong>{stats.zoneCount}</strong><span>采样分区</span></div>
        </div>
        <div className="card stat-card">
          <span className="stat-icon stat-icon-blue">📋</span>
          <div className="stat-text"><strong>{stats.orderCount}</strong><span>测产单总数</span></div>
        </div>
        <div className={cx('card stat-card', stats.overThresholdPending > 0 && 'stat-alert')}>
          <span className="stat-icon stat-icon-amber">🔍</span>
          <div className="stat-text">
            <strong>{stats.pendingReview}</strong>
            <span>待复核{stats.overThresholdPending > 0 ? ` · ${stats.overThresholdPending} 单偏差超 15%` : ''}</span>
          </div>
          <Link to="/review" className="stat-link">去复核 →</Link>
        </div>
      </section>

      <section className="card pipeline-card" aria-label="协作闭环">
        <div className="pipeline">
          {PIPELINE.map((step, i) => {
            const value = step.key === 'plot' ? stats.plotCount
              : step.key === 'zone' ? stats.zoneCount
              : step.key === 'dispatch' ? statusCount.dispatched
              : step.key === 'fill' ? statusCount.submitted + statusCount.approved + statusCount.rejected
              : statusCount.submitted;
            return (
              <div className="pipeline-step" key={step.key}>
                <span className="pipeline-dot">{i + 1}</span>
                <div><strong>{step.label}</strong><em>{value} {step.key === 'plot' ? '个' : step.key === 'zone' ? '个' : '单'}</em></div>
                {i < PIPELINE.length - 1 && <span className="pipeline-arrow">→</span>}
              </div>
            );
          })}
        </div>
        <div className="pipeline-status">
          {(['draft', 'dispatched', 'submitted', 'approved', 'rejected'] as const).map((s) => (
            <Link key={s} to={s === 'submitted' ? '/review' : `/orders?status=${s}`} className="pipeline-status-item">
              <StatusBadge status={s} size="sm" /> <b>{statusCount[s]}</b>
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="地块列表">
        <div className="section-head">
          <h2>我的地块</h2>
          <span className="section-hint">缩略图与照片均按需懒加载</span>
        </div>
        <div className="plot-grid">
          {plots.map((p) => (
            <article className="card plot-card" key={p.id}>
              <Link to={`/plots/${p.id}/zones`} className="plot-thumb-link" aria-label={`进入 ${p.name} 分区编辑`}>
                <LazyImage src={p.thumbnailUrl} alt={`${p.name} 地块与分区缩略图`} className="plot-thumb" />
                {p.overThresholdPending > 0 && <span className="thumb-alert">{p.overThresholdPending} 单偏差超限</span>}
              </Link>
              <div className="plot-card-body">
                <div className="plot-title-row">
                  <h3><Link to={`/plots/${p.id}/zones`}>{p.name}</Link></h3>
                  <span className="plot-code">{p.code}</span>
                </div>
                <p className="plot-address">📍 {p.address || '地址未填写'}</p>
                <div className="plot-tags">
                  <span className="tag">{p.variety}</span>
                  <span className="tag">树龄 {p.treeAge} 年</span>
                  <span className="tag tag-strong">{p.areaMu} 亩</span>
                  <span className="tag">{p.zoneCount} 分区</span>
                </div>
                <div className="plot-order-row">
                  {(['draft', 'dispatched', 'submitted', 'approved', 'rejected'] as const).map((s) => (
                    <span key={s} className="plot-order-count" title={s}>
                      <StatusBadge status={s} size="sm" /> <b>{p.orderByStatus[s]}</b>
                    </span>
                  ))}
                </div>
                <div className="plot-card-foot">
                  <span className="plot-updated">建档 {fmtMinute(p.createdAt)} · {p.createdByName}</span>
                  <div className="plot-actions">
                    <Link className="btn btn-primary btn-sm" to={`/plots/${p.id}/zones`}>圈划分区</Link>
                    <Link className="btn btn-outline btn-sm" to={`/orders?plotId=${p.id}`}>测产单</Link>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {showNew && <NewPlotModal onClose={() => setShowNew(false)} />}
    </div>
  );
}
