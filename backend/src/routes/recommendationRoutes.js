import { Router } from 'express';
import { recommendPhones } from '../services/recommendationService.js';
import { sendSuccess } from '../utils/response.js';

const router = Router();

router.post('/phone', async (req, res, next) => {
  try {
    const results = await recommendPhones(req.body);
    return sendSuccess(res, results, 'Gợi ý điện thoại phù hợp theo nhu cầu');
  } catch (err) {
    next(err);
  }
});

export default router;
