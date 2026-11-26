import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

export function assertResetEmailConfigured() {
  if (!env.SMTP_HOST || !env.SMTP_FROM || !env.PUBLIC_APP_URL) {
    throw new AppError('Chức năng gửi email chưa được cấu hình. Vui lòng liên hệ quản trị viên.', 503);
  }
  if (env.NODE_ENV === 'production' && new URL(env.PUBLIC_APP_URL).protocol !== 'https:') {
    throw new AppError('Email đặt lại mật khẩu cần PUBLIC_APP_URL sử dụng HTTPS.', 503);
  }
}

export async function sendPasswordResetEmail(email, token) {
  assertResetEmailConfigured();
  const { default: nodemailer } = await import('nodemailer');
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    requireTLS: !env.SMTP_SECURE,
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
    connectionTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true
  });
  const link = new URL('/reset-password.html', env.PUBLIC_APP_URL);
  // Fragment avoids putting the secret in HTTP request logs and Referer headers.
  link.hash = new URLSearchParams({ token }).toString();
  await transport.sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject: 'Đặt lại mật khẩu MOBI',
    text: `Mở liên kết sau để đặt lại mật khẩu (hết hạn sau 15 phút):\n${link.href}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.`
  });
}
