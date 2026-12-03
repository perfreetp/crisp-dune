import { STATUS_TEXT, fmtDate, fmtDateTime, dayLabel } from '../lib/format';

function ProgressBar({ percent }) {
  return (
    <div>
      <div className="row-between" style={{ marginBottom: 5 }}>
        <span className="muted">完成百分比</span>
        <strong style={{ color: 'var(--green)' }}>{percent}%</strong>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** 进度单据卡片：三个模块共用，通过 children 注入角色操作区 */
export default function ProgressCard({ item, onOpenSite, children, highlight }) {
  return (
    <div className="card" style={highlight ? { border: '2px solid var(--green)' } : undefined}>
      <div className="row-between wrap">
        <div className="row gap6 grow" style={{ minWidth: 0 }}>
          {onOpenSite && item.site ? (
            <button className="chip" onClick={() => onOpenSite(item.site_id)}>
              📍 {item.site.name}
            </button>
          ) : (
            <span className="muted">📍 {item.site?.name || '工地'}</span>
          )}
        </div>
        <span className={`badge badge-${item.status}`}>{STATUS_TEXT[item.status] || item.status}</span>
      </div>

      <h3 style={{ margin: '10px 0 6px', fontSize: 16 }}>{item.process_name}</h3>
      <ProgressBar percent={item.percent} />

      <div className="row-between wrap" style={{ marginTop: 10 }}>
        <span className="muted">预计完成日：{fmtDate(item.expected_finish_date)}</span>
        <span className="muted" title={fmtDateTime(item.created_at)}>{dayLabel(item.created_at)} 上报</span>
      </div>

      {item.change_summary && (
        <div style={{
          margin: '10px 0', padding: '8px 10px',
          background: 'var(--green-light)', borderRadius: 10,
          fontSize: 13, color: 'var(--green-dark)',
        }}>
          📝 {item.change_summary}
        </div>
      )}
      {item.status === 'rejected' && item.reject_reason && (
        <div style={{
          margin: '10px 0', padding: '8px 10px',
          background: 'var(--red-light)', borderRadius: 10,
          fontSize: 13, color: 'var(--red)',
        }}>
          驳回原因：{item.reject_reason}
        </div>
      )}

      {children}
    </div>
  );
}
