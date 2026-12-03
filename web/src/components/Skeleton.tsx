import { cx } from '../lib/format';

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cx('skeleton', className)} style={style} aria-hidden />;
}

export function OverviewSkeleton() {
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Skeleton style={{ width: 180, height: 30, marginBottom: 10 }} />
          <Skeleton style={{ width: 320, height: 16 }} />
        </div>
        <Skeleton style={{ width: 120, height: 40, borderRadius: 10 }} />
      </div>
      <div className="stat-grid">
        {Array.from({ length: 4 }).map((_, i) => (
          <div className="card stat-card" key={i}>
            <Skeleton style={{ width: 44, height: 44, borderRadius: 12 }} />
            <div style={{ flex: 1 }}>
              <Skeleton style={{ width: 70, height: 26, marginBottom: 8 }} />
              <Skeleton style={{ width: 90, height: 14 }} />
            </div>
          </div>
        ))}
      </div>
      <div className="plot-grid">
        {Array.from({ length: 3 }).map((_, i) => (
          <div className="card plot-card" key={i}>
            <Skeleton style={{ width: '100%', height: 190, borderRadius: 0 }} />
            <div className="plot-card-body">
              <Skeleton style={{ width: '60%', height: 20, marginBottom: 10 }} />
              <Skeleton style={{ width: '90%', height: 14, marginBottom: 8 }} />
              <Skeleton style={{ width: '40%', height: 14 }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ZoneEditorSkeleton() {
  return (
    <div className="page">
      <div className="page-head">
        <Skeleton style={{ width: 260, height: 28 }} />
        <Skeleton style={{ width: 200, height: 36 }} />
      </div>
      <div className="zone-layout">
        <div className="card map-card">
          <Skeleton style={{ width: '100%', height: 560, borderRadius: 12 }} />
        </div>
        <div className="zone-side">
          <div className="card" style={{ padding: 16 }}>
            <Skeleton style={{ width: '50%', height: 20, marginBottom: 14 }} />
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} style={{ width: '100%', height: 42, marginBottom: 10 }} />
            ))}
          </div>
          <div className="card" style={{ padding: 16 }}>
            <Skeleton style={{ width: '60%', height: 18, marginBottom: 12 }} />
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} style={{ width: '100%', height: 64, marginBottom: 8 }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function OrdersSkeleton() {
  return (
    <div className="page">
      <div className="page-head">
        <Skeleton style={{ width: 160, height: 28 }} />
        <Skeleton style={{ width: 300, height: 38 }} />
      </div>
      <div className="card" style={{ padding: 8 }}>
        {Array.from({ length: 7 }).map((_, i) => (
          <Skeleton key={i} style={{ width: '100%', height: 76, margin: 8, borderRadius: 10 }} />
        ))}
      </div>
    </div>
  );
}

export function ReviewSkeleton() {
  return (
    <div className="page">
      <div className="page-head">
        <Skeleton style={{ width: 180, height: 28 }} />
        <Skeleton style={{ width: 260, height: 38 }} />
      </div>
      {Array.from({ length: 3 }).map((_, i) => (
        <div className="card review-card-skeleton" key={i} style={{ marginBottom: 16, padding: 18 }}>
          <Skeleton style={{ width: '40%', height: 22, marginBottom: 14 }} />
          <Skeleton style={{ width: '100%', height: 90, marginBottom: 12 }} />
          <Skeleton style={{ width: '70%', height: 40 }} />
        </div>
      ))}
    </div>
  );
}

export function MobileSkeleton() {
  return (
    <div className="m-page">
      <Skeleton style={{ height: 88, borderRadius: 0 }} />
      <div style={{ padding: 14 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} style={{ width: '100%', height: 150, marginBottom: 14, borderRadius: 14 }} />
        ))}
      </div>
    </div>
  );
}
