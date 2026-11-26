import * as paymentService from '../services/paymentService.js';
import { sendSuccess } from '../utils/response.js';

export async function checkout(req, res, next) {
  try {
    const { orderId, paymentMethod } = req.body;
    const result = await paymentService.processCheckout(orderId, paymentMethod);
    return sendSuccess(res, result, 'Khởi tạo thanh toán thành công');
  } catch (err) {
    next(err);
  }
}

export async function getStatus(req, res, next) {
  try {
    const { id } = req.params;
    const result = await paymentService.getPaymentStatus(id);
    return sendSuccess(res, result, 'Lấy trạng thái thanh toán thành công');
  } catch (err) {
    next(err);
  }
}

export async function handleWebhook(req, res, next) {
  try {
    const { provider } = req.params;
    const signature = req.headers['x-signature'] || req.query.vnp_SecureHash;
    const payload = req.method === 'GET' ? req.query : req.body;
    const result = await paymentService.handleWebhook(provider, payload, signature);
    return sendSuccess(res, result, 'Webhook processed');
  } catch (err) {
    next(err);
  }
}
