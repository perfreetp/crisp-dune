import { statusMeta } from '../lib/format';
import { cx } from '../lib/format';

export function StatusBadge({ status, size }: { status: string; size?: 'sm' | 'md' }) {
  const meta = statusMeta(status);
  return <span className={cx('badge', meta.cls, size === 'sm' && 'badge-sm')}>{meta.label}</span>;
}
