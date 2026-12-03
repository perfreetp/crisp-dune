export function CardSkeleton() {
  return (
    <div className="card">
      <div className="row-between">
        <div className="skeleton" style={{ height: 22, width: 130 }} />
        <div className="skeleton" style={{ height: 22, width: 60 }} />
      </div>
      <div className="skeleton" style={{ height: 18, width: '60%', margin: '12px 0 8px' }} />
      <div className="skeleton" style={{ height: 8, width: '100%' }} />
      <div className="row" style={{ marginTop: 14, gap: 8 }}>
        <div className="skeleton" style={{ height: 78, width: 104 }} />
        <div className="skeleton" style={{ height: 78, width: 104 }} />
      </div>
    </div>
  );
}

export function PageSkeleton({ count = 3 }) {
  return Array.from({ length: count }).map((_, i) => <CardSkeleton key={i} />);
}
