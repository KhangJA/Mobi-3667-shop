import { Router } from 'express';
import { z } from 'zod';
import * as authController from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { env } from '../config/env.js';
import rateLimit from 'express-rate-limit';

const router = Router();
const recoveryLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10,
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Quá nhiều yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau.' }
});

const registerSchema = {
  body: z.object({
    name: z.string().min(2, 'Họ và tên phải có ít nhất 2 ký tự'),
    email: z.string().email('Địa chỉ email không hợp lệ'),
    phone: z.string().optional().default(''),
    password: z.string().min(6, 'Mật khẩu phải từ 6 ký tự trở lên'),
    role: z.enum(['buyer', 'seller']).optional().default('buyer'),
    sellerType: z.string().optional().nullable(),
    shopName: z.string().optional().nullable(),
    idCardNumber: z.string().optional().nullable(),
    taxCode: z.string().optional().nullable(),
    bankAccount: z.string().optional().nullable(),
    bankName: z.string().optional().nullable(),
    warehouseAddress: z.string().optional().nullable(),
    address: z.string().optional().nullable()
  })
};

const loginSchema = {
  body: z.object({
    email: z.string().min(2, 'Vui lòng nhập email hoặc tên tài khoản'),
    password: z.string().min(1, 'Vui lòng nhập mật khẩu')
  })
};

router.post('/register', validate(registerSchema), authController.register);
router.post('/login', validate(loginSchema), authController.login);
router.post('/logout', authController.logout);
router.get('/me', authenticate, authController.getMe);
router.post('/switch-account', (req, res, next) => {
  const isLoopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  if (env.NODE_ENV !== 'development' || !env.ENABLE_DEMO_ACCOUNTS || !isLoopback) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy chức năng' });
  }
  next();
}, authController.switchAccount);
router.post('/forgot-password', recoveryLimiter, validate({ body: z.object({ email: z.string().email().max(160) }) }), authController.forgotPassword);
router.post('/reset-password', recoveryLimiter, validate({ body: z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  newPassword: z.string().min(8).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Mật khẩu tối đa 72 byte UTF-8')
}) }), authController.resetPassword);

export default router;
