import type { StatusEvent } from '../lib/types';
import { fmtDateTime, ROLE_LABEL } from '../lib/format';
import { cx } from '../lib/format';

const ACTION_LABEL: Record<string, string> = {
  create_order: '生成测产单',
  dispatch: '下发测产单',
  submit: '农户提交填报',
  review_approve: '复核通过',
  review_reject: '退回单据',
};

const ROLE_CLS: Record<string, string> = {
  technician: 'role-tech',
  supervisor: 'role-sup',
  farmer: 'role-farmer',
  unknown: 'role-unknown',
};

/** 状态变更流水：每条都显示操作人与时间 */
export function Timeline({ events, compact }: { events: StatusEvent[]; compact?: boolean }) {
  if (!events.length) return <div className="empty-text">暂无状态变更记录</div>;
  const sorted = [...events].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  return (
    <ol className={cx('timeline', compact && 'timeline-compact')}>
      {sorted.map((e, i) => (
        <li className="tl-item" key={e.id}>
          <span className={cx('tl-dot', e.action === 'review_reject' && 'tl-dot-reject', e.action === 'review_approve' && 'tl-dot-approve')} />
          {i < sorted.length - 1 && <span className="tl-line" />}
          <div className="tl-body">
            <div className="tl-head">
              <span className="tl-action">{ACTION_LABEL[e.action] || e.action}</span>
              <span className={cx('role-tag', ROLE_CLS[e.operatorRole] || 'role-unknown')}>
                {ROLE_LABEL[e.operatorRole] || '操作人'}
              </span>
            </div>
            <div className="tl-meta">
              <strong>{e.operatorName}</strong>
              <time dateTime={e.createdAt}>{fmtDateTime(e.createdAt)}</time>
            </div>
            {e.note && <p className="tl-note">{e.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
