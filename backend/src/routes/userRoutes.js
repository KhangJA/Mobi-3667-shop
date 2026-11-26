import { Router } from 'express';
import { z } from 'zod';
import * as authController from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { query } from '../database/db.js';
import { sendSuccess, sendError } from '../utils/response.js';

const router = Router();

router.use(authenticate);

router.patch('/me', authController.updateProfile);
router.post('/me/change-password', authController.changePassword);

// Addresses CRUD
router.get('/me/addresses', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC',
      [req.user.id]
    );
    return sendSuccess(res, result.rows, 'Lấy danh sách địa chỉ thành công');
  } catch (err) {
    next(err);
  }
});

const addressSchema = {
  body: z.object({
    recipient_name: z.string().min(2),
    phone: z.string().min(9),
    province: z.string().optional(),
    district: z.string().optional(),
    ward: z.string().optional(),
    address_line: z.string().min(5),
    note: z.string().optional(),
    is_default: z.boolean().optional()
  })
};

router.post('/me/addresses', validate(addressSchema), async (req, res, next) => {
  try {
    const { recipient_name, phone, province, district, ward, address_line, note, is_default } = req.body;
    const id = `addr-${Date.now()}`;

    if (is_default) {
      await query('UPDATE addresses SET is_default = FALSE WHERE user_id = $1', [req.user.id]);
    }

    const result = await query(
      `INSERT INTO addresses (id, user_id, recipient_name, phone, province, district, ward, address_line, note, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [id, req.user.id, recipient_name, phone, province, district, ward, address_line, note, !!is_default]
    );

    return sendSuccess(res, result.rows[0], 'Thêm địa chỉ thành công', 201);
  } catch (err) {
    next(err);
  }
});

router.patch('/me/addresses/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    // Ensure user owns this address
    const check = await query('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    if (!check.rows.length) {
      return sendError(res, 'Không tìm thấy địa chỉ', 404);
    }

    const { recipient_name, phone, province, district, ward, address_line, note, is_default } = req.body;

    if (is_default) {
      await query('UPDATE addresses SET is_default = FALSE WHERE user_id = $1', [req.user.id]);
    }

    const result = await query(
      `UPDATE addresses
       SET recipient_name = COALESCE($3, recipient_name),
           phone = COALESCE($4, phone),
           province = COALESCE($5, province),
           district = COALESCE($6, district),
           ward = COALESCE($7, ward),
           address_line = COALESCE($8, address_line),
           note = COALESCE($9, note),
           is_default = COALESCE($10, is_default),
           updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [id, req.user.id, recipient_name, phone, province, district, ward, address_line, note, is_default]
    );

    return sendSuccess(res, result.rows[0], 'Cập nhật địa chỉ thành công');
  } catch (err) {
    next(err);
  }
});

router.delete('/me/addresses/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query('DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING id', [id, req.user.id]);
    if (!result.rows.length) {
      return sendError(res, 'Không tìm thấy địa chỉ', 404);
    }
    return sendSuccess(res, null, 'Xoá địa chỉ thành công');
  } catch (err) {
    next(err);
  }
});

export default router;
