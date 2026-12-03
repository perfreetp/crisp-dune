import type { OrderStatus } from './types';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

const STATUS_META: Record<OrderStatus, { label: string; cls: string }> = {
  draft: { label: '待下发', cls: 'badge-draft' },
  dispatched: { label: '已下发', cls: 'badge-dispatched' },
  submitted: { label: '待复核', cls: 'badge-submitted' },
  approved: { label: '复核通过', cls: 'badge-approved' },
  rejected: { label: '已退回', cls: 'badge-rejected' },
};

export function statusMeta(status: string): { label: string; cls: string } {
  return STATUS_META[status as OrderStatus] || { label: status, cls: 'badge-draft' };
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function fmtMinute(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtDev(pct: number): string {
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

export function devLevel(pct: number): 'over' | 'near' | 'ok' {
  const a = Math.abs(pct);
  if (a > 15) return 'over';
  if (a > 10) return 'near';
  return 'ok';
}

export const THRESHOLD = 15;

export const ROLE_LABEL: Record<string, string> = {
  technician: '技术员',
  supervisor: '主管',
  farmer: '农户',
  unknown: '未知',
};

export const VARIETY_SUGGESTIONS = ['赣南脐橙', '纽荷尔脐橙', '南丰蜜橘', '红富士苹果', '嘎啦苹果', '沃柑', '砂糖橘', '库尔勒香梨', '阳光玫瑰葡萄'];
