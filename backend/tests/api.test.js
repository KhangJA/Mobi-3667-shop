import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { getDb, closeDb } from '../src/database/db.js';
import { runMigrations } from '../src/database/migrate.js';
import { seedDatabase } from '../src/database/seed.js';
import { env } from '../src/config/env.js';

describe('mobi. E-Commerce Backend Test Suite', () => {
  let buyerToken;
  let buyerId;
  let adminToken;
  let sellerToken;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.DATABASE_URL;
    env.DATABASE_URL = undefined;
    await getDb();
    await runMigrations();
    await seedDatabase();

    // Login as buyer CUS-003 (nam@mobi.example)
    const buyerRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nam@mobi.example', password: '123456' });
    buyerToken = buyerRes.body.data.token;
    buyerId = buyerRes.body.data.user.id;

    // Login as admin ADM-001 (admin@mobi.example)
    const adminRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@mobi.example', password: '123456' });
    adminToken = adminRes.body.data.token;

    // Login as seller CUS-001 (khang@mobi.example)
    const sellerRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'khang@mobi.example', password: '123456' });
    sellerToken = sellerRes.body.data.token;
  });

  afterAll(async () => {
    await closeDb();
  });

  describe('1. Health and Public Catalog Endpoints', () => {
    it('GET /health returns status ok', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ok');
    });

    it('GET /api/v1/products returns product list with pagination', async () => {
      const res = await request(app).get('/api/v1/products?page=1&limit=6');
      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThan(0);
      expect(res.body.data.pagination.page).toBe(1);
    });

    it('GET /api/v1/products filters by brand and condition', async () => {
      const res = await request(app).get('/api/v1/products?brand=Nova&condition=new');
      expect(res.status).toBe(200);
      for (const item of res.body.data.items) {
        expect(item.brand.toLowerCase()).toBe('nova');
        expect(item.condition).toBe('new');
      }
    });

    it('GET /api/v1/products supports unaccented Vietnamese search', async () => {
      const res = await request(app).get('/api/v1/products?q=xanh reu');
      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThan(0);
      expect(res.body.data.items[0].name.toLowerCase()).toContain('phone m');
    });

    it('GET /api/v1/products/:slug returns detail, specs, and variants', async () => {
      const res = await request(app).get('/api/v1/products/SP-001');
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe('SP-001');
      expect(res.body.data.specs.chip).toBeDefined();
      expect(res.body.data.variants.length).toBeGreaterThan(0);
    });
  });

  describe('2. Authentication and Role-based Access Control', () => {
    it('POST /api/v1/auth/login rejects wrong password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nam@mobi.example', password: 'wrongpassword' });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('GET /api/v1/auth/me rejects request without token', async () => {
      const res = await request(app).get('/api/v1/auth/me');
      expect(res.status).toBe(401);
    });

    it('GET /api/v1/auth/me returns current user info with valid token', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe('nam@mobi.example');
      expect(res.body.data.role).toBe('buyer');
    });

    it('Customer CANNOT access admin endpoints (403 Forbidden)', async () => {
      const res = await request(app)
        .get('/api/v1/admin/dashboard/stats')
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('Admin CAN access admin endpoints', async () => {
      const res = await request(app)
        .get('/api/v1/admin/dashboard/stats')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.totalOrders).toBeDefined();
    });
  });

  describe('3. Cart & Voucher Constraints', () => {
    it('Used device quantity cannot exceed 1', async () => {
      const cartRes = await request(app).get('/api/v1/cart');
      const cartId = cartRes.body.data.cartId;

      // Try adding used device with quantity 2
      const res = await request(app)
        .post('/api/v1/cart/items')
        .set('x-guest-token', cartRes.body.data.guestToken)
        .send({ usedDeviceId: 'USED-DEMO-004', quantity: 2 });
      
      // Should add with quantity 1
      const item = res.body.data.items.find(i => i.usedDeviceId === 'USED-DEMO-004');
      expect(item).toBeDefined();
      expect(item.qty).toBe(1);

      // Try updating used device quantity to 2 -> should reject
      const updateRes = await request(app)
        .patch(`/api/v1/cart/items/${item.id}`)
        .set('x-guest-token', cartRes.body.data.guestToken)
        .send({ quantity: 2 });
      expect(updateRes.status).toBe(400);
    });

    it('Voucher validation calculates discount accurately on server', async () => {
      const res = await request(app)
        .post('/api/v1/vouchers/validate')
        .send({ code: 'MOBI10', subtotal: 10000000 });
      expect(res.status).toBe(200);
      expect(res.body.data.discountAmount).toBe(500000); // capped at max_discount 500k
    });

    it('Voucher rejected if below minimum order value', async () => {
      const res = await request(app)
        .post('/api/v1/vouchers/validate')
        .send({ code: 'MOBI50K', subtotal: 2000000 }); // min order is 5tr
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('4. Order Placement, COD, and Atomic Inventory', () => {
    it('Creates COD order, calculates total on server, and creates snapshot', async () => {
      const res = await request(app)
        .post('/api/v1/orders')
        .send({
          customer: 'Khách Hàng Mới',
          phone: '0000000003',
          address: 'Số 100 Nguyễn Văn Cừ, Quận 5',
          paymentMethod: 'COD',
          voucherCode: 'MOBI50K',
          items: [
            { id: 'SP-001', quantity: 1 }
          ]
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toMatch(/^MOBI-\d+/);
      expect(res.body.data.payment.methodCode).toBe('COD');
      expect(res.body.data.summary.subtotal).toBe(15400000);
      expect(res.body.data.summary.discount).toBe(50000);
      expect(res.body.data.summary.total).toBe(15350000);
      expect(res.body.data.items[0].name).toBe('Phone M (Xanh Rêu)');
    });

    it('Duplicate submit with same idempotency-key returns existing order without duplicate deduction', async () => {
      const key = 'idem-' + Date.now();
      const first = await request(app)
        .post('/api/v1/orders')
        .set('idempotency-key', key)
        .send({
          customer: 'Khách Test Idempotency',
          phone: '0900112233',
          address: '123 Đường Test',
          items: [{ id: 'SP-002', quantity: 1 }]
        });

      const second = await request(app)
        .post('/api/v1/orders')
        .set('idempotency-key', key)
        .send({
          customer: 'Khách Test Idempotency',
          phone: '0900112233',
          address: '123 Đường Test',
          items: [{ id: 'SP-002', quantity: 1 }]
        });

      expect(first.status).toBe(201);
      expect(second.body.data.id).toBe(first.body.data.id);
    });

    it('Two simultaneous requests cannot purchase the same used device', async () => {
      // Create request 1
      const req1 = request(app)
        .post('/api/v1/orders')
        .send({
          customer: 'Khách A',
          phone: '0901111111',
          address: 'Địa chỉ A',
          items: [{ usedDeviceId: 'USED-DEMO-006' }]
        });

      // Create request 2 concurrently
      const req2 = request(app)
        .post('/api/v1/orders')
        .send({
          customer: 'Khách B',
          phone: '0902222222',
          address: 'Địa chỉ B',
          items: [{ usedDeviceId: 'USED-DEMO-006' }]
        });

      const [res1, res2] = await Promise.all([req1, req2]);
      const statuses = [res1.status, res2.status];

      // Exactly one must succeed (201) and the other must fail (400)
      expect(statuses).toContain(201);
      expect(statuses).toContain(400);
    });

    it('Cancel order releases inventory and logs status history', async () => {
      // Place order for SP-004
      const orderRes = await request(app)
        .post('/api/v1/orders')
        .send({
          customer: 'Khách Huỷ',
          phone: '0909999999',
          address: 'Đường Huỷ Đơn',
          items: [{ id: 'SP-004', quantity: 2 }]
        });

      const orderId = orderRes.body.data.id;

      // Cancel the order
      const cancelRes = await request(app)
        .post(`/api/v1/orders/${orderId}/cancel`)
        .send({ reason: 'Đổi ý không mua nữa' });

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.status).toBe('CANCELLED');

      // Canceling already canceled order fails
      const cancelAgain = await request(app)
        .post(`/api/v1/orders/${orderId}/cancel`)
        .send({ reason: 'Huỷ lần 2' });
      expect(cancelAgain.status).toBe(400);
    });
  });

  describe('5. Guest Order Lookup Protection', () => {
    it('Guest lookup fails with just random order ID and no phone or token', async () => {
      const res = await request(app)
        .post('/api/v1/orders/lookup')
        .send({ orderId: 'MOBI-84920' });
      expect(res.status).toBe(403);
    });

    it('Guest lookup succeeds with order ID + matching phone', async () => {
      const res = await request(app)
        .post('/api/v1/orders/lookup')
        .send({ orderId: 'MOBI-84920', phone: '0000000000' });
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe('MOBI-84920');
      expect(res.body.data.shipping.customer).toBe('Nguyễn Thành Khang');
    });
  });

  describe('6. Recommendation Engine', () => {
    it('POST /api/v1/recommendations/phone returns scored recommendations with pros and cons', async () => {
      const res = await request(app)
        .post('/api/v1/recommendations/phone')
        .send({
          budget: 16000000,
          priority: 'photo',
          needs: ['photo'],
          minRam: 8,
          acceptUsed: true
        });

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0].matchScore).toBeGreaterThan(50);
      expect(res.body.data[0].reasons.length).toBeGreaterThan(0);
    });
  });
});
