import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  PERF_MODE, getPerfMode, setPerfMode, getPerfSamples, clearPerfSamples,
  fetchBundleStats, kb, pageChunkLabel, readPaintFcp,
  type PerfMode, type PerfSample,
} from '../lib/perf';
import type { BundleChunk } from '../lib/types';
import { cx } from '../lib/format';

const OPT_CHECKS = [
  { key: 'split', label: '四个路由模块懒加载拆包' },
  { key: 'skeleton', label: '首屏骨架屏，不阻塞内容' },
  { key: 'lazyimg', label: '缩略图 / 采样照片 IntersectionObserver 懒加载' },
  { key: 'virtual', label: '分区 >40 条虚拟滚动' },
  { key: 'paging', label: '分区列表每页 20 条分页拉取' },
  { key: 'retry', label: '请求统一封装 + 失败重试 2 次' },
  { key: 'idempotent', label: '测产提交幂等键防重复落单' },
];

function avg(nums: number[]): number | null {
  const v = nums.filter((n) => n != null && n > 0);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

export default function PerfPanel() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [mode, setModeState] = useState<PerfMode>(PERF_MODE);
  const [samples, setSamples] = useState<PerfSample[]>([]);
  const [chunks, setChunks] = useState<BundleChunk[]>([]);
  const [statsAt, setStatsAt] = useState<string>('');
  const [liveFcp, setLiveFcp] = useState<number | null>(null);

  const refresh = useCallback(() => {
    setSamples(getPerfSamples());
    setLiveFcp(readPaintFcp());
    fetchBundleStats().then((s) => {
      if (s) { setChunks(s.chunks); setStatsAt(s.generatedAt); }
      else { setChunks([]); setStatsAt(''); }
    });
  }, []);

  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  useEffect(() => {
    const handler = () => setSamples(getPerfSamples());
    window.addEventListener('orchard-perf-sample', handler);
    return () => window.removeEventListener('orchard-perf-sample', handler);
  }, []);

  const summary = useMemo(() => {
    const opt = samples.filter((s) => s.mode === 'optimized');
    const leg = samples.filter((s) => s.mode === 'legacy');
    return {
      optFcp: avg(opt.map((s) => s.fcp ?? 0)),
      legFcp: avg(leg.map((s) => s.fcp ?? 0)),
      optJs: avg(opt.map((s) => s.jsBytes)),
      legJs: avg(leg.map((s) => s.jsBytes)),
      latest: samples[0] || null,
    };
  }, [samples]);

  const bundle = useMemo(() => {
    const labeled = chunks.map((c) => ({ chunk: c, label: pageChunkLabel(c) }));
    const isInitial = (c: BundleChunk, label: string | null) =>
      c.isEntry || ['React 框架', 'TanStack Query', 'React Router', '应用入口', '概览模块'].includes(label || '');
    const initial = labeled.filter((x) => isInitial(x.chunk, x.label));
    const onDemand = labeled.filter((x) => !isInitial(x.chunk, x.label));
    const sum = (list: { chunk: BundleChunk }[], key: 'rawBytes' | 'gzipBytes') =>
      list.reduce((s, x) => s + x.chunk[key], 0);
    return {
      labeled, initial, onDemand,
      initialRaw: sum(initial, 'rawBytes'),
      initialGzip: sum(initial, 'gzipBytes'),
      allRaw: sum(labeled, 'rawBytes'),
      allGzip: sum(labeled, 'gzipBytes'),
    };
  }, [chunks]);

  const switchMode = (m: PerfMode) => {
    if (m === mode) return;
    setPerfMode(m);
    setModeState(m);
    // 切换后刷新，使 FCP / 加载策略按新配置重新采集
    window.location.reload();
  };

  const currentChecks = mode === 'optimized';

  // 农户手机填报页是独立窄屏流程，不显示性能悬浮按钮以免遮挡底部提交栏
  if (location.pathname.startsWith('/m/')) return null;

  return (
    <>
      <button
        type="button"
        className={cx('perf-fab', open && 'perf-fab-hidden')}
        onClick={() => setOpen(true)}
        aria-label="打开性能面板"
        title="性能面板：分包体积与首屏 FCP 对比"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 3v18h18" /><path d="M7 14l4-4 3 3 5-6" />
        </svg>
        <span>性能</span>
      </button>

      {open && <div className="perf-overlay" onClick={() => setOpen(false)} />}
      <aside className={cx('perf-drawer', open && 'perf-drawer-open')} role="dialog" aria-label="性能面板">
        <div className="perf-head">
          <div>
            <h2>性能面板</h2>
            <p>分包体积 · 首屏 FCP · 优化前后对比</p>
          </div>
          <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="关闭">✕</button>
        </div>

        <div className="perf-body">
          <section className="perf-section">
            <h3>优化配置切换</h3>
            <div className="seg">
              <button type="button" className={cx('seg-btn', mode === 'optimized' && 'seg-btn-on')} onClick={() => switchMode('optimized')}>
                优化后（懒加载）
              </button>
              <button type="button" className={cx('seg-btn', mode === 'legacy' && 'seg-btn-on seg-btn-legacy')} onClick={() => switchMode('legacy')}>
                优化前（全量）
              </button>
            </div>
            <ul className="perf-checks">
              {OPT_CHECKS.map((c) => (
                <li key={c.key} className={cx(currentChecks ? 'check-on' : c.key === 'retry' || c.key === 'idempotent' ? 'check-on' : 'check-off')}>
                  <span className="check-mark">{currentChecks || c.key === 'retry' || c.key === 'idempotent' ? '✓' : '○'}</span>
                  {c.label}
                </li>
              ))}
            </ul>
            <p className="perf-note">切换配置会刷新页面并按新策略重新采集 FCP；「优化前」会在首屏预载全部四个路由块、图片即时加载、分区全量渲染。</p>
          </section>

          <section className="perf-section">
            <h3>首屏首次内容绘制 FCP</h3>
            <div className="fcp-grid">
              <div className={cx('fcp-card', mode === 'optimized' && 'fcp-current')}>
                <span className="fcp-mode">优化后</span>
                <strong>{summary.optFcp != null ? `${summary.optFcp} ms` : '—'}</strong>
                <em>平均（{samples.filter((s) => s.mode === 'optimized').length} 次）</em>
              </div>
              <div className={cx('fcp-card', mode === 'legacy' && 'fcp-current fcp-legacy')}>
                <span className="fcp-mode">优化前</span>
                <strong>{summary.legFcp != null ? `${summary.legFcp} ms` : '—'}</strong>
                <em>平均（{samples.filter((s) => s.mode === 'legacy').length} 次）</em>
              </div>
            </div>
            <div className="fcp-live">
              当前页面 FCP：<b>{liveFcp != null ? `${liveFcp} ms` : '采集后显示'}</b>
              {summary.latest && <span>· 最近一次 JS 传输 {kb(summary.latest.jsBytes)} KB / {summary.latest.jsCount} 个脚本</span>}
            </div>
            <div className="perf-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>重新测量当前配置</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { clearPerfSamples(); refresh(); }}>清空记录</button>
            </div>
            {summary.optFcp != null && summary.legFcp != null && (
              <p className="perf-compare">
                相同环境下优化后 FCP 平均快 <b>{Math.max(0, summary.legFcp - summary.optFcp)} ms</b>
                （{summary.legFcp > 0 ? Math.round(((summary.legFcp - summary.optFcp) / summary.legFcp) * 100) : 0}%）。
                建议分别切换两种配置各刷新 2–3 次后对比。
              </p>
            )}
          </section>

          <section className="perf-section">
            <h3>每页打包体积（构建产物）</h3>
            {chunks.length === 0 ? (
              <p className="perf-note">未找到 bundle-stats.json。请先执行 <code>npm run build</code>，再通过 <code>npm start</code> 访问；开发模式下可在浏览器 Network 查看按路由拆分的模块。</p>
            ) : (
              <>
                <div className="bundle-summary">
                  <div><span>优化后首屏 JS（gzip）</span><b>{kb(bundle.initialGzip)} KB</b></div>
                  <div><span>优化前全量 JS（gzip）</span><b>{kb(bundle.allGzip)} KB</b></div>
                  <div className="bundle-save"><span>拆包首屏节省</span><b>{bundle.allGzip > 0 ? Math.round((1 - bundle.initialGzip / bundle.allGzip) * 100) : 0}%</b></div>
                </div>
                <div className="bundle-table-wrap">
                  <table className="bundle-table">
                    <thead><tr><th>模块 / Chunk</th><th>原始</th><th>gzip</th><th>加载</th></tr></thead>
                    <tbody>
                      {bundle.labeled.map(({ chunk, label }) => {
                        const initial = bundle.initial.some((x) => x.chunk.file === chunk.file);
                        return (
                          <tr key={chunk.file}>
                            <td>
                              <div className="bundle-name">{label || chunk.name}</div>
                              <div className="bundle-file">{chunk.file}</div>
                            </td>
                            <td>{kb(chunk.rawBytes)} KB</td>
                            <td>{kb(chunk.gzipBytes)} KB</td>
                            <td>
                              <span className={cx('load-tag', initial ? 'load-first' : 'load-async')}>
                                {initial ? '首屏' : '路由懒加载'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {statsAt && <p className="perf-note">统计生成于 {new Date(statsAt).toLocaleString()}（vite build 产物）</p>}
              </>
            )}
          </section>
        </div>
      </aside>
    </>
  );
}
