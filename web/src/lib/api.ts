// 统一接口请求封装：
// - 统一前缀 /api、JSON、操作人请求头、幂等键
// - 网络错误 / 5xx / 429 / 408 自动重试 2 次（共 3 次尝试），指数退避
// - 重试耗尽后进入离线状态并给出提示；业务 4xx 不重试
import { getOperatorId } from './identity';
import { setApiDown } from './network';
import { toast } from './toast';

const BASE = '/api';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface ApiOptions {
  method?: string;
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
  retries?: number; // 默认 2 次重试
}

function backoffMs(attempt: number): number {
  // 300ms / 900ms + 抖动
  return 300 * Math.pow(3, attempt) + Math.random() * 200;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function apiFetch<T = unknown>(path: string, opts: ApiOptions = {}): Promise<T> {
  const url = path.startsWith('http') ? path : `${BASE}${path.startsWith('/') ? path : `/${path}`}`;
  const maxRetry = opts.retries ?? 2;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    try {
      const res = await fetch(url, {
        method: opts.method || 'GET',
        signal: opts.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(getOperatorId() ? { 'X-Operator-Id': getOperatorId() } : {}),
          ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });

      if (res.ok) {
        setApiDown(false);
        if (res.status === 204) return undefined as T;
        return (await res.json()) as T;
      }

      let message = `请求失败（HTTP ${res.status}）`;
      try {
        const data = await res.json();
        if (data?.error) message = data.error;
      } catch { /* 非 JSON 错误体 */ }

      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      if (retryable && attempt < maxRetry) {
        lastError = new ApiError(message, res.status);
        await sleep(backoffMs(attempt));
        continue;
      }
      throw new ApiError(message, res.status);
    } catch (e) {
      // 主动取消（组件卸载等）不重试、不提示
      if ((e as Error)?.name === 'AbortError') throw e;
      if (e instanceof ApiError) throw e; // 业务错误（含不可重试 HTTP 错误）

      lastError = e;
      if (attempt < maxRetry) {
        await sleep(backoffMs(attempt));
        continue;
      }
      const err = new ApiError('网络连接异常：已自动重试 2 次仍无法连接本地接口服务', 0);
      (err as Error & { cause?: unknown }).cause = e;
      if (setApiDown(true)) {
        toast.error('离线提示：无法连接本地接口服务，已重试 2 次。请确认后端已启动（npm run server / npm run dev）。');
      }
      throw err;
    }
  }
  throw lastError;
}

// 生成幂等键（每次填报会话一个；重试复用同一键，服务端保证只落一条）
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `k-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
