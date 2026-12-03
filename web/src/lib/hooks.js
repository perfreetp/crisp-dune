import { useCallback, useEffect, useRef, useState } from 'react';
import { cachedGet, KV_KEYS } from '../lib/api';
import { idb } from './idb';
import { isOnline } from './network';

export function useSites() {
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const cached = await idb.get('kv', KV_KEYS.sites);
    try {
      const data = await cachedGet('/api/sites', KV_KEYS.sites);
      setSites(Array.isArray(data) ? data : cached || []);
      setOffline(!!data._offline);
    } catch {
      setSites(Array.isArray(cached) ? cached : []);
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  return { sites, loading, offline, reload: load };
}

/**
 * 游标分页时间轴数据，合并 IndexedDB 缓存，支持离线浏览最近 30 条。
 * 缓存策略：首次加载的前两页（最多 30 条）整体写入 KV，离线直接回显。
 */
export function useTimeline(siteId, { all = false, status } = {}) {
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const cacheKey = KV_KEYS.timeline(`${siteId || 'all'}:${all ? 'all' : 'pub'}:${status || ''}`);
  const mounted = useRef(true);

  const buildPath = useCallback((cur) => {
    const p = new URLSearchParams();
    if (siteId) p.set('siteId', siteId);
    if (all) p.set('all', '1');
    if (status) p.set('status', status);
    if (cur) p.set('cursor', cur);
    return `/api/progress?${p.toString()}`;
  }, [siteId, all, status]);

  const refresh = useCallback(async () => {
    setInitialLoading(true);
    const cached = await idb.get('kv', cacheKey);
    if (cached?.items) {
      setItems(cached.items);
      setHasMore(cached.hasMore);
      setCursor(cached.nextCursor);
    }
    if (!isOnline()) {
      setOffline(true);
      setInitialLoading(false);
      return;
    }
    try {
      const data = await cachedGet(buildPath(null), cacheKey);
      if (!mounted.current) return;
      let merged = data.items || [];
      let more = !!data.hasMore;
      let cur = data.nextCursor || null;
      // 在线时自动预取第二页，使离线缓存尽量覆盖最近 30 条
      if (more && cur && merged.length < 30) {
        try {
          const second = await (await fetch(buildPath(cur))).json();
          const seen = new Set(merged.map((x) => x.id));
          merged = [...merged, ...(second.items || []).filter((x) => !seen.has(x.id))];
          more = !!second.hasMore;
          cur = second.nextCursor || null;
          await idb.set('kv', cacheKey, {
            items: merged.slice(0, 30), hasMore: more, nextCursor: cur,
          });
        } catch { /* 预取失败不影响首屏 */ }
      }
      setItems(merged);
      setHasMore(more);
      setCursor(cur);
      setOffline(!!data._offline);
    } finally {
      if (mounted.current) setInitialLoading(false);
    }
  }, [buildPath, cacheKey]);

  const loadMore = useCallback(async () => {
    if (loading || !hasMore || !cursor || offline) return;
    setLoading(true);
    try {
      const data = await (await fetch(buildPath(cursor))).json();
      if (!mounted.current) return;
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const merged = [...prev, ...(data.items || []).filter((x) => !seen.has(x.id))];
        // 仅前 30 条更新离线缓存（需求：最近三十条可离线浏览）
        idb.set('kv', cacheKey, {
          items: merged.slice(0, 30),
          hasMore: data.hasMore,
          nextCursor: data.nextCursor,
        });
        return merged;
      });
      setHasMore(!!data.hasMore);
      setCursor(data.nextCursor || null);
    } catch {
      setOffline(true);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [loading, hasMore, cursor, offline, buildPath, cacheKey]);

  useEffect(() => {
    mounted.current = true;
    refresh();
    return () => { mounted.current = false; };
  }, [refresh]);

  // 本地队列中尚未补发成功的单据（施工员视角，乐观插入时间轴顶部）
  const prependLocal = useCallback((rows) => {
    setItems((prev) => {
      const seen = new Set(prev.map((x) => x.clientId || x.id));
      const fresh = rows.filter((r) => !seen.has(r.clientId));
      return [...fresh, ...prev];
    });
  }, []);

  return { items, hasMore, loading, initialLoading, offline, loadMore, refresh, prependLocal };
}
