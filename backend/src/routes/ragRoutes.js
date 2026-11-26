import { Router } from 'express';
import * as ragController from '../controllers/ragController.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

router.post('/chat', ragController.chat);
router.post('/compare', ragController.compare);
router.get('/knowledge', ragController.getKnowledgeBase);
router.post('/sync-digest', authenticate, requireRole('admin'), ragController.syncDigest);
router.post('/config-keys', authenticate, requireRole('admin'), ragController.updateConfigKeys);

export default router;
