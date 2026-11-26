import { Router } from 'express';
import { z } from 'zod';
import * as orderController from '../controllers/orderController.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const createOrderSchema = {
  body: z.object({
    id: z.string().optional(),
    orderId: z.string().optional(),
    recipientName: z.string().optional(),
    customer: z.string().optional(),
    recipientPhone: z.string().optional(),
    phone: z.string().optional(),
    recipientEmail: z.string().optional(),
    email: z.string().optional(),
    shippingAddress: z.string().optional(),
    address: z.string().optional(),
    shippingNote: z.string().optional(),
    note: z.string().optional(),
    paymentMethod: z.string().optional(),
    payment: z.string().optional(),
    voucherCode: z.string().optional(),
    voucher: z.string().optional(),
    items: z.array(z.any()).min(1, 'Đơn hàng phải có ít nhất 1 sản phẩm')
  })
};

// Create order: guest or authenticated user
router.post('/', optionalAuth, validate(createOrderSchema), orderController.createOrder);

// Customer's order list
router.get('/', authenticate, orderController.getMyOrders);

// Guest order lookup
router.post('/lookup', orderController.lookupOrder);

// Order detail
router.get('/:id', optionalAuth, orderController.getOrderDetail);

// Cancel order
router.post('/:id/cancel', optionalAuth, orderController.cancelOrder);

// Support request
router.post('/:id/support', optionalAuth, orderController.submitSupport);

export default router;
