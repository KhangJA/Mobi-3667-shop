import { Router } from 'express';
import * as cartController from '../controllers/cartController.js';

const router = Router();

router.get('/', cartController.getVouchers);
router.post('/validate', cartController.validateVoucher);

export default router;
