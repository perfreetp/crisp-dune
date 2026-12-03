import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '../lib/format';
import { PERF_MODE } from '../lib/perf';

interface LazyImageProps {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  /** 自定义占位内容 */
  fallback?: ReactNode;
}

/**
 * 懒加载图片：
 * - 优化模式：IntersectionObserver 接近视口（200px）才挂载 <img>，并使用原生 loading=lazy，加载前显示骨架
 * - 优化前(legacy)模式：立即 eager 加载，用于性能对比
 */
export function LazyImage({ src, alt, className, imgClassName, style, onClick, fallback }: LazyImageProps) {
  const legacy = PERF_MODE === 'legacy';
  const boxRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(legacy);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (legacy) { setVisible(true); return; }
    const el = boxRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setVisible(true);
            io.disconnect();
          }
        }
      },
      { rootMargin: '240px 0px', threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [legacy]);

  return (
    <div
      ref={boxRef}
      className={cx('lazy-img', onClick && 'lazy-img-clickable', className)}
      style={style}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      aria-label={onClick ? alt : undefined}
    >
      {!loaded && !failed && (fallback ?? <div className="lazy-img-ph skeleton" aria-hidden />)}
      {failed && <div className="lazy-img-fail">图片加载失败</div>}
      {visible && !failed && (
        <img
          src={src}
          alt={alt}
          className={cx('lazy-img-el', loaded && 'is-loaded', imgClassName)}
          loading={legacy ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          draggable={false}
        />
      )}
    </div>
  );
}
