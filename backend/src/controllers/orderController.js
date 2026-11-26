import * as orderService from '../services/orderService.js';
import { sendSuccess } from '../utils/response.js';

export async function createOrder(req, res, next) {
  try {
    const userId = req.user ? req.user.id : null;
    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotencyKey;

    const payload = {
      orderId: req.body.id || req.body.orderId,
      userId,
      recipientName: req.body.customer || req.body.recipientName || (req.user ? req.user.full_name : ''),
      recipientPhone: req.body.phone || req.body.recipientPhone || (req.user ? req.user.phone : ''),
      recipientEmail: req.body.email || req.body.recipientEmail || (req.user ? req.user.email : ''),
      shippingAddress: req.body.address || req.body.shippingAddress,
      shippingCarrier: req.body.shippingCarrier || req.body.carrier || 'GHTK Express',
      shippingFee: req.body.shippingFee !== undefined ? Number(req.body.shippingFee) : undefined,
      shippingNote: req.body.note || req.body.shippingNote,
      paymentMethod: req.body.paymentMethod || req.body.payment || 'COD',
      voucherCode: req.body.voucherCode || req.body.voucher,
      items: req.body.items || [],
      idempotencyKey
    };

    const order = await orderService.createOrder(payload);
    return sendSuccess(res, order, 'Tạo đơn hàng thành công', 201);
  } catch (err) {
    next(err);
  }
}

export async function getMyOrders(req, res, next) {
  try {
    const result = await orderService.getMyOrders(req.user.id, req.query);
    return sendSuccess(res, result, 'Lấy danh sách đơn hàng thành công');
  } catch (err) {
    next(err);
  }
}

export async function getOrderDetail(req, res, next) {
  try {
    const { id } = req.params;
    const token = req.query.token || req.headers['x-lookup-token'];
    const order = await orderService.getOrderById(id, req.user, token);
    return sendSuccess(res, order, 'Lấy chi tiết đơn hàng thành công');
  } catch (err) {
    next(err);
  }
}

export async function lookupOrder(req, res, next) {
  try {
    const { orderId, id, phone, guestLookupToken, token } = req.body;
    const order = await orderService.lookupGuestOrder({
      orderId: orderId || id,
      phone,
      guestLookupToken: guestLookupToken || token
    });
    return sendSuccess(res, order, 'Tra cứu đơn hàng thành công');
  } catch (err) {
    next(err);
  }
}

export async function cancelOrder(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const order = await orderService.cancelOrder(id, reason, req.user);
    return sendSuccess(res, order, 'Huỷ đơn hàng thành công');
  } catch (err) {
    next(err);
  }
}

export async function submitSupport(req, res, next) {
  try {
    const { id } = req.params;
    const { issueType, message } = req.body;
    return sendSuccess(res, { orderId: id, status: 'received' }, 'Đã gửi yêu cầu hỗ trợ đơn hàng thành công');
  } catch (err) {
    next(err);
  }
}
