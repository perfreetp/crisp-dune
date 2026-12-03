// 性能模式与采集：优化后（路由懒加载+骨架屏+图片懒加载+虚拟滚动+20条分页）
// 对比优化前（预载全部路由块、图片即时加载、全量渲染分区）
import type { BundleChunk } from './types';

export type PerfMode = 'optimized' | 'legacy';
const MODE_KEY = 'orchard-perf-mode';
const SAMPLES_KEY = 'orchard-perf-samples-v1';

export function getPerfMode(): PerfMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'legacy' ? 'legacy' : 'optimized';
  } catch {
    return 'optimized';
  }
}

export function setPerfMode(m: PerfMode) {
  try { localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ }
}

// 模块加载时固化：切换模式后通过 reload 生效，保证测量的是完整启动路径
export const PERF_MODE: PerfMode = getPerfMode();

export interface PerfSample {
  mode: PerfMode;
  fcp: number | null;
  dcl: number;
  load: number;
  jsBytes: number;
  jsCount: number;
  ts: number;
}

export function readPaintFcp(): number | null {
  try {
    const entries = performance.getEntriesByType('paint') as PerformancePaintTiming[];
    const fcp = entries.find((e) => e.name === 'first-contentful-paint');
    return fcp ? Math.round(fcp.startTime) : null;
  } catch {
    return null;
  }
}

export function collectJsBytes(): { bytes: number; count: number } {
  try {
    const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const scripts = res.filter((r) => r.initiatorType === 'script' || r.name.endsWith('.js'));
    const bytes = scripts.reduce((s, r) => s + (r.transferSize || r.encodedBodySize || 0), 0);
    return { bytes, count: scripts.length };
  } catch {
    return { bytes: 0, count: 0 };
  }
}

export function recordPerfSample(): PerfSample {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const js = collectJsBytes();
  const sample: PerfSample = {
    mode: PERF_MODE,
    fcp: readPaintFcp(),
    dcl: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
    load: nav ? Math.round(nav.loadEventEnd) : 0,
    jsBytes: js.bytes,
    jsCount: js.count,
    ts: Date.now(),
  };
  try {
    const raw = localStorage.getItem(SAMPLES_KEY);
    const list: PerfSample[] = raw ? JSON.parse(raw) : [];
    list.unshift(sample);
    localStorage.setItem(SAMPLES_KEY, JSON.stringify(list.slice(0, 24)));
  } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('orchard-perf-sample'));
  return sample;
}

export function getPerfSamples(): PerfSample[] {
  try {
    const raw = localStorage.getItem(SAMPLES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearPerfSamples() {
  try { localStorage.removeItem(SAMPLES_KEY); } catch { /* ignore */ }
}

export async function fetchBundleStats(): Promise<{ generatedAt: string; chunks: BundleChunk[] } | null> {
  try {
    const r = await fetch('/bundle-stats.json', { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export function kb(bytes: number): string {
  return (bytes / 1024).toFixed(1);
}

// 把构建 chunk 映射到四个路由模块
export function pageChunkLabel(chunk: BundleChunk): string | null {
  const n = chunk.name.toLowerCase();
  if (n.includes('overview')) return '概览模块';
  if (n.includes('zoneeditor') || n.includes('zone')) return '分区编辑模块';
  if (n.includes('orders')) return '测产单模块（含农户填报）';
  if (n.includes('review')) return '复核模块';
  if (n.includes('vendor-react')) return 'React 框架';
  if (n.includes('vendor-query')) return 'TanStack Query';
  if (n.includes('vendor-router')) return 'React Router';
  if (chunk.isEntry || n === 'index' || n.startsWith('index')) return '应用入口';
  return null;
}
