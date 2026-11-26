import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createHash } from 'node:crypto';

vi.mock('../src/services/emailService.js', () => ({
  assertResetEmailConfigured: vi.fn(),
  sendPasswordResetEmail: vi.fn()
}));

import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { query, closeDb } from '../src/database/db.js';
import { runMigrations } from '../src/database/migrate.js';
import { seedDatabase } from '../src/database/seed.js';
import { generateToken } from '../src/services/authService.js';
import { sendPasswordResetEmail, assertResetEmailConfigured } from '../src/services/emailService.js';
import { retrieveContext, chatWithRAG } from '../src/services/ragService.js';

describe('Security and RAG regressions', () => {
  let adminToken;
  let buyerToken;
  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();
    const admin = await query("SELECT * FROM profiles WHERE role = 'admin' LIMIT 1");
    const buyer = await query("SELECT * FROM profiles WHERE role = 'buyer' LIMIT 1");
    adminToken = generateToken(admin.rows[0]);
    buyerToken = generateToken(buyer.rows[0]);
  }, 30000);
  afterAll(async () => { await closeDb(); });
  beforeEach(() => { vi.clearAllMocks(); });

  it('disables demo switching by default and in production even when flagged', async () => {
    const first = await request(app).post('/api/v1/auth/switch-account').send({ accountId: 'ADM-001' });
    expect(first.status).toBe(404);
    const previous = { mode: env.NODE_ENV, flag: env.ENABLE_DEMO_ACCOUNTS };
    try {
      env.NODE_ENV = 'production';
      env.ENABLE_DEMO_ACCOUNTS = true;
      const res = await request(app).post('/api/v1/auth/switch-account').send({ accountId: 'ADM-001' });
      expect(res.status).toBe(404);
    } finally {
      env.NODE_ENV = previous.mode;
      env.ENABLE_DEMO_ACCOUNTS = previous.flag;
    }
  });

  it('rejects unauthenticated and buyer writes to AI configuration and digest', async () => {
    for (const route of ['config-keys', 'sync-digest']) {
      const anonymous = await request(app).post(`/api/v1/ai/rag/${route}`).send({});
      expect(anonymous.status).toBe(401);
      const buyer = await request(app).post(`/api/v1/ai/rag/${route}`).set('Authorization', `Bearer ${buyerToken}`).send({});
      expect(buyer.status).toBe(403);
    }
  });

  it('rejects login for an account without a password hash', async () => {
    await query("INSERT INTO profiles (id,email,full_name,role) VALUES ('NO-HASH','nohash@example.test','No Hash','buyer')");
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'nohash@example.test', password: 'anything' });
    expect(res.status).toBe(401);
    expect(res.body.data?.token).toBeUndefined();
  });

  it('validates recovery inputs instead of returning fake success', async () => {
    expect((await request(app).post('/api/v1/auth/forgot-password').send({})).status).toBe(400);
    expect((await request(app).post('/api/v1/auth/reset-password').send({})).status).toBe(400);
    const longPassword = await request(app).post('/api/v1/auth/reset-password').send({ token: 'a'.repeat(64), newPassword: 'ế'.repeat(30) });
    expect(longPassword.status).toBe(400);
  });

  it('reports missing email setup consistently for known and unknown addresses', async () => {
    assertResetEmailConfigured.mockImplementationOnce(() => {
      const error = new Error('Email not configured'); error.statusCode = 503; throw error;
    });
    const res = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'unknown@example.test' });
    expect(res.status).toBe(503);
  });

  it('resets the password, stores only a hash, invalidates old JWTs and refuses token reuse', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({ name: 'Reset Test', email: 'reset@example.test', password: 'old-password' });
    expect(reg.status).toBe(201);
    const oldToken = reg.body.data.token;
    const forgot = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'reset@example.test' });
    expect(forgot.status).toBe(200);
    expect(sendPasswordResetEmail).toHaveBeenCalledOnce();
    const [email, token] = sendPasswordResetEmail.mock.calls[0];
    expect(email).toBe('reset@example.test');
    expect(forgot.text).not.toContain(token);
    const stored = await query('SELECT token_hash FROM password_reset_tokens WHERE user_id = $1', [reg.body.data.user.id]);
    expect(stored.rows[0].token_hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(stored.rows[0].token_hash).not.toBe(token);
    const changed = await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'new-password' });
    expect(changed.status).toBe(200);
    expect((await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'another-password' })).status).toBe(400);
    expect((await request(app).post('/api/v1/auth/login').send({ email, password: 'old-password' })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ email, password: 'new-password' })).status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${oldToken}`)).status).toBe(401);
  });

  it('rejects expired tokens and returns the same public message for unknown emails', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({ name: 'Expired Test', email: 'expired@example.test', password: 'old-password' });
    const known = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'expired@example.test' });
    const token = sendPasswordResetEmail.mock.calls[0][1];
    await query("UPDATE password_reset_tokens SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1", [reg.body.data.user.id]);
    const expired = await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'new-password' });
    expect(expired.status).toBe(400);
    const unknown = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'absent@example.test' });
    expect(unknown.body).toEqual(known.body);
    expect(sendPasswordResetEmail).toHaveBeenCalledOnce();
  });

  it('filters over-budget variants before ranking, including exact boundary values', async () => {
    await query("INSERT INTO products (id,name,slug,is_published) VALUES ('BUDGET-TEST','Budget Phone','budget-phone',TRUE)");
    await query(`INSERT INTO product_variants (id,product_id,price,stock_quantity,is_active) VALUES
      ('BUDGET-LOW','BUDGET-TEST',9000000,2,TRUE),
      ('BUDGET-EDGE','BUDGET-TEST',10000000,2,TRUE),
      ('BUDGET-HIGH','BUDGET-TEST',10500000,2,TRUE)`);
    const docs = await retrieveContext('tu van dien thoai duoi 10 trieu', { topK: 100 });
    const products = docs.filter(doc => doc.type === 'product');
    expect(products.some(doc => doc.id === 'BUDGET-TEST' && doc.price === 9000000)).toBe(true);
    expect(products.every(doc => doc.price < 10000000)).toBe(true);
  });

  it('does not restore out-of-budget products through the no-results fallback', async () => {
    const result = await chatWithRAG({ query: 'tu van may duoi 0,001 trieu' });
    expect(result.engine).toBe('budget-filter');
    expect(result.sources).toEqual([]);
    expect(result.answer).toContain('Không tìm thấy');
  });
});
