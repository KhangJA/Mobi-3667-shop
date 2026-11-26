import { Router } from 'express';
import * as paymentController from '../controllers/paymentController.js';

const router = Router();

router.post('/checkout', paymentController.checkout);
router.get('/:id/status', paymentController.getStatus);
router.all('/providers/:provider/webhook', paymentController.handleWebhook);

export default router;
