import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { runMigrations } from '../src/database/migrate.js';
import { seedDatabase } from '../src/database/seed.js';
import { closeDb } from '../src/database/db.js';

describe('mobi. AI RAG (Retrieval-Augmented Generation) Test Suite', () => {
  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();
  }, 30000);

  afterAll(async () => {
    await closeDb();
  });

  it('GET /api/v1/ai/rag/knowledge returns indexed policies and live product corpus', async () => {
    const res = await request(app).get('/api/v1/ai/rag/knowledge');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.policiesCount).toBeGreaterThan(0);
    expect(res.body.data.productsCount).toBeGreaterThan(0);
  });

  it('POST /api/v1/ai/rag/chat answers general greeting with suggestions', async () => {
    const res = await request(app)
      .post('/api/v1/ai/rag/chat')
      .send({ message: '' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.answer).toBeDefined();
    expect(res.body.data.suggestedFollowUps.length).toBeGreaterThan(0);
    expect(res.body.data.intent).toBe('greeting');
  });

  it('POST /api/v1/ai/rag/chat retrieves store policy for warranty questions', async () => {
    const res = await request(app)
      .post('/api/v1/ai/rag/chat')
      .send({ message: 'Chính sách bảo hành đổi trả máy cũ và máy mới thế nào?' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.answer.toLowerCase()).toContain('bảo hành');
    expect(res.body.data.sources.some(s => s.type === 'policy')).toBe(true);
  });

  it('POST /api/v1/ai/rag/chat retrieves live product specs for gaming recommendation', async () => {
    const res = await request(app)
      .post('/api/v1/ai/rag/chat')
      .send({ message: 'Tư vấn giúp tôi máy chơi game mượt mà tản nhiệt tốt' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.sources.some(s => s.type === 'product')).toBe(true);
  });

  it('POST /api/v1/ai/rag/compare provides comparative analysis with citations', async () => {
    const res = await request(app)
      .post('/api/v1/ai/rag/compare')
      .send({
        productIds: ['SP-001', 'SP-002', 'SP-003'],
        question: 'So sánh ưu nhược điểm giữa Phone M, Phone S Bạc và Phone X Pro'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.answer).toContain('Hiệu năng');
    expect(res.body.data.sources.length).toBeGreaterThan(0);
  });
});
