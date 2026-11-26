import { query } from '../database/db.js';
import { AppError } from '../middleware/errorHandler.js';
import crypto from 'crypto';

export async function getOrCreateCart(userId, guestToken) {
  if (userId) {
    let res = await query('SELECT * FROM carts WHERE user_id = $1', [userId]);
    if (!res.rows.length) {
      const id = `cart-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      res = await query('INSERT INTO carts (id, user_id) VALUES ($1, $2) RETURNING *', [id, userId]);
    }
    return res.rows[0];
  }

  if (guestToken) {
    let res = await query('SELECT * FROM carts WHERE guest_token = $1', [guestToken]);
    if (!res.rows.length) {
      const id = `cart-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      res = await query('INSERT INTO carts (id, guest_token) VALUES ($1, $2) RETURNING *', [id, guestToken]);
    }
    return res.rows[0];
  }

  // Generate new guest cart
  const newGuestToken = crypto.randomBytes(16).toString('hex');
  const id = `cart-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const res = await query('INSERT INTO carts (id, guest_token) VALUES ($1, $2) RETURNING *', [id, newGuestToken]);
  return res.rows[0];
}

export async function getCartDetails(cartId) {
  const sql = `
    SELECT 
      ci.id as item_id,
      ci.quantity,
      ci.selected,
      ci.variant_id,
      ci.used_device_id,
      v.price as variant_price,
      v.condition,
      v.stock_quantity,
      v.color,
      v.storage_gb,
      v.ram_gb,
      p.id as product_id,
      p.name as product_name,
      p.slug,
      p.theme,
      p.thumbnail_url,
      u.unit_code,
      u.price as used_price,
      u.status as used_status,
      u.battery_health
    FROM cart_items ci
    LEFT JOIN product_variants v ON ci.variant_id = v.id
    LEFT JOIN products p ON v.product_id = p.id
    LEFT JOIN used_devices u ON ci.used_device_id = u.id
    WHERE ci.cart_id = $1
    ORDER BY ci.created_at DESC
  `;

  const res = await query(sql, [cartId]);

  const items = res.rows.map(r => {
    const isUsed = !!r.used_device_id;
    const price = isUsed ? Number(r.used_price || 0) : Number(r.variant_price || 0);
    const inStock = isUsed ? r.used_status === 'available' : Number(r.stock_quantity || 0) >= r.quantity;
    const variantLabel = isUsed 
      ? `${r.storage_gb || 128}GB · Máy cũ (Pin ${r.battery_health || 90}%)`
      : `${r.storage_gb || 128}GB · ${r.color || 'Tiêu chuẩn'}`;

    let thumb = r.thumbnail_url || null;
    if (thumb && thumb.includes('drive.google.com/file/d/')) {
      const m = thumb.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (m && m[1]) thumb = `https://lh3.googleusercontent.com/d/${m[1]}`;
    }

    return {
      id: r.item_id,
      productId: r.product_id,
      slug: r.slug,
      variantId: r.variant_id,
      usedDeviceId: r.used_device_id,
      name: r.product_name,
      variant: variantLabel,
      price,
      qty: r.quantity,
      quantity: r.quantity,
      selected: r.selected,
      inStock,
      theme: r.theme || 'theme-sage',
      thumbnail_url: thumb,
      image: thumb,
      unitCode: r.unit_code
    };
  });

  const selectedItems = items.filter(i => i.selected && i.inStock);
  const subtotal = selectedItems.reduce((sum, i) => sum + i.price * i.qty, 0);
  const totalItemsCount = items.reduce((sum, i) => sum + i.qty, 0);

  return {
    cartId,
    items,
    summary: {
      subtotal,
      totalItemsCount,
      selectedCount: selectedItems.length
    }
  };
}

export async function addItemToCart(cartId, { variantId, productId, id, slug, usedDeviceId, unitCode, condition, storageGb, ramGb, quantity = 1 }) {
  const usedTarget = usedDeviceId || unitCode;
  if (usedTarget || condition === 'used') {
    let devRes = null;
    if (usedTarget) {
      devRes = await query('SELECT * FROM used_devices WHERE id = $1 OR unit_code = $1', [usedTarget]);
    } else if (variantId || productId || slug || id) {
      const pid = variantId || productId || slug || id;
      devRes = await query(`
        SELECT u.* FROM used_devices u
        JOIN product_variants v ON u.variant_id = v.id
        JOIN products p ON v.product_id = p.id
        WHERE (u.variant_id = $1 OR p.id = $1 OR p.slug = $1) AND u.status = 'available'
        LIMIT 1
      `, [pid]);
    }

    if (devRes && devRes.rows.length) {
      const dev = devRes.rows[0];
      if (dev.status !== 'available') {
        throw new AppError('Chiếc máy cũ này không còn khả dụng để mua', 400);
      }
      const variant_id = dev.variant_id;
      const actualUsedDeviceId = dev.id;

      // Check if already in cart
      const existing = await query('SELECT * FROM cart_items WHERE cart_id = $1 AND used_device_id = $2', [cartId, actualUsedDeviceId]);
      if (existing.rows.length) {
        return await getCartDetails(cartId);
      }

      const itemId = `item-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      await query(
        `INSERT INTO cart_items (id, cart_id, variant_id, used_device_id, quantity, selected)
         VALUES ($1, $2, $3, $4, 1, TRUE)`,
        [itemId, cartId, variant_id, actualUsedDeviceId]
      );
      return await getCartDetails(cartId);
    }
  }

  // Resolve target identifier: could be variantId, slug, productId, or id
  const DEMO_MAP = {
    'phone-1': 'iphone-16-pro',
    'phone-2': 'galaxy-s25-ultra',
    'phone-3': 'xiaomi-14t-pro',
    'phone-4': 'pixel-9-pro',
    'phone-5': 'oppo-reno-13-pro',
    'phone-6': 'iphone-15',
    'phone-7': 'galaxy-z-fold-6',
    'phone-8': 'redmi-note-14-pro'
  };

  const candidateIds = [variantId, slug, productId, id].filter(Boolean);
  candidateIds.forEach(c => {
    if (DEMO_MAP[c]) candidateIds.push(DEMO_MAP[c]);
  });

  if (!candidateIds.length) {
    throw new AppError('Vui lòng chỉ định variantId hoặc usedDeviceId', 400);
  }

  let conditionClause = '';
  if (condition === 'new') {
    conditionClause = `AND (v.condition = 'new' OR v.condition IS NULL) AND (v.id NOT LIKE 'VAR-USED-%')`;
  } else if (condition === 'used') {
    conditionClause = `AND (v.condition = 'used' OR v.id LIKE 'VAR-USED-%')`;
  }

  let storageClause = '';
  const params = [candidateIds];
  if (storageGb) {
    params.push(Number(storageGb));
    storageClause = `AND v.storage_gb = $${params.length}`;
  }

  // Find variant: matches variant id, sku, or belongs to product by id / slug
  let varRes = await query(
    `SELECT v.* FROM product_variants v
     LEFT JOIN products p ON v.product_id = p.id
     WHERE (v.id = ANY($1) OR v.sku = ANY($1) OR p.id = ANY($1) OR p.slug = ANY($1)) 
       AND v.is_active = TRUE
       ${conditionClause}
       ${storageClause}
     ORDER BY (v.id = ANY($1)) DESC, (v.stock_quantity > 0) DESC, v.price ASC
     LIMIT 1`,
    params
  );

  if (!varRes.rows.length) {
    // Fallback without storage or condition restriction if exact match wasn't found
    const fallbackRes = await query(
      `SELECT v.* FROM product_variants v
       LEFT JOIN products p ON v.product_id = p.id
       WHERE (v.id = ANY($1) OR v.sku = ANY($1) OR p.id = ANY($1) OR p.slug = ANY($1)) AND v.is_active = TRUE
       ORDER BY (v.id = ANY($1)) DESC, (v.stock_quantity > 0) DESC, v.price ASC
       LIMIT 1`,
      [candidateIds]
    );
    if (!fallbackRes.rows.length) {
      throw new AppError('Phiên bản sản phẩm không tồn tại hoặc đã ngưng bán', 404);
    }
    varRes.rows = fallbackRes.rows;
  }

  const variant = varRes.rows[0];
  const resolvedVariantId = variant.id;

  if (variant.stock_quantity <= 0) {
    throw new AppError('Sản phẩm đã hết hàng', 400);
  }

  const qtyToAdd = Math.max(1, Number(quantity) || 1);
  const existing = await query(
    'SELECT * FROM cart_items WHERE cart_id = $1 AND variant_id = $2 AND used_device_id IS NULL',
    [cartId, resolvedVariantId]
  );

  if (existing.rows.length) {
    const newQty = Math.min(variant.stock_quantity, existing.rows[0].quantity + qtyToAdd);
    await query('UPDATE cart_items SET quantity = $2, updated_at = NOW() WHERE id = $1', [existing.rows[0].id, newQty]);
  } else {
    const itemId = `item-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    await query(
      `INSERT INTO cart_items (id, cart_id, variant_id, quantity, selected)
       VALUES ($1, $2, $3, $4, TRUE)`,
      [itemId, cartId, resolvedVariantId, Math.min(variant.stock_quantity, qtyToAdd)]
    );
  }

  return await getCartDetails(cartId);
}

export async function updateCartItem(cartId, itemId, { quantity, selected }) {
  const itemRes = await query('SELECT * FROM cart_items WHERE id = $1 AND cart_id = $2', [itemId, cartId]);
  if (!itemRes.rows.length) {
    throw new AppError('Không tìm thấy sản phẩm trong giỏ', 404);
  }

  const item = itemRes.rows[0];
  if (item.used_device_id && quantity !== undefined && quantity > 1) {
    throw new AppError('Mỗi chiếc máy cũ chỉ có số lượng duy nhất là 1', 400);
  }

  let finalQty = item.quantity;
  if (quantity !== undefined) {
    finalQty = Math.max(1, Math.min(10, Number(quantity)));
  }

  const finalSelected = selected !== undefined ? !!selected : item.selected;

  await query(
    `UPDATE cart_items SET quantity = $3, selected = $4, updated_at = NOW() WHERE id = $1 AND cart_id = $2`,
    [itemId, cartId, finalQty, finalSelected]
  );

  return await getCartDetails(cartId);
}

export async function removeCartItem(cartId, itemId) {
  await query(`
    DELETE FROM cart_items 
    WHERE cart_id = $2 
      AND (
        id = $1 
        OR variant_id = $1 
        OR used_device_id = $1 
        OR variant_id IN (
          SELECT id FROM product_variants 
          WHERE product_id = $1 
             OR product_id IN (SELECT id FROM products WHERE slug = $1)
        )
      )
  `, [itemId, cartId]);
  return await getCartDetails(cartId);
}

export async function removeMultipleCartItems(cartId, { itemIds = [], clearAll = false } = {}) {
  if (clearAll) {
    await query('DELETE FROM cart_items WHERE cart_id = $1', [cartId]);
    return await getCartDetails(cartId);
  }

  const cleanIds = Array.isArray(itemIds)
    ? itemIds.map(x => String(x || '').trim()).filter(Boolean)
    : [];

  if (cleanIds.length > 0) {
    await query(`
      DELETE FROM cart_items 
      WHERE cart_id = $1 
        AND (
          id = ANY($2)
          OR variant_id = ANY($2)
          OR used_device_id = ANY($2)
          OR variant_id IN (
            SELECT id FROM product_variants 
            WHERE product_id = ANY($2)
               OR sku = ANY($2)
               OR product_id IN (SELECT id FROM products WHERE slug = ANY($2))
          )
        )
    `, [cartId, cleanIds]);
  }

  return await getCartDetails(cartId);
}

export async function getActiveVouchers(subtotal = 0) {
  const res = await query(`
    SELECT * FROM vouchers 
    WHERE is_active = TRUE 
      AND (end_at IS NULL OR end_at > NOW())
    ORDER BY is_flash_voucher DESC, discount_value DESC
  `);

  const sub = Number(subtotal) || 0;
  return res.rows.map(v => {
    const minOrder = Number(v.min_order_value || 0);
    const maxDisc = v.max_discount ? Number(v.max_discount) : null;
    const val = Number(v.discount_value || 0);
    const limit = v.usage_limit ? Number(v.usage_limit) : 100;
    const used = Number(v.used_count || 0);
    const remaining = Math.max(0, limit - used);
    const eligible = sub >= minOrder && remaining > 0;
    const missingAmount = Math.max(0, minOrder - sub);

    let estimatedDiscount = 0;
    if (sub > 0) {
      if (v.discount_type === 'percent') {
        estimatedDiscount = Math.round(sub * (val / 100));
        if (maxDisc && estimatedDiscount > maxDisc) estimatedDiscount = maxDisc;
      } else {
        estimatedDiscount = val;
      }
      estimatedDiscount = Math.min(estimatedDiscount, sub);
    }

    return {
      id: v.id,
      code: v.code,
      title: v.title || (v.discount_type === 'percent' ? `Giảm ${val}%` : `Giảm ${val.toLocaleString('vi-VN')}đ`),
      description: v.description || (minOrder > 0 ? `Đơn tối thiểu ${minOrder.toLocaleString('vi-VN')}đ` : 'Áp dụng mọi đơn hàng'),
      discountType: v.discount_type,
      discountValue: val,
      minOrderValue: minOrder,
      maxDiscount: maxDisc,
      usageLimit: limit,
      usedCount: used,
      remainingCount: remaining,
      isFlashVoucher: Boolean(v.is_flash_voucher),
      eligible,
      missingAmount,
      estimatedDiscount
    };
  });
}

export async function validateVoucher(code, subtotal = 0) {
  if (!code) throw new AppError('Vui lòng nhập mã giảm giá', 400);

  const cleanCode = code.trim().toUpperCase();
  const res = await query('SELECT * FROM vouchers WHERE code = $1', [cleanCode]);
  if (!res.rows.length) {
    throw new AppError('Mã giảm giá không tồn tại', 400);
  }

  const voucher = res.rows[0];
  if (!voucher.is_active) {
    throw new AppError('Mã giảm giá đã tạm ngưng kích hoạt', 400);
  }

  const now = new Date();
  if (voucher.start_at && new Date(voucher.start_at) > now) {
    throw new AppError('Mã giảm giá chưa đến ngày áp dụng', 400);
  }
  if (voucher.end_at && new Date(voucher.end_at) < now) {
    throw new AppError('Mã giảm giá đã hết hạn', 400);
  }

  if (voucher.usage_limit && voucher.used_count >= voucher.usage_limit) {
    throw new AppError('Mã giảm giá đã hết lượt sử dụng', 400);
  }

  if (Number(subtotal) < Number(voucher.min_order_value)) {
    throw new AppError(`Đơn hàng phải từ ${Math.round(Number(voucher.min_order_value)).toLocaleString('vi-VN')}đ để áp dụng voucher này`, 400);
  }

  let discount = 0;
  if (voucher.discount_type === 'percent') {
    discount = Math.round(Number(subtotal) * (Number(voucher.discount_value) / 100));
    if (voucher.max_discount && discount > Number(voucher.max_discount)) {
      discount = Number(voucher.max_discount);
    }
  } else {
    discount = Number(voucher.discount_value);
  }

  discount = Math.min(discount, Number(subtotal));

  return {
    valid: true,
    code: voucher.code,
    discountType: voucher.discount_type,
    discountValue: Number(voucher.discount_value),
    discountAmount: discount,
    discount,
    voucher: {
      code: voucher.code,
      title: voucher.title || voucher.code,
      discountType: String(voucher.discount_type || 'fixed').toUpperCase(),
      discountValue: Number(voucher.discount_value),
      minOrderValue: Number(voucher.min_order_value || 0),
      maxDiscount: voucher.max_discount ? Number(voucher.max_discount) : null
    },
    message: `Đã áp dụng mã ${voucher.code} (giảm ${discount.toLocaleString('vi-VN')}đ)`
  };
}
