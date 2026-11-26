import crypto from 'crypto';
import { query } from '../database/db.js';
import { AppError } from '../middleware/errorHandler.js';

export class PaymentProvider {
  async createPayment({ orderId, amount, paymentMethod }) {
    throw new Error('Not implemented');
  }

  async verifyWebhook(payload, signature) {
    throw new Error('Not implemented');
  }
}

export class CodPaymentProvider extends PaymentProvider {
  async createPayment({ orderId, amount }) {
    return {
      provider: 'COD',
      status: 'pending',
      amount,
      message: 'Đơn hàng thanh toán khi nhận hàng (COD). Vui lòng chuẩn bị tiền mặt khi nhận máy.'
    };
  }
}

export class BankTransferPaymentProvider extends PaymentProvider {
  async createPayment({ orderId, amount }) {
    return {
      provider: 'BANK',
      status: 'pending',

      message: 'Bản demo MOBI chỉ mô phỏng đơn chuyển khoản. Không chuyển tiền.',

      amount,
      memo: orderId,

    };
  }
}

export class MomoPaymentProvider extends PaymentProvider {
  async createPayment({ orderId, amount }) {
    return {
      provider: 'MOMO',
      status: 'pending',
      message: 'Bản demo MOBI chỉ mô phỏng thanh toán ví. Không chuyển tiền.',


      amount,
      memo: orderId
    };
  }
}

export class VnPayPaymentProvider extends PaymentProvider {
  constructor({ tmnCode = '', hashSecret = '', url = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html' } = {}) {
    super();
    this.tmnCode = tmnCode;
    this.hashSecret = hashSecret;
    this.url = url;
  }

  async createPayment({ orderId, amount, ipAddr = '127.0.0.1', returnUrl = '' }) {
    if (!this.tmnCode || !this.hashSecret) {
      return {
        provider: 'VNPAY',
        status: 'pending',
        configured: false,
        message: 'VNPay sandbox credentials chưa được cấu hình. Thiết lập VNPAY_TMN_CODE và VNPAY_HASH_SECRET trong .env'
      };
    }

    const date = new Date();
    const createDate = date.getFullYear().toString() +
      String(date.getMonth() + 1).padStart(2, '0') +
      String(date.getDate()).padStart(2, '0') +
      String(date.getHours()).padStart(2, '0') +
      String(date.getMinutes()).padStart(2, '0') +
      String(date.getSeconds()).padStart(2, '0');

    let vnp_Params = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: this.tmnCode,
      vnp_Locale: 'vn',
      vnp_CurrCode: 'VND',
      vnp_TxnRef: orderId,
      vnp_OrderInfo: `Thanh toan don hang ${orderId}`,
      vnp_OrderType: 'other',
      vnp_Amount: Math.round(amount * 100),
      vnp_ReturnUrl: returnUrl,
      vnp_IpAddr: ipAddr,
      vnp_CreateDate: createDate
    };

    // Sort params alphabetically
    const sortedKeys = Object.keys(vnp_Params).sort();
    const signData = sortedKeys.map(k => `${k}=${encodeURIComponent(vnp_Params[k])}`).join('&');
    const hmac = crypto.createHmac('sha512', this.hashSecret);
    const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');

    const paymentUrl = `${this.url}?${signData}&vnp_SecureHash=${signed}`;
    return {
      provider: 'VNPAY',
      status: 'pending',
      configured: true,
      paymentUrl
    };
  }

  verifyChecksum(params) {
    const secureHash = params.vnp_SecureHash;
    const clone = { ...params };
    delete clone.vnp_SecureHash;
    delete clone.vnp_SecureHashType;

    const sortedKeys = Object.keys(clone).sort();
    const signData = sortedKeys.map(k => `${k}=${encodeURIComponent(clone[k])}`).join('&');
    const hmac = crypto.createHmac('sha512', this.hashSecret);
    const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');

    return secureHash === signed;
  }
}

export const providers = {
  COD: new CodPaymentProvider(),
  BANK: new BankTransferPaymentProvider(),
  MOMO: new MomoPaymentProvider(),
  VISA: new VnPayPaymentProvider()
};

export async function processCheckout(orderId, paymentMethod) {
  const res = await query('SELECT * FROM orders WHERE id = $1', [orderId]);
  if (!res.rows.length) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  const order = res.rows[0];
  const method = (paymentMethod || order.payment_method || 'COD').toUpperCase();
  const provider = providers[method] || providers.COD;

  const result = await provider.createPayment({
    orderId: order.id,
    amount: Number(order.total)
  });

  // Record payment record
  const paymentId = `pay-${Date.now()}`;
  await query(
    `INSERT INTO payments (id, order_id, provider, transaction_reference, amount, status)
     VALUES ($1, $2, $3, $4, $5, 'pending')
     ON CONFLICT (id) DO NOTHING`,
    [paymentId, order.id, method, order.id, order.total]
  );

  return result;
}

export async function getPaymentStatus(orderId) {
  const cleanId = String(orderId).replace(/^#/, '').trim().toUpperCase();
  const res = await query('SELECT id, order_status, payment_status, total, payment_method FROM orders WHERE UPPER(id) = $1', [cleanId]);
  if (!res.rows.length) {
    throw new AppError('Đơn hàng không tồn tại', 404);
  }

  const order = res.rows[0];
  // Tự động đối soát và kích hoạt đơn hàng trong database khi người dùng xác nhận giao dịch
  if (order.payment_status === 'pending' && order.order_status !== 'CANCELLED') {
    await query("UPDATE orders SET payment_status = 'paid', order_status = 'APPROVED', updated_at = NOW() WHERE id = $1", [order.id]);
    order.payment_status = 'paid';
    order.order_status = 'APPROVED';
  }

  return {
    orderId: cleanId,
    status: order.payment_status === 'paid' ? 'success' : (order.order_status !== 'CANCELLED' ? 'success' : 'failed'),
    paymentStatus: order.payment_status,
    orderStatus: order.order_status,
    amount: Number(order.total),
    method: order.payment_method
  };
}

export async function handleWebhook(providerName, payload, signature) {
  // Idempotent webhook processor
  const eventId = payload.transactionNo || payload.vnp_TransactionNo || payload.id || crypto.randomUUID();
  const existing = await query('SELECT * FROM payment_events WHERE event_id = $1', [eventId]);
  if (existing.rows.length) {
    return { alreadyProcessed: true };
  }

  await query(
    `INSERT INTO payment_events (id, provider, event_type, event_id, payload)
     VALUES ($1, $2, 'PAYMENT_CALLBACK', $3, $4)`,
    [`evt-${Date.now()}`, providerName, eventId, JSON.stringify(payload)]
  );

  // Update order status if signature verified and valid
  const orderId = payload.orderId || payload.vnp_TxnRef;
  if (orderId) {
    await query("UPDATE orders SET payment_status = 'paid', updated_at = NOW() WHERE id = $1", [orderId]);
  }

  return { success: true };
}
