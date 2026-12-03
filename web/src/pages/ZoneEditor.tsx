import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { apiFetch } from '../lib/api';
import { toast } from '../lib/toast';
import { cx, VARIETY_SUGGESTIONS } from '../lib/format';
import { PERF_MODE } from '../lib/perf';
import { areaMuByRatio } from '../lib/geo';
import type { MapData, Zone, ZoneMapItem, OrderDetail } from '../lib/types';
import { MapView } from '../components/MapView';
import { StatusBadge } from '../components/StatusBadge';
import { ZoneEditorSkeleton } from '../components/Skeleton';

const PAGE_SIZE = 20;

// ---------------- 分区标注 / 测产规格表单 ----------------
function ZoneForm({ zone, plot }: { zone: ZoneMapItem; plot: MapData['plot'] }) {
  const qc = useQueryClient();
  const orderQ = useQuery({
    queryKey: ['orders', 'detail', zone.orderId],
    queryFn: () => apiFetch<OrderDetail>(`/orders/${zone.orderId}`),
    enabled: !!zone.orderId,
  });
  const order = orderQ.data?.order;
  const specLocked = order && order.status !== 'draft';

  const [form, setForm] = useState({
    code: zone.code, name: zone.name, variety: zone.variety || plot.variety || '',
    treeAge: zone.treeAge ?? plot.treeAge ?? 0, areaMu: zone.areaMu ?? 0,
    benchmark: zone.benchmark ?? 14,
    sampleTreeCount: order?.sampleTreeCount ?? 6,
    fruitPointsCount: order?.fruitPointsCount ?? 16,
  });
  useEffect(() => {
    setForm({
      code: zone.code, name: zone.name, variety: zone.variety || plot.variety || '',
      treeAge: zone.treeAge ?? plot.treeAge ?? 0, areaMu: zone.areaMu ?? 0,
      benchmark: zone.benchmark ?? 14,
      sampleTreeCount: order?.sampleTreeCount ?? 6,
      fruitPointsCount: order?.fruitPointsCount ?? 16,
    });
  }, [zone.id, zone.code, zone.name, zone.variety, zone.treeAge, zone.areaMu, zone.benchmark, plot]);

  const save = useMutation({
    mutationFn: () => apiFetch(`/zones/${zone.id}`, {
      method: 'PATCH',
      body: {
        code: form.code, name: form.name, variety: form.variety,
        treeAge: Number(form.treeAge), areaMu: Number(form.areaMu), benchmark: Number(form.benchmark),
        ...(specLocked ? {} : { sampleTreeCount: Number(form.sampleTreeCount), fruitPointsCount: Number(form.fruitPointsCount) }),
      },
    }),
    onSuccess: () => {
      toast.success(`分区 ${form.code} 标注已保存`);
      qc.invalidateQueries({ queryKey: ['plot-map'] });
      qc.invalidateQueries({ queryKey: ['zones-page'] });
      qc.invalidateQueries({ queryKey: ['zones-legacy'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const set = (k: keyof typeof form, v: string | number) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="zone-form">
      <div className="zone-form-title">
        <span className="zone-color-dot" style={{ background: zoneColor(zone.sortNo) }} />
        <h3>分区标注</h3>
        {zone.orderStatus && <StatusBadge status={zone.orderStatus} size="sm" />}
      </div>
      <div className="form-grid">
        <label className="field">
          <span className="field-label">分区编号</span>
          <input className="input" value={form.code} onChange={(e) => set('code', e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">分区名称</span>
          <input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className="field field-full">
          <span className="field-label">品种</span>
          <input className="input" list="zone-variety-list" value={form.variety} onChange={(e) => set('variety', e.target.value)} />
          <datalist id="zone-variety-list">{VARIETY_SUGGESTIONS.map((v) => <option key={v} value={v} />)}</datalist>
        </label>
        <label className="field">
          <span className="field-label">树龄（年）</span>
          <input className="input" type="number" min={0} max={60} value={form.treeAge} onChange={(e) => set('treeAge', Number(e.target.value))} />
        </label>
        <label className="field">
          <span className="field-label">面积（亩）</span>
          <input className="input" type="number" min={0} step={0.1} value={form.areaMu} onChange={(e) => set('areaMu', Number(e.target.value))} />
        </label>
        <label className="field">
          <span className="field-label">基准单点挂果数</span>
          <input className="input" type="number" min={1} value={form.benchmark} onChange={(e) => set('benchmark', Number(e.target.value))} />
        </label>
        <label className="field">
          <span className="field-label">采样株数 {specLocked && '（单据已下发，锁定）'}</span>
          <input className="input" type="number" min={1} max={30} disabled={specLocked}
            value={form.sampleTreeCount} onChange={(e) => set('sampleTreeCount', Number(e.target.value))} />
        </label>
        <label className="field">
          <span className="field-label">挂果点位数量 {specLocked && '（锁定）'}</span>
          <input className="input" type="number" min={1} max={60} disabled={specLocked}
            value={form.fruitPointsCount} onChange={(e) => set('fruitPointsCount', Number(e.target.value))} />
        </label>
      </div>
      <div className="zone-form-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? '保存中…' : '保存标注'}
        </button>
        {zone.orderId && (
          <Link className="btn btn-outline btn-sm" to={`/orders/${zone.orderId}`}>查看测产单</Link>
        )}
        {zone.orderId && (
          <Link className="btn btn-ghost btn-sm" to={`/m/${zone.orderId}`} target="_blank">手机填报页 ↗</Link>
        )}
      </div>
      {orderQ.isLoading && <p className="field-hint">读取测产单规格…</p>}
    </div>
  );
}

function zoneColor(sortNo: number): string {
  const palette = ['#d97706', '#059669', '#2563eb', '#dc2626', '#7c3aed', '#db2777', '#0d9488', '#ea580c', '#4f46e5', '#65a30d', '#0891b2', '#c026d3'];
  return palette[(sortNo - 1) % palette.length];
}

// ---------------- 分区列表（>40 虚拟滚动 + 每页 20 分页） ----------------
function ZoneRow({ z, selected, onSelect }: { z: Zone; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" className={cx('zone-row', selected && 'zone-row-active')} onClick={onSelect}>
      <span className="zone-color-dot" style={{ background: zoneColor(z.sortNo) }} />
      <span className="zone-row-main">
        <span className="zone-row-title">
          <b>{z.code}</b>
          <span>{z.name}</span>
        </span>
        <span className="zone-row-meta">{z.variety} · {z.treeAge}年 · {z.areaMu}亩</span>
      </span>
      <span className="zone-row-right">
        {z.order && <StatusBadge status={z.order.status} size="sm" />}
        {z.order?.status === 'submitted' && (
          <span className={cx('zone-dev', Math.abs(z.order.deviationPct) > 15 ? 'dev-over' : 'dev-ok')}>
            {z.order.deviationPct > 0 ? '+' : ''}{z.order.deviationPct}%
          </span>
        )}
      </span>
    </button>
  );
}

function ZoneList({
  plotId, selectedId, onSelect, q, onQChange,
}: { plotId: string; selectedId: string | null; onSelect: (id: string) => void; q: string; onQChange: (v: string) => void }) {
  const optimized = PERF_MODE === 'optimized';
  const infinite = useInfiniteQuery({
    queryKey: ['zones-page', plotId],
    enabled: optimized,
    queryFn: ({ pageParam }) => apiFetch<{ items: Zone[]; total: number; hasMore: boolean; page: number }>(
      `/plots/${plotId}/zones?page=${pageParam}&pageSize=${PAGE_SIZE}`,
    ),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });
  const legacy = useQuery({
    queryKey: ['zones-legacy', plotId],
    enabled: !optimized,
    queryFn: () => apiFetch<{ items: Zone[]; total: number }>(`/plots/${plotId}/zones?page=1&pageSize=200`),
  });

  const allItems: Zone[] = optimized
    ? (infinite.data?.pages.flatMap((p) => p.items) || [])
    : (legacy.data?.items || []);
  const total: number = optimized ? (infinite.data?.pages[0]?.total ?? 0) : (legacy.data?.total ?? 0);

  const items = useMemo(() => {
    const kw = q.trim().toLowerCase();
    if (!kw) return allItems;
    return allItems.filter((z) => [z.name, z.code, z.variety].some((s) => (s || '').toLowerCase().includes(kw)));
  }, [allItems, q]);

  const virtualize = optimized && total > 40;
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 82,
    overscan: 6,
  });

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 260 && infinite.hasNextPage && !infinite.isFetchingNextPage) {
      void infinite.fetchNextPage();
    }
  };

  const loading = optimized ? infinite.isLoading : legacy.isLoading;

  return (
    <div className="zone-list-card">
      <div className="zone-list-head">
        <h3>采样分区列表</h3>
        <span className="zone-list-count">{total} 个</span>
      </div>
      <div className="zone-search">
        <span className="zone-search-icon" aria-hidden>🔍</span>
        <input
          className="input input-sm"
          placeholder="搜索编号 / 名称 / 品种"
          value={q}
          onChange={(e) => onQChange(e.target.value)}
          aria-label="搜索分区"
        />
        {q && <button type="button" className="search-clear" onClick={() => onQChange('')} aria-label="清除搜索">✕</button>}
      </div>
      {loading ? (
        <div className="zone-list-loading">分区加载中…</div>
      ) : items.length === 0 ? (
        <div className="empty-text">没有匹配的分区，可在地图上圈选或自动切分</div>
      ) : virtualize ? (
        <>
          <div ref={scrollRef} className="zone-list-scroll zone-virtual-scroll" onScroll={onScroll}>
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
              {virtualizer.getVirtualItems().map((vi) => {
                const z = items[vi.index];
                return (
                  <div key={z.id} ref={virtualizer.measureElement} data-index={vi.index}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${vi.start}px)` }}>
                    <ZoneRow z={z} selected={z.id === selectedId} onSelect={() => onSelect(z.id)} />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="zone-list-foot">
            <span>虚拟滚动 · 每页 {PAGE_SIZE} 条分页拉取 · 已加载 {items.length}/{total}</span>
            {infinite.hasNextPage && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void infinite.fetchNextPage()} disabled={infinite.isFetchingNextPage}>
                {infinite.isFetchingNextPage ? '加载中…' : '加载下一页 20 条'}
              </button>
            )}
            {!infinite.hasNextPage && <span className="zone-all-loaded">已全部加载</span>}
          </div>
        </>
      ) : (
        <div ref={scrollRef} className="zone-list-scroll zone-plain-scroll" onScroll={onScroll}>
          {items.map((z) => (
            <ZoneRow key={z.id} z={z} selected={z.id === selectedId} onSelect={() => onSelect(z.id)} />
          ))}
          {!optimized && <div className="legacy-note">优化前配置：单页拉取全部 {total} 条并全量渲染（未启用虚拟滚动）</div>}
        </div>
      )}
    </div>
  );
}

// ---------------- 页面：地图编辑 + 侧栏 ----------------
export default function ZoneEditorPage() {
  const { plotId = '' } = useParams();
  const qc = useQueryClient();
  const mapQ = useQuery({
    queryKey: ['plot-map', plotId],
    queryFn: () => apiFetch<MapData>(`/plots/${plotId}/map`),
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<'none' | 'zone' | 'plot'>('none');
  const [q, setQ] = useState('');
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitForm, setSplitForm] = useState({ cols: 6, rows: 4, variety: '' });

  const map = mapQ.data;
  const selectedZone = useMemo(
    () => map?.zones.find((z) => z.id === selectedId) || null,
    [map, selectedId],
  );

  // 默认选中第一个分区
  useEffect(() => {
    if (!selectedId && map?.zones?.length) setSelectedId(map.zones[0].id);
  }, [map, selectedId]);

  const createZone = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch<{ zoneId: string }>(`/plots/${plotId}/zones`, { method: 'POST', body }),
    onSuccess: (data) => {
      toast.success('分区已圈定并生成测产单，请在右侧补全品种、树龄、亩数与采样规格');
      qc.invalidateQueries({ queryKey: ['plot-map'] });
      qc.invalidateQueries({ queryKey: ['zones-page'] });
      qc.invalidateQueries({ queryKey: ['zones-legacy'] });
      qc.invalidateQueries({ queryKey: ['plots'] });
      qc.invalidateQueries({ queryKey: ['overview-stats'] });
      setTool('none');
      setSelectedId(data.zoneId);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updatePlot = useMutation({
    mutationFn: (polygon: unknown) => apiFetch(`/plots/${plotId}`, { method: 'PATCH', body: { polygon } }),
    onSuccess: () => {
      toast.success('地块边界已更新');
      qc.invalidateQueries({ queryKey: ['plot-map'] });
      qc.invalidateQueries({ queryKey: ['plots'] });
      setTool('none');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const autoSplit = useMutation({
    mutationFn: () => apiFetch<{ created: number }>(`/plots/${plotId}/auto-split`, {
      method: 'POST',
      body: { cols: Number(splitForm.cols), rows: Number(splitForm.rows), variety: splitForm.variety || undefined },
    }),
    onSuccess: (r) => {
      toast.success(`已自动切分 ${r.created} 个分区并各生成一张测产单`);
      qc.invalidateQueries({ queryKey: ['plot-map'] });
      qc.invalidateQueries({ queryKey: ['zones-page'] });
      qc.invalidateQueries({ queryKey: ['zones-legacy'] });
      qc.invalidateQueries({ queryKey: ['plots'] });
      qc.invalidateQueries({ queryKey: ['overview-stats'] });
      setSplitOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (mapQ.isLoading) return <ZoneEditorSkeleton />;
  if (mapQ.isError || !map) {
    return (
      <div className="page">
        <div className="card error-card">
          <h2>地块地图数据加载失败</h2>
          <p>{(mapQ.error as Error)?.message || '请确认本地接口服务已启动'}</p>
          <Link className="btn btn-primary" to="/">返回地块概览</Link>
        </div>
      </div>
    );
  }

  const { plot, zones } = map;

  const handleDrawComplete = (poly: [number, number][]) => {
    if (tool === 'plot') {
      updatePlot.mutate(poly);
    } else {
      const areaMu = areaMuByRatio(poly, plot.polygon, plot.areaMu || 10);
      createZone.mutate({
        polygon: poly,
        variety: plot.variety || '未指定',
        treeAge: plot.treeAge || 0,
        areaMu,
        benchmark: 14,
        sampleTreeCount: 6,
        fruitPointsCount: 16,
      });
    }
  };

  return (
    <div className="page zone-page">
      <div className="page-head zone-page-head">
        <div className="zone-page-title">
          <Link to="/" className="back-link">← 地块概览</Link>
          <h1 className="page-title">
            {plot.name}
            <span className="plot-code">{plot.code}</span>
          </h1>
          <p className="page-sub">{plot.address || '地址未填写'} · {plot.variety} · 树龄 {plot.treeAge} 年 · {plot.areaMu} 亩 · 已切分 {zones.length} 个采样分区</p>
        </div>
        <div className="zone-head-actions">
          <button type="button" className={cx('btn', tool === 'zone' ? 'btn-danger' : 'btn-primary')}
            onClick={() => setTool(tool === 'zone' ? 'none' : 'zone')}>
            {tool === 'zone' ? '退出圈选' : '✏️ 手动圈选分区'}
          </button>
          <button type="button" className={cx('btn', tool === 'plot' ? 'btn-danger' : 'btn-outline')}
            onClick={() => setTool(tool === 'plot' ? 'none' : 'plot')}>
            {tool === 'plot' ? '退出圈地' : '🌍 重圈地块边界'}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => setSplitOpen((v) => !v)}>⚡ 自动切分</button>
        </div>
      </div>

      {splitOpen && (
        <div className="card split-panel">
          <span className="split-title">按网格自动切分（在地块包围盒内生成，追加分区）：</span>
          <label className="inline-field">列数
            <input className="input input-sm" type="number" min={1} max={12} value={splitForm.cols}
              onChange={(e) => setSplitForm((f) => ({ ...f, cols: Number(e.target.value) }))} />
          </label>
          <label className="inline-field">行数
            <input className="input input-sm" type="number" min={1} max={12} value={splitForm.rows}
              onChange={(e) => setSplitForm((f) => ({ ...f, rows: Number(e.target.value) }))} />
          </label>
          <label className="inline-field">品种（留空用地块品种）
            <input className="input input-sm" list="split-variety-list" value={splitForm.variety}
              onChange={(e) => setSplitForm((f) => ({ ...f, variety: e.target.value }))} />
            <datalist id="split-variety-list">{VARIETY_SUGGESTIONS.map((v) => <option key={v} value={v} />)}</datalist>
          </label>
          <button type="button" className="btn btn-primary btn-sm" disabled={autoSplit.isPending}
            onClick={() => autoSplit.mutate()}>
            {autoSplit.isPending ? '切分中…' : `生成 ${splitForm.cols * splitForm.rows} 个分区`}
          </button>
        </div>
      )}

      <div className="zone-layout">
        <div className="card map-card">
          <div className="map-card-bar">
            <span className="map-legend">
              <i className="legend-box" style={{ background: '#cfe3b4', border: '2px solid #3f6212' }} /> 地块边界
            </span>
            <span className="map-legend"><i className="legend-box" style={{ background: 'rgba(37,99,235,.35)', border: '2px solid #2563eb' }} /> 采样分区（点击选中，选中后可拖动顶点微调）</span>
            {PERF_MODE === 'legacy' && <span className="mode-tag mode-legacy">优化前配置</span>}
            {PERF_MODE === 'optimized' && <span className="mode-tag mode-opt">优化后配置</span>}
          </div>
          <MapView
            plotPolygon={plot.polygon}
            zones={zones.map((z) => ({ id: z.id, code: z.code, name: z.name, polygon: z.polygon, status: z.orderStatus }))}
            selectedZoneId={selectedId}
            onSelectZone={setSelectedId}
            drawMode={tool}
            onDrawComplete={handleDrawComplete}
            onDrawCancel={() => setTool('none')}
            editablePlotVertices
            onPlotVertexChange={(poly) => updatePlot.mutate(poly)}
            onZoneVertexChange={(zoneId, poly) =>
              apiFetch(`/zones/${zoneId}`, { method: 'PATCH', body: { polygon: poly } })
                .then(() => { qc.invalidateQueries({ queryKey: ['plot-map'] }); qc.invalidateQueries({ queryKey: ['zones-page'] }); })
                .catch((e) => toast.error(e.message))}
            height={560}
          />
        </div>

        <aside className="zone-side">
          {selectedZone ? (
            <div className="card zone-form-card">
              <ZoneForm zone={selectedZone} plot={plot} />
            </div>
          ) : (
            <div className="card zone-form-card empty-card">
              <p>点击地图上的分区或下方列表，标注品种、树龄、亩数并设置测产规格。</p>
            </div>
          )}
          <div className="card zone-list-card-wrap">
            <ZoneList plotId={plotId} selectedId={selectedId} onSelect={setSelectedId} q={q} onQChange={setQ} />
          </div>
        </aside>
      </div>
    </div>
  );
}
