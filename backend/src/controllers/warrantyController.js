import * as warrantyService from '../services/warrantyService.js';
import { sendSuccess, sendError } from '../utils/response.js';

/**
 * Controller for warranty lookup
 * Handles GET /api/v1/warranty/lookup?query=... and POST /api/v1/warranty/lookup
 */
export async function lookup(req, res, next) {
  try {
    const rawInput = req.query.query || req.query.code || req.body?.code || req.body?.query || '';
    
    const result = await warrantyService.lookupWarranty(rawInput);

    if (!result.success) {
      if (result.status === 'INVALID') {
        return res.status(400).json(result);
      }
      if (result.status === 'NOT_FOUND') {
        return res.status(404).json(result);
      }
      return sendError(res, result.message, 400);
    }

    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

