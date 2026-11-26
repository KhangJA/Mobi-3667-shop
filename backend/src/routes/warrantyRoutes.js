import { Router } from 'express';
import * as warrantyController from '../controllers/warrantyController.js';

const router = Router();

// Lookup warranty: support both GET and POST
router.get('/lookup', warrantyController.lookup);
router.post('/lookup', warrantyController.lookup);

export default router;

