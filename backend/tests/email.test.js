import { it, expect, vi, afterEach } from 'vitest';
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn(() => ({ sendMail: vi.fn().mockResolvedValue({}) })) } }));
import nodemailer from 'nodemailer';
import { env } from '../src/config/env.js';
import { assertResetEmailConfigured, sendPasswordResetEmail } from '../src/services/emailService.js';
const original = { ...env };
afterEach(() => { Object.assign(env, original); vi.clearAllMocks(); });

it('rejects missing configuration without sending email', async () => {
  env.SMTP_HOST = undefined;
  await expect(sendPasswordResetEmail('test@example.test', 'a'.repeat(64))).rejects.toMatchObject({ statusCode: 503 });
  expect(nodemailer.createTransport).not.toHaveBeenCalled();
});

it('requires HTTPS reset links in production', () => {
  Object.assign(env, { NODE_ENV: 'production', SMTP_HOST: 'smtp.example.test', SMTP_FROM: 'no-reply@example.test', PUBLIC_APP_URL: 'http://example.test' });
  expect(() => assertResetEmailConfigured()).toThrow('HTTPS');
});

it('uses SMTP with STARTTLS and a token fragment, without real email delivery', async () => {
  Object.assign(env, { SMTP_HOST: 'smtp.example.test', SMTP_PORT: 587, SMTP_SECURE: false, SMTP_FROM: 'no-reply@example.test', PUBLIC_APP_URL: 'http://localhost:5000' });
  const token = 'b'.repeat(64);
  await sendPasswordResetEmail('test@example.test', token);
  expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({ requireTLS: true, disableFileAccess: true, disableUrlAccess: true }));
  const transport = nodemailer.createTransport.mock.results[0].value;
  expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({
    to: 'test@example.test',
    text: expect.stringContaining(`/reset-password.html#token=${token}`)
  }));
});
