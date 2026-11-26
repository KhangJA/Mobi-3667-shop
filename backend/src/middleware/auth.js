import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../database/db.js';
import { sendError } from '../utils/response.js';

export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return sendError(res, 'Yêu cầu đăng nhập để thực hiện thao tác này', 401);
    }

    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET);
    } catch (err) {
      return sendError(res, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn', 401);
    }

    // Always fetch latest profile from database to ensure fresh role and permissions
    const result = await query('SELECT * FROM profiles WHERE id = $1', [decoded.id || decoded.sub]);
    if (!result.rows.length) {
      return sendError(res, 'Tài khoản không tồn tại trên hệ thống', 401);
    }

    if (Number(decoded.ver || 0) !== Number(result.rows[0].auth_version || 0)) {
      return sendError(res, 'Phiên đăng nhập đã hết hiệu lực, vui lòng đăng nhập lại', 401);
    }

    req.user = result.rows[0];
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      try {
        const decoded = jwt.verify(token, env.JWT_SECRET);
        const result = await query('SELECT * FROM profiles WHERE id = $1', [decoded.id || decoded.sub]);
        if (result.rows.length && Number(decoded.ver || 0) === Number(result.rows[0].auth_version || 0)) {
          req.user = result.rows[0];
        }
      } catch (e) {
        // Ignore invalid token in optional auth
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 'Yêu cầu đăng nhập', 401);
    }
    if (!roles.includes(req.user.role)) {
      return sendError(res, 'Bạn không có quyền truy cập chức năng này', 403);
    }
    next();
  };
}
