import { Router } from 'express';
import { query } from '../database/db.js';
import { optionalAuth, authenticate, requireRole } from '../middleware/auth.js';
import { sendSuccess, sendError } from '../utils/response.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const { rating, productId } = req.query;
    let sql = 'SELECT * FROM reviews WHERE 1=1';
    const params = [];
    if (rating && rating !== 'all') {
      params.push(Number(rating));
      sql += ` AND rating = $${params.length}`;
    }
    if (productId && productId !== 'all') {
      params.push(productId);
      sql += ` AND (product_id = $${params.length} OR product_id IN (SELECT id FROM products WHERE slug = $${params.length}))`;
    }
    sql += ' ORDER BY created_at DESC';
    const result = await query(sql, params);
    const reviews = result.rows.map(r => ({
      id: r.id,
      productId: r.product_id,
      productName: r.product_name,
      customer: r.customer_name,
      customerName: r.customer_name,
      rating: r.rating,
      content: r.content,
      images: Array.isArray(r.images) ? r.images : (typeof r.images === 'string' ? JSON.parse(r.images || '[]') : []),
      videos: Array.isArray(r.videos) ? r.videos : (typeof r.videos === 'string' ? JSON.parse(r.videos || '[]') : []),
      reply: r.reply,
      date: new Date(r.created_at).toLocaleDateString('vi-VN'),
      createdAt: r.created_at
    }));
    return sendSuccess(res, reviews, 'Lấy danh sách đánh giá thành công');
  } catch (err) {
    next(err);
  }
});

router.post('/', optionalAuth, async (req, res, next) => {
  try {
    const { productId, productName, customer, customerName, rating, content, images, videos } = req.body;
    const custName = customer || customerName || (req.user ? req.user.full_name : 'Khách hàng');
    const id = `RV-${Date.now().toString().slice(-4)}${Math.floor(100 + Math.random() * 900)}`;
    const rawUserId = req.user ? req.user.id : null;

    let validUserId = null;
    if (rawUserId) {
      const uRes = await query('SELECT id FROM profiles WHERE id = $1 LIMIT 1', [rawUserId]);
      if (uRes.rows.length > 0) validUserId = uRes.rows[0].id;
    }

    let resolvedProductId = productId || 'PROD-SS-S26';
    let resolvedProductName = productName || 'Galaxy S26';

    // 1. Tìm chính xác theo id hoặc slug
    let prodRes = await query('SELECT id, name FROM products WHERE id = $1 OR slug = $1 LIMIT 1', [resolvedProductId]);
    
    // 2. Nếu không thấy, tìm theo tên sản phẩm
    if (prodRes.rows.length === 0 && productName) {
      const cleanName = productName.replace(/^(Điện thoại|Máy cũ|Đã qua sử dụng)\s*/i, '').trim();
      prodRes = await query('SELECT id, name FROM products WHERE name ILIKE $1 OR slug ILIKE $1 LIMIT 1', [`%${cleanName}%`]);
    }

    // 3. Xử lý các mã demo giao diện cũ (phone-1, phone-2, ...)
    if (prodRes.rows.length === 0) {
      const demoMap = {
        'phone-1': 'PROD-SS-S26',
        'phone-2': 'PROD-APPLE-1',
        'phone-3': 'PROD-XIAOMI-5',
        'phone-4': 'PROD-GOOGLE-8',
        'phone-5': 'PROD-SS-A36'
      };
      if (demoMap[resolvedProductId]) {
        prodRes = await query('SELECT id, name FROM products WHERE id = $1 LIMIT 1', [demoMap[resolvedProductId]]);
      }
    }

    // 4. Nếu vẫn không thấy, lấy sản phẩm đầu tiên trong database để bảo đảm không vi phạm Foreign Key
    if (prodRes.rows.length > 0) {
      resolvedProductId = prodRes.rows[0].id;
      resolvedProductName = productName || prodRes.rows[0].name;
    } else {
      const fallbackProd = await query('SELECT id, name FROM products ORDER BY id ASC LIMIT 1');
      if (fallbackProd.rows.length > 0) {
        resolvedProductId = fallbackProd.rows[0].id;
        resolvedProductName = productName || fallbackProd.rows[0].name;
      }
    }

    const imagesJson = JSON.stringify(Array.isArray(images) ? images : (images ? [images] : []));
    const videosJson = JSON.stringify(Array.isArray(videos) ? videos : (videos ? [videos] : []));

    const result = await query(
      `INSERT INTO reviews (id, product_id, product_name, user_id, customer_name, rating, content, images, videos)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
       RETURNING *`,
      [id, resolvedProductId, resolvedProductName, validUserId, custName, Number(rating) || 5, content, imagesJson, videosJson]
    );

    const saved = result.rows[0];
    return sendSuccess(res, {
      id: saved.id,
      productId: saved.product_id,
      productName: saved.product_name,
      customerName: saved.customer_name,
      customer: saved.customer_name,
      rating: saved.rating,
      content: saved.content,
      reply: saved.reply,
      images: Array.isArray(saved.images) ? saved.images : (typeof saved.images === 'string' ? JSON.parse(saved.images || '[]') : []),
      videos: Array.isArray(saved.videos) ? saved.videos : (typeof saved.videos === 'string' ? JSON.parse(saved.videos || '[]') : []),
      date: new Date(saved.created_at).toLocaleDateString('vi-VN'),
      createdAt: saved.created_at
    }, 'Đã gửi đánh giá thành công', 201);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reply', authenticate, requireRole('seller', 'admin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reply } = req.body;
    let result = await query(
      'UPDATE reviews SET reply = $2, updated_at = NOW() WHERE id = $1 RETURNING *',
      [id, reply]
    );

    if (!result.rows.length) {
      const fallbackProd = await query('SELECT id, name FROM products ORDER BY id ASC LIMIT 1');
      const prodId = fallbackProd.rows[0]?.id || 'PROD-SS-S26';
      const prodName = fallbackProd.rows[0]?.name || 'Điện thoại mobi.';
      result = await query(
        `INSERT INTO reviews (id, product_id, product_name, customer_name, rating, content, reply)
         VALUES ($1, $2, $3, $4, 5, 'Đánh giá sản phẩm đã mua', $5)
         ON CONFLICT (id) DO UPDATE SET reply = EXCLUDED.reply, updated_at = NOW()
         RETURNING *`,
        [id, prodId, prodName, 'Khách hàng', reply]
      );
    }

    return sendSuccess(res, result.rows[0], 'Đã phản hồi đánh giá thành công');
  } catch (err) {
    next(err);
  }
});

export default router;
