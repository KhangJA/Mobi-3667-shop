import { Router } from 'express';
import * as adminController from '../controllers/adminController.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

// Protect all admin routes: only seller or admin can access
router.use(authenticate, requireRole('admin', 'seller'));

router.get('/dashboard/stats', adminController.getDashboardStats);
router.get('/orders', adminController.getOrders);
router.patch('/orders/:id/status', adminController.updateOrderStatus);

router.post('/products', adminController.createProduct);
router.patch('/products/:id', adminController.updateProduct);
router.delete('/products/:id', adminController.deleteProduct);

// User role management: reading allowed for admin and seller, updating restricted to admin
router.get('/users', requireRole('admin', 'seller'), adminController.getUsers);
router.patch('/users/:id/role-tier', requireRole('admin'), adminController.updateUserRoleTier);

export default router;
