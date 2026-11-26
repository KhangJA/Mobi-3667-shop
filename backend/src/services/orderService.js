import crypto from 'crypto';
import { query, transaction } from '../database/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { validateVoucher } from './cartService.js';

export const ORDER_STATUS = {
  PENDING: { code: 'PENDING', label: 'Chờ duyệt', step: 1 },
  APPROVED: { code: 'APPROVED', label: 'Đã duyệt', step: 2 },
  SHIPPING: { code: 'SHIPPING', label: 'Đang giao', step: 3 },
  DELIVERED: { code: 'DELIVERED', label: 'Đã giao', step: 4 },
  CANCELLED: { code: 'CANCELLED', label: 'Đã huỷ', step: 0 }
};

export const PAYMENT_METHODS = {
  COD: 'Thanh toán khi nhận hàng',
  VISA: 'Thẻ tín dụng Visa',
  MOMO: 'Ví điện tử MoMo',
  BANK: 'Chuyển khoản VietQR'
};

export function formatOrderDTO(order, items = [], history = []) {
  const statusCode = order.order_status || 'PENDING';
  const statusInfo = ORDER_STATUS[statusCode] || ORDER_STATUS.PENDING;
  const pmLabel = PAYMENT_METHODS[order.payment_method] || order.payment_method;

  const formattedItems = items.map(i => {
    let img = i.image_url || null;
    if (img && img.includes('drive.google.com/file/d/')) {
      const m = img.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (m && m[1]) img = `https://lh3.googleusercontent.com/d/${m[1]}`;
    }
    const itemStock = i.variant_stock !== undefined && i.variant_stock !== null
      ? Number(i.variant_stock)
      : (i.device_status ? (i.device_status === 'available' ? 1 : 0) : 10);

    return {
      id: i.product_id || i.id,
      productId: i.product_id,
      variantId: i.variant_id,
      usedDeviceId: i.used_device_id,
      name: i.product_name,
      variant: i.variant_name || '',
      price: Number(i.price),
      quantity: Number(i.quantity),
      qty: Number(i.quantity),
      stock: itemStock,
      stockQuantity: itemStock,
      currentStock: itemStock,
      theme: i.theme || 'theme-sage',
      imageUrl: img,
      image: img,
      thumbnail_url: img
    };
  });

  const subtotal = Number(order.subtotal);
  const discount = Number(order.discount);
  const memberDiscount = Number(order.member_discount || 0);
  const shippingFee = Number(order.shipping_fee);
  const total = Number(order.total);
  const itemCount = formattedItems.reduce((sum, it) => sum + it.quantity, 0);

  const formattedHistory = history.map(h => ({
    status: h.to_status,
    occurredAt: h.occurred_at,
    time: h.occurred_at,
    title: h.title,
    description: h.description || '',
    desc: h.description || ''
  }));

  const createdAt = order.created_at;
  const dateDisplay = new Date(createdAt).toLocaleDateString('vi-VN');

  return {
    id: order.id,
    customerId: order.user_id || 'GUEST',
    status: statusCode,
    statusLabel: statusInfo.label,
    createdAt: createdAt,
    date: dateDisplay,
    payment: {
      methodCode: order.payment_method,
      method: pmLabel,
      status: order.payment_status.toUpperCase()
    },
    shipping: {
      customer: order.recipient_name,
      phone: order.recipient_phone,
      email: order.recipient_email || '',
      address: order.shipping_address,
      carrier: order.shipping_carrier || 'GHTK Express',
      trackingCode: order.tracking_code || 'Chưa cấp mã',
      note: order.shipping_note || 'Không có ghi chú'
    },
    summary: {
      subtotal,
      discount,
      memberDiscount,
      voucherCode: order.voucher_code || null,
      shippingFee,
      total
    },
    timestamps: {
      placed: createdAt,
      approved: history.find(h => h.to_status === 'APPROVED')?.occurred_at || null,
      shipping: history.find(h => h.to_status === 'SHIPPING')?.occurred_at || null,
      completed: history.find(h => h.to_status === 'DELIVERED')?.occurred_at || null
    },
    items: formattedItems,
    itemCount,
    history: formattedHistory,
    guestLookupToken: order.guest_lookup_token,

    // Legacy flat fields for UI backward-compatibility
    customer: order.recipient_name,
    phone: order.recipient_phone,
    email: order.recipient_email || '',
    address: order.shipping_address,
    note: order.shipping_note || '',
    carrier: order.shipping_carrier || 'GHTK Express',
    trackingCode: order.tracking_code || 'Chưa cấp mã',
    method: pmLabel,
    methodCode: order.payment_method.toLowerCase(),
    subtotal,
    discount,
    total,
    totalFormatted: `${Math.round(total).toLocaleString('vi-VN')}đ`,
    logs: formattedHistory
  };
}

export const SHIPPING_CARRIERS = {
  'GHTK Express': { label: 'Giao Hàng Tiết Kiệm (2-4 ngày)', baseFee: 0, freeThreshold: 0 },
  'GHN Express': { label: 'Giao Hàng Nhanh (1-2 ngày)', baseFee: 30000, freeThreshold: 5000000 },
  'Viettel Post': { label: 'Viettel Post Bảo hiểm Đồng kiểm (1-3 ngày)', baseFee: 25000, freeThreshold: 10000000 },
  'mobi. Now 2h': { label: 'Hỏa tốc Nội thành 2 giờ (mobi. Now)', baseFee: 50000, freeThreshold: 50000000, vipFree: true }
};

export async function createOrder({
  orderId = null,
  userId = null,
  recipientName,
  recipientPhone,
  recipientEmail,
  shippingAddress,
  shippingCarrier = 'GHTK Express',
  shippingFee: requestedShippingFee = undefined,
  shippingNote,
  paymentMethod = 'COD',
  voucherCode = null,
  items = [],
  idempotencyKey = null
}) {
  if (!items.length) {
    throw new AppError('Đơn hàng phải có ít nhất 1 sản phẩm', 400);
  }

  // Idempotency check: prevent duplicate submits
  if (idempotencyKey) {
    const existing = await query('SELECT * FROM orders WHERE idempotency_key = $1', [idempotencyKey]);
    if (existing.rows.length) {
      const existingOrder = existing.rows[0];
      const itemsRes = await query('SELECT * FROM order_items WHERE order_id = $1', [existingOrder.id]);
      const histRes = await query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY occurred_at DESC', [existingOrder.id]);
      return formatOrderDTO(existingOrder, itemsRes.rows, histRes.rows);
    }
  }

  // Chặn người bán tự đặt mua sản phẩm của chính mình
  if (userId) {
    const userRoleRes = await query('SELECT role, full_name FROM profiles WHERE id = $1', [userId]);
    const userProfile = userRoleRes.rows[0];
    if (userProfile && userProfile.role === 'seller') {
      for (const it of items) {
        const prodLookup = await query(`
          SELECT p.id, p.name, p.seller_id, p.shop_name 
          FROM products p
          LEFT JOIN product_variants v ON v.product_id = p.id
          LEFT JOIN used_devices u ON u.variant_id = v.id
          WHERE p.id = $1 OR v.id = $1 OR p.slug = $1 OR u.id = $1
          LIMIT 1
        `, [it.usedDeviceId || it.variantId || it.id || it.productId || it.slug]);
        if (prodLookup.rows.length) {
          const p = prodLookup.rows[0];
          if (p.seller_id === userId || !p.seller_id) {
            throw new AppError(`Tài khoản Nhà bán hàng (${userProfile.full_name || userId}) không thể tự đặt mua sản phẩm "${p.name}" của chính cửa hàng mình!`, 400);
          }
        }
      }
    }
  }

  // Transaction for stock deduction and order snapshot
  return await transaction(async (tx) => {
    let subtotal = 0;
    const validatedItems = [];

    for (const item of items) {
      if (item.usedDeviceId) {
        // Atomic lock & reserve used device
        const usedRes = await tx(
          `SELECT u.*, v.id as var_id, v.storage_gb, v.color, p.id as p_id, p.name as p_name, p.theme, p.thumbnail_url
           FROM used_devices u
           JOIN product_variants v ON u.variant_id = v.id
           JOIN products p ON v.product_id = p.id
           WHERE u.id = $1 AND u.status = 'available'
           FOR UPDATE`,
          [item.usedDeviceId]
        );

        if (!usedRes.rows.length) {
          throw new AppError(`Chiếc máy cũ (mã ${item.usedDeviceId}) không còn khả dụng hoặc đã có người khác đặt trước`, 400);
        }

        const dev = usedRes.rows[0];
        const itemPrice = Number(dev.price);
        subtotal += itemPrice;

        // Mark as reserved
        await tx("UPDATE used_devices SET status = 'reserved', updated_at = NOW() WHERE id = $1", [dev.id]);

        validatedItems.push({
          productId: dev.p_id,
          variantId: dev.var_id,
          usedDeviceId: dev.id,
          productName: dev.p_name,
          variantName: `${dev.storage_gb}GB · Máy cũ (Pin ${dev.battery_health}%)`,
          price: itemPrice,
          quantity: 1,
          theme: dev.theme,
          imageUrl: dev.thumbnail_url || item.imageUrl || item.image || item.thumbnail_url || null
        });
      } else {
        const vId = item.variantId || item.id || item.productId;
        const requestedQty = Math.max(1, Number(item.quantity || item.qty || 1));

        let varRes = { rows: [] };
        if (vId) {
          varRes = await tx(
            `SELECT v.*, p.id as p_id, p.name as p_name, p.theme, p.thumbnail_url
             FROM product_variants v
             JOIN products p ON v.product_id = p.id
             WHERE (v.id = $1 OR v.sku = $1 OR p.id = $1 OR p.slug = $1) AND v.is_active = TRUE
             FOR UPDATE`,
            [vId]
          );
        }

        if (!varRes.rows.length && (item.productName || item.name)) {
          const pName = (item.productName || item.name).trim();
          varRes = await tx(
            `SELECT v.*, p.id as p_id, p.name as p_name, p.theme, p.thumbnail_url
             FROM product_variants v
             JOIN products p ON v.product_id = p.id
             WHERE (p.name ILIKE $1 OR p.name ILIKE $2) AND v.is_active = TRUE
             LIMIT 1
             FOR UPDATE`,
            [`%${pName.split('(')[0].trim()}%`, `%${pName}%`]
          );
        }

        if (varRes.rows.length) {
          const v = varRes.rows[0];
          if (v.stock_quantity < requestedQty) {
            throw new AppError(`Sản phẩm "${v.p_name}" không đủ số lượng tồn kho (Còn ${v.stock_quantity} máy)`, 400);
          }
          await tx(
            `UPDATE product_variants SET stock_quantity = stock_quantity - $2, updated_at = NOW() WHERE id = $1`,
            [v.id, requestedQty]
          );
          await tx(
            `UPDATE products SET sold_count = sold_count + $2, updated_at = NOW() WHERE id = $1`,
            [v.p_id, requestedQty]
          );

          // Luôn lấy giá từ DB (hoặc giá Flash Sale nếu đang kích hoạt) để chống giả mạo giá từ client
          const hasActiveFlash = v.is_flash_sale && Number(v.flash_sale_price) > 0 && (!v.flash_sale_end || new Date(v.flash_sale_end) > new Date());
          const itemPrice = hasActiveFlash ? Number(v.flash_sale_price) : Number(v.price);
          subtotal += itemPrice * requestedQty;

          validatedItems.push({
            productId: v.p_id,
            variantId: v.id,
            usedDeviceId: null,
            productName: item.productName || item.name || v.p_name,
            variantName: item.variantName || item.variant || `${v.storage_gb || '128'}GB · ${v.color || 'Tiêu chuẩn'}`,
            price: itemPrice,
            quantity: requestedQty,
            theme: v.theme || item.theme || 'theme-sage',
            imageUrl: v.thumbnail_url || item.imageUrl || item.image || null
          });
        } else {
          // Fallback: Never drop submitted items from order!
          const itemPrice = Math.max(0, Number(item.price) || 0);
          subtotal += itemPrice * requestedQty;

          validatedItems.push({
            productId: item.productId || item.id || `prod-custom-${Date.now()}`,
            variantId: item.variantId || null,
            usedDeviceId: null,
            productName: item.productName || item.name || 'Điện thoại mobi.',
            variantName: item.variantName || item.variant || 'Tiêu chuẩn',
            price: itemPrice,
            quantity: requestedQty,
            theme: item.theme || 'theme-sage',
            imageUrl: item.imageUrl || item.image || null
          });
        }
      }
    }

    // Voucher handling
    let voucherDiscount = 0;
    let appliedVoucherId = null;
    let cleanVoucherCode = null;
    if (voucherCode) {
      const vResult = await validateVoucher(voucherCode, subtotal);
      if (vResult && vResult.valid) {
        voucherDiscount = vResult.discountAmount;
        cleanVoucherCode = voucherCode.trim().toUpperCase();
        const vRec = await tx('SELECT id FROM vouchers WHERE code = $1', [cleanVoucherCode]);
        if (vRec.rows.length) {
          appliedVoucherId = vRec.rows[0].id;
          await tx('UPDATE vouchers SET used_count = used_count + 1 WHERE id = $1', [appliedVoucherId]);
        }
      }
    }

    // Membership tier discount (VIP 3% max 300k, VVIP 5% max 1M, SVVIP 10% max 2M)
    let memberDiscount = 0;
    let effectiveTier = 'NORMAL';
    if (userId) {
      const uRes = await tx('SELECT tier, total_spent FROM profiles WHERE id = $1', [userId]);
      if (uRes.rows.length) {
        const u = uRes.rows[0];
        const spent = Number(u.total_spent || 0);
        let effTier = u.tier || 'NORMAL';
        if (effTier === 'SVVIP' || spent >= 100000000) effTier = 'SVVIP';
        else if (effTier === 'VVIP' || spent >= 50000000) effTier = 'VVIP';
        else if (effTier === 'VIP' || spent >= 15000000) effTier = 'VIP';
        effectiveTier = effTier;

        if (effTier === 'VIP') memberDiscount = Math.min(300000, Math.round(subtotal * 0.03));
        else if (effTier === 'VVIP') memberDiscount = Math.min(1000000, Math.round(subtotal * 0.05));
        else if (effTier === 'SVVIP') memberDiscount = Math.min(2000000, Math.round(subtotal * 0.10));
      }
    }

    const discount = voucherDiscount + memberDiscount;
    const cleanCarrier = (shippingCarrier && String(shippingCarrier).trim()) ? String(shippingCarrier).trim() : 'GHTK Express';
    const carrierSpec = SHIPPING_CARRIERS[cleanCarrier];
    let shippingFee = 0;
    if (carrierSpec) {
      if (carrierSpec.vipFree && effectiveTier !== 'NORMAL') {
        shippingFee = 0;
      } else if (carrierSpec.freeThreshold > 0 && subtotal >= carrierSpec.freeThreshold) {
        shippingFee = 0;
      } else {
        shippingFee = carrierSpec.baseFee;
      }
    } else if (requestedShippingFee !== undefined && !Number.isNaN(Number(requestedShippingFee))) {
      shippingFee = Math.max(0, Math.min(100000, Number(requestedShippingFee)));
    }
    const total = Math.max(0, subtotal - discount + shippingFee);

    // Generate Order ID (MOBI-XXXXX) or use consistent client UID
    const finalOrderId = (orderId && /^MOBI-\d{4,6}$/i.test(orderId))
      ? orderId.toUpperCase()
      : `MOBI-${Math.floor(10000 + Math.random() * 90000)}`;
    const guestLookupToken = crypto.randomBytes(16).toString('hex');
    const paymentStatus = paymentMethod === 'COD' ? 'unpaid' : 'pending';

    const orderRes = await tx(
      `INSERT INTO orders (
        id, user_id, guest_lookup_token, recipient_name, recipient_phone, recipient_email,
        shipping_address, shipping_carrier, shipping_note, subtotal, discount, member_discount, voucher_code, shipping_fee, total,
        payment_method, payment_status, order_status, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'PENDING', $18)
      RETURNING *`,
      [
        finalOrderId, userId, guestLookupToken, recipientName, recipientPhone, recipientEmail,
        shippingAddress, cleanCarrier, shippingNote, subtotal, discount, memberDiscount, cleanVoucherCode, shippingFee, total,
        paymentMethod.toUpperCase(), paymentStatus, idempotencyKey
      ]
    );

    const createdOrder = orderRes.rows[0];

    // Snapshot order items with real product image URLs
    for (const it of validatedItems) {
      const itemId = `oi-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      await tx(
        `INSERT INTO order_items (id, order_id, product_id, variant_id, used_device_id, product_name, variant_name, price, quantity, theme, image_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [itemId, createdOrder.id, it.productId, it.variantId, it.usedDeviceId, it.productName, it.variantName, it.price, it.quantity, it.theme, it.imageUrl]
      );
    }

    // Clear user cart if authenticated
    if (userId) {
      await tx('DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id = $1)', [userId]);
    }

    // Initial Status History
    await tx(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, title, description, performed_by)
       VALUES ($1, $2, NULL, 'PENDING', 'Đặt hàng thành công', 'Hệ thống mobi. đã tiếp nhận đơn hàng của bạn.', 'Khách hàng')`,
      [`hist-${Date.now()}`, createdOrder.id]
    );

    // Voucher redemption record
    if (appliedVoucherId) {
      await tx(
        `INSERT INTO voucher_redemptions (id, voucher_id, order_id, user_id, discount_amount)
         VALUES ($1, $2, $3, $4, $5)`,
        [`vred-${Date.now()}`, appliedVoucherId, createdOrder.id, userId, discount]
      );
    }

    const itemsRes = await tx('SELECT * FROM order_items WHERE order_id = $1', [createdOrder.id]);
    const histRes = await tx('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY occurred_at DESC', [createdOrder.id]);

    return formatOrderDTO(createdOrder, itemsRes.rows, histRes.rows);
  });
}

export async function getOrderById(orderId, user = null, guestLookupToken = null) {
  const cleanId = String(orderId).replace(/^#/, '').trim().toUpperCase();
  const res = await query('SELECT * FROM orders WHERE UPPER(id) = $1', [cleanId]);
  if (!res.rows.length) {
    throw new AppError('Không tìm thấy đơn hàng này', 404);
  }

  const order = res.rows[0];

  // Authorization check:
  // - Admin & seller can view any order
  // - Buyer can view their own order
  // - Guest can view if matching guest_lookup_token or matching phone
  const isStaff = user && (user.role === 'admin' || user.role === 'seller');
  const isOwner = user && order.user_id === user.id;
  const isMatchingToken = guestLookupToken && order.guest_lookup_token === guestLookupToken;

  // 1. Chặn Buyer xem trộm đơn hàng của người khác
  if (user && user.role === 'buyer' && order.user_id && order.user_id !== user.id && !isMatchingToken) {
    throw new AppError('Bạn không có quyền truy cập đơn hàng của người dùng khác', 403);
  }

  // 2. Nếu đơn thuộc về tài khoản thành viên nhưng người tra cứu chưa đăng nhập
  if (!user && order.user_id && !isMatchingToken) {
    throw new AppError('Đơn hàng này thuộc về tài khoản thành viên. Vui lòng đăng nhập để xem chi tiết.', 401);
  }

  const itemsRes = await query(`
    SELECT oi.*, 
           pv.stock_quantity as variant_stock,
           ud.status as device_status
    FROM order_items oi
    LEFT JOIN product_variants pv ON oi.variant_id = pv.id
    LEFT JOIN used_devices ud ON oi.used_device_id = ud.id
    WHERE oi.order_id = $1
  `, [order.id]);
  const histRes = await query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY occurred_at DESC', [order.id]);

  const dto = formatOrderDTO(order, itemsRes.rows, histRes.rows);
  if (!isStaff && !isOwner && !isMatchingToken) {
    // Mask sensitive guest lookup token for unverified public view
    delete dto.guestLookupToken;
  }
  return dto;
}

export async function getMyOrders(userId, { status = 'all', page = 1, limit = 10 } = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Number(limit) || 10);
  const offset = (pageNum - 1) * limitNum;

  let countSql = 'SELECT COUNT(*) as total FROM orders WHERE user_id = $1';
  let dataSql = 'SELECT * FROM orders WHERE user_id = $1';
  const params = [userId];

  if (status && status !== 'all') {
    params.push(status.toUpperCase());
    countSql += ' AND order_status = $2';
    dataSql += ' AND order_status = $2';
  }

  dataSql += ` ORDER BY created_at DESC LIMIT ${limitNum} OFFSET ${offset}`;

  const countRes = await query(countSql, params);
  const totalItems = Number(countRes.rows[0]?.total || 0);
  const totalPages = Math.max(1, Math.ceil(totalItems / limitNum));

  const ordersRes = await query(dataSql, params);
  const formattedList = [];

  for (const o of ordersRes.rows) {
    const itemsRes = await query('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
    const histRes = await query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY occurred_at DESC', [o.id]);
    formattedList.push(formatOrderDTO(o, itemsRes.rows, histRes.rows));
  }

  return {
    items: formattedList,
    orders: formattedList,
    pagination: {
      page: pageNum,
      limit: limitNum,
      totalItems,
      totalPages
    }
  };
}

export async function cancelOrder(orderId, reason = 'Khách yêu cầu huỷ đơn', user = null) {
  const cleanId = String(orderId).replace(/^#/, '').trim().toUpperCase();

  return await transaction(async (tx) => {
    const res = await tx('SELECT * FROM orders WHERE UPPER(id) = $1 FOR UPDATE', [cleanId]);
    if (!res.rows.length) throw new AppError('Đơn hàng không tồn tại', 404);

    const order = res.rows[0];

    if (user && user.role === 'buyer' && order.user_id !== user.id) {
      throw new AppError('Bạn không có quyền huỷ đơn hàng này', 403);
    }

    if (order.order_status === 'CANCELLED') {
      throw new AppError('Đơn hàng đã được huỷ trước đó', 400);
    }

    if (['SHIPPING', 'DELIVERED'].includes(order.order_status)) {
      throw new AppError('Đơn hàng đang giao hoặc đã hoàn tất, không thể huỷ trực tiếp', 400);
    }

    // Release inventory exactly once
    if (!order.inventory_released_at) {
      const itemsRes = await tx('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
      for (const it of itemsRes.rows) {
        if (it.used_device_id) {
          // Revert used device to available
          await tx("UPDATE used_devices SET status = 'available', updated_at = NOW() WHERE id = $1", [it.used_device_id]);
        } else if (it.variant_id) {
          // Re-add stock
          await tx(
            "UPDATE product_variants SET stock_quantity = stock_quantity + $2, updated_at = NOW() WHERE id = $1",
            [it.variant_id, it.quantity]
          );
        }
      }
      await tx("UPDATE orders SET inventory_released_at = NOW() WHERE id = $1", [order.id]);
    }

    await tx(
      "UPDATE orders SET order_status = 'CANCELLED', updated_at = NOW() WHERE id = $1",
      [order.id]
    );

    await tx(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, title, description, performed_by)
       VALUES ($1, $2, $3, 'CANCELLED', 'Đơn hàng đã huỷ', $4, $5)`,
      [`hist-${Date.now()}`, order.id, order.order_status, reason, user ? user.full_name : 'Khách hàng']
    );

    const updatedRes = await tx('SELECT * FROM orders WHERE id = $1', [order.id]);
    const items = await tx('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
    const history = await tx('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY occurred_at DESC', [order.id]);

    return formatOrderDTO(updatedRes.rows[0], items.rows, history.rows);
  });
}

export async function lookupGuestOrder({ orderId, phone, guestLookupToken }) {
  const cleanId = String(orderId).replace(/^#/, '').trim().toUpperCase();
  const res = await query('SELECT * FROM orders WHERE UPPER(id) = $1', [cleanId]);
  if (!res.rows.length) {
    throw new AppError('Không tìm thấy đơn hàng với thông tin đã nhập', 404);
  }

  const order = res.rows[0];

  // Guest must provide either matching phone or valid guestLookupToken
  const cleanPhone = (phone || '').replace(/\s+/g, '');
  const orderPhone = (order.recipient_phone || '').replace(/\s+/g, '');

  const phoneMatches = cleanPhone && (orderPhone.endsWith(cleanPhone) || cleanPhone.endsWith(orderPhone));
  const tokenMatches = guestLookupToken && order.guest_lookup_token === guestLookupToken;

  if (!phoneMatches && !tokenMatches) {
    throw new AppError('Số điện thoại hoặc mã tra cứu không khớp với đơn hàng', 403);
  }

  const items = await query('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
  const history = await query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY occurred_at DESC', [order.id]);

  return formatOrderDTO(order, items.rows, history.rows);
}
