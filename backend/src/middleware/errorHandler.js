import { sendError } from '../utils/response.js';
import { env } from '../config/env.js';

export function errorHandler(err, req, res, next) {
  console.error(`[Error] ${req.method} ${req.url}:`, err);

  if (err.name === 'ZodError') {
    return sendError(res, 'Validation Error', 400, err.errors);
  }

  const statusCode = err.statusCode || err.status || 500;
  const message = err.isPublic ? err.message : (statusCode === 500 && env.NODE_ENV === 'production' ? 'Đã có lỗi xảy ra trên máy chủ.' : err.message);

  return sendError(res, message, statusCode, env.NODE_ENV === 'development' ? err.stack : undefined);
}

export class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
    this.isPublic = true;
  }
}
