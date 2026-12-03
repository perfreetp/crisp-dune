import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

/**
 * 动态高度虚拟列表
 *  - 只渲染视口上下各 buffer 条，配合时间轴“只渲染视口附近几十条”
 *  - 真实 DOM 测量高度并缓存，按 id 记忆，翻页/刷新后不跳动
 *  - 滚动接近底部时调用 onLoadMore 做游标增量加载
 */
export default function VirtualList({
  items,
  rowKey = 'id',
  estimateHeight = 260,
  buffer = 8,
  hasMore = false,
  loading = false,
  onLoadMore,
  renderItem,
  header,
  endText = '已经到底啦',
  scrollRoot,
}) {
  const containerRef = useRef(null);
  const innerRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(window.innerHeight);
  const [heights, setHeights] = useState({});
  const heightsRef = useRef(heights);
  heightsRef.current = heights;
  const itemRefs = useRef({});

  const getScrollRoot = () =>
    scrollRoot?.current || (document.scrollingElement || document.documentElement);

  useEffect(() => {
    const root = getScrollRoot();
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setScrollTop(root.scrollTop));
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    const onResize = () => setViewportH(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => {
      root.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
    };
  }, []);

  const { offsets, totalHeight } = useMemo(() => {
    const offs = [];
    let y = 0;
    for (const it of items) {
      offs.push(y);
      y += heights[String(it[rowKey])] || estimateHeight;
    }
    return { offsets: offs, totalHeight: y };
  }, [items, heights, rowKey, estimateHeight]);

  // 计算可视窗口范围（含 buffer）
  const overscan = buffer * estimateHeight;
  let start = 0;
  let end = items.length;
  for (let i = 0; i < items.length; i++) {
    if (offsets[i] + (heights[String(items[i][rowKey])] || estimateHeight) >= scrollTop - overscan) {
      start = i;
      break;
    }
  }
  for (let i = start; i < items.length; i++) {
    if (offsets[i] > scrollTop + viewportH + overscan) {
      end = i;
      break;
    }
  }

  // 测量已渲染行的真实高度；依赖可见窗口，仅高度真正变化时 setState，避免无限更新
  const visibleKeys = items.slice(start, end).map((it) => String(it[rowKey])).join(',');
  useLayoutEffect(() => {
    let changed = false;
    const next = { ...heightsRef.current };
    for (const el of Object.values(itemRefs.current)) {
      if (!el) continue;
      const key = el.dataset.vkey;
      const h = el.getBoundingClientRect().height;
      if (h > 0 && Math.abs((next[key] || 0) - h) > 1) {
        next[key] = h;
        changed = true;
      }
    }
    if (changed) setHeights(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKeys, start, end]);

  // 触底增量加载
  useEffect(() => {
    if (!hasMore || loading) return;
    const root = getScrollRoot();
    const distance = root.scrollHeight - root.scrollTop - root.clientHeight;
    if (distance < 480) onLoadMore?.();
  }, [scrollTop, hasMore, loading, items.length]);

  const visible = items.slice(start, end);

  return (
    <div ref={containerRef}>
      {header}
      <div className="virtual-space" style={{ height: totalHeight }}>
        <div className="virtual-inner" ref={innerRef}>
          {visible.map((it, idx) => {
            const i = start + idx;
            const key = String(it[rowKey]);
            return (
              <div
                key={key}
                data-vkey={key}
                ref={(el) => { itemRefs.current[key] = el; }}
                style={{
                  position: 'absolute',
                  top: offsets[i],
                  left: 0,
                  right: 0,
                }}
              >
                {renderItem(it, i)}
              </div>
            );
          })}
        </div>
      </div>
      {hasMore ? (
        <div className="sentinel">{loading ? '正在加载更多…' : '上拉加载更多'}</div>
      ) : (
        items.length > 0 && <div className="sentinel">{endText}</div>
      )}
    </div>
  );
}
