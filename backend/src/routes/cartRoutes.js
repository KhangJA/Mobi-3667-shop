import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as cartController from '../controllers/cartController.js';
import { optionalAuth } from '../middleware/auth.js';

const router = Router();

// Anti-spam rate limit for cart write operations (prevent rapid click flooding DB)
const cartMutationLimiter = rateLimit({
  windowMs: 5 * 1000, // 5 seconds window
  max: 15, // allow normal burst & automated tests, block aggressive spam loops
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Thao tác quá nhanh! Vui lòng chờ vài giây để hệ thống đồng bộ giỏ hàng.'
  }
});

router.use(optionalAuth);

router.get('/', cartController.getCart);
router.post('/items', cartMutationLimiter, cartController.addItem);
router.post('/items/bulk-delete', cartMutationLimiter, cartController.removeMultipleItems);
router.patch('/items/:id', cartMutationLimiter, cartController.updateItem);
router.delete('/items/:id', cartMutationLimiter, cartController.removeItem);

export default router;
