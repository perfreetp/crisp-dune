/**
 * 统一响应包络与错误处理: { code, message, data }
 */
export function ok(res, data = null, httpStatus = 200) {
  return res.status(httpStatus).json({ code: 0, message: 'ok', data });
}

export class ApiError extends Error {
  constructor(httpStatus, message, code) {
    super(message);
    this.httpStatus = httpStatus;
    this.code = code ?? httpStatus;
  }
}

export function fail(res, err) {
  if (err instanceof ApiError) {
    return res.status(err.httpStatus).json({ code: err.code, message: err.message, data: null });
  }
  // node:sqlite 约束错误等
  if (err && err.code && String(err.code).startsWith('SQLITE_')) {
    return res.status(409).json({ code: 409, message: `数据冲突: ${err.message}`, data: null });
  }
  console.error('[unhandled]', err);
  return res.status(500).json({ code: 500, message: err.message || '服务器内部错误', data: null });
}
