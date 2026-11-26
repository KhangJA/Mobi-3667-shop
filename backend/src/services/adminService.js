import { query, transaction } from '../database/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { formatOrderDTO } from './orderService.js';
import { formatUserDTO, USER_TIERS, USER_ROLES } from './authService.js';

export async function getDashboardStats(sellerId = null) {
  let orders = [];
  let products = [];
  let variants = [];

  if (sellerId) {
    const ordersRes = await query(`
      SELECT DISTINCT o.* FROM orders o
      JOIN order_items oi ON oi.order_id = o.id
      LEFT JOIN product_variants pv ON oi.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE p.seller_id = $1
    `, [sellerId]);
    orders = ordersRes.rows;

    const productsRes = await query('SELECT * FROM products WHERE seller_id = $1', [sellerId]);
    products = productsRes.rows;

    const variantsRes = await query(`
      SELECT pv.* FROM product_variants pv
      JOIN products p ON pv.product_id = p.id
      WHERE p.seller_id = $1
    `, [sellerId]);
    variants = variantsRes.rows;
  } else {
    const ordersRes = await query('SELECT * FROM orders');
    orders = ordersRes.rows;

    const productsRes = await query('SELECT * FROM products');
    products = productsRes.rows;

    const variantsRes = await query('SELECT * FROM product_variants');
    variants = variantsRes.rows;
  }

  const totalOrders = orders.length;
  const pendingOrders = orders.filter(o => o.order_status === 'PENDING').length;
  const shippingOrders = orders.filter(o => ['APPROVED', 'SHIPPING'].includes(o.order_status)).length;
  const deliveredOrders = orders.filter(o => o.order_status === 'DELIVERED').length;
  const cancelledOrders = orders.filter(o => o.order_status === 'CANCELLED').length;

  const liveOrders = orders.filter(o => o.order_status !== 'CANCELLED');
  const totalRevenue = liveOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const estimatedProfit = Math.round(totalRevenue * 0.22);

  const totalProducts = products.length;
  const lowStockCount = variants.filter(v => Number(v.stock_quantity) <= 5).length;

  return {
    sellerId,
    totalOrders,
    pendingOrders,
    shippingOrders,
    deliveredOrders,
    cancelledOrders,
    totalRevenue,
    estimatedProfit,
    totalProducts,
    lowStockCount
  };
}

export async function getAllAdminOrders(filters = {}) {
  const { status, method, q, sellerId, page = 1, limit = 20 } = filters;
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Number(limit) || 20);
  const offset = (pageNum - 1) * limitNum;

  let baseQuery = 'SELECT DISTINCT o.* FROM orders o';
  const queryParams = [];

  if (sellerId) {
    baseQuery += `
      JOIN order_items oi ON oi.order_id = o.id
      LEFT JOIN product_variants pv ON oi.variant_id = pv.id
      LEFT JOIN products p ON pv.product_id = p.id
      WHERE p.seller_id = $1
    `;
    queryParams.push(sellerId);
  }

  baseQuery += ' ORDER BY o.created_at DESC';
  const res = await query(baseQuery, queryParams);
  let list = res.rows;

  if (status && status !== 'all') {
    list = list.filter(o => o.order_status === status.toUpperCase());
  }

  if (method && method !== 'all') {
    list = list.filter(o => o.payment_method.toUpperCase() === method.toUpperCase());
  }

  if (q && q.trim()) {
    const cleanQ = q.trim().toLowerCase();
    list = list.filter(o =>
      `${o.id} ${o.recipient_name} ${o.recipient_phone} ${o.shipping_address}`.toLowerCase().includes(cleanQ)
    );
  }

  const totalItems = list.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / limitNum));
  const paged = list.slice(offset, offset + limitNum);

  const formatted = [];
  for (const o of paged) {
    const itemsRes = await query(`
      SELECT oi.*, 
             pv.stock_quantity as variant_stock,
             ud.status as device_status
      FROM order_items oi
      LEFT JOIN product_variants pv ON oi.variant_id = pv.id
      LEFT JOIN used_devices ud ON oi.used_device_id = ud.id
      WHERE oi.order_id = $1
    `, [o.id]);
    const histRes = await query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY occurred_at DESC', [o.id]);
    formatted.push(formatOrderDTO(o, itemsRes.rows, histRes.rows));
  }

  return {
    items: formatted,
    pagination: {
      page: pageNum,
      limit: limitNum,
      totalItems,
      totalPages
    }
  };
}

export async function updateOrderStatus(orderId, newStatus, staffName = 'Quản trị viên', options = {}) {
  const cleanId = String(orderId).replace(/^#/, '').trim().toUpperCase();
  const statusCode = newStatus.toUpperCase();
  const { carrier: optCarrier, trackingCode: optTrackingCode, note: optNote } = options;

  return await transaction(async (tx) => {
    const res = await tx('SELECT * FROM orders WHERE UPPER(id) = $1 FOR UPDATE', [cleanId]);
    if (!res.rows.length) throw new AppError('Đơn hàng không tồn tại', 404);

    const order = res.rows[0];
    const oldStatus = order.order_status;

    if (oldStatus === 'DELIVERED' || oldStatus === 'CANCELLED') {
      throw new AppError(`Đơn hàng #${order.id} đã ở trạng thái "${oldStatus === 'DELIVERED' ? 'Hoàn thành' : 'Đã huỷ'}". Đây là trạng thái kết thúc, không thể chỉnh sửa trạng thái nữa!`, 400);
    }

    let trackingCode = optTrackingCode || order.tracking_code;
    let carrier = optCarrier || order.shipping_carrier;

    if (optCarrier) carrier = optCarrier;
    if (optTrackingCode) trackingCode = optTrackingCode;

    if (statusCode === 'SHIPPING' && (!trackingCode || trackingCode === 'Chưa cấp mã')) {
      trackingCode = optTrackingCode || `GHTK-${Math.floor(1000000 + Math.random() * 9000000)}`;
      if (!carrier || carrier === 'Đang chờ điều phối') {
        carrier = optCarrier || 'Giao Hàng Tiết Kiệm (GHTK Express)';
      }
    }

    let title = `Cập nhật trạng thái sang ${statusCode}`;
    let desc = optNote || `Trạng thái đơn hàng đã được cập nhật bởi ${staffName}.`;

    if (statusCode === 'APPROVED') {
      title = 'Shop đã duyệt & hoàn tất kiểm định máy';
      desc = optNote || 'Kỹ thuật viên đã kiểm tra ngoại hình, pin và niêm phong hộp.';
    } else if (statusCode === 'SHIPPING') {
      title = 'Đang giao hàng';
      desc = optNote || `Bàn giao cho ${carrier} (Mã vận đơn: ${trackingCode}).`;
    } else if (statusCode === 'DELIVERED') {
      title = 'Giao hàng thành công';
      desc = optNote || 'Khách hàng đã nhận máy. Bảo hành điện tử chính thức kích hoạt.';

      // Tự động cộng tích lũy chi tiêu và nâng hạng thành viên (VIP / VVIP / SVVIP)
      if (order.user_id && oldStatus !== 'DELIVERED') {
        const uRes = await tx('SELECT id, total_spent, tier FROM profiles WHERE id = $1 FOR UPDATE', [order.user_id]);
        if (uRes.rows.length) {
          const newSpent = Number(uRes.rows[0].total_spent || 0) + Number(order.total || 0);
          let newTier = uRes.rows[0].tier || 'NORMAL';
          if (newSpent >= 100000000) newTier = 'SVVIP';
          else if (newSpent >= 50000000 && newTier !== 'SVVIP') newTier = 'VVIP';
          else if (newSpent >= 15000000 && !['VVIP', 'SVVIP'].includes(newTier)) newTier = 'VIP';

          await tx('UPDATE profiles SET total_spent = $2, tier = $3, updated_at = NOW() WHERE id = $1', [order.user_id, newSpent, newTier]);
        }
      }
    } else if (statusCode === 'CANCELLED') {
      title = 'Đơn hàng đã huỷ';
      desc = optNote || 'Đơn hàng đã huỷ bởi quản trị viên.';

      // Release inventory if not already released
      if (!order.inventory_released_at) {
        const itemsRes = await tx('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
        for (const it of itemsRes.rows) {
          if (it.used_device_id) {
            await tx("UPDATE used_devices SET status = 'available', updated_at = NOW() WHERE id = $1", [it.used_device_id]);
          } else if (it.variant_id) {
            await tx("UPDATE product_variants SET stock_quantity = stock_quantity + $2, updated_at = NOW() WHERE id = $1", [it.variant_id, it.quantity]);
          }
        }
        await tx('UPDATE orders SET inventory_released_at = NOW() WHERE id = $1', [order.id]);
      }
    }

    await tx(
      `UPDATE orders 
       SET order_status = $2, tracking_code = $3, shipping_carrier = $4, updated_at = NOW()
       WHERE id = $1`,
      [order.id, statusCode, trackingCode, carrier]
    );

    if (oldStatus !== statusCode || optNote || carrier !== order.shipping_carrier || trackingCode !== order.tracking_code) {
      await tx(
        `INSERT INTO order_status_history (id, order_id, from_status, to_status, title, description, performed_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [`hist-${Date.now()}`, order.id, oldStatus, statusCode, title, desc, staffName]
      );
    }

    const updatedRes = await tx('SELECT * FROM orders WHERE id = $1', [order.id]);
    const items = await tx(`
      SELECT oi.*, 
             pv.stock_quantity as variant_stock,
             ud.status as device_status
      FROM order_items oi
      LEFT JOIN product_variants pv ON oi.variant_id = pv.id
      LEFT JOIN used_devices ud ON oi.used_device_id = ud.id
      WHERE oi.order_id = $1
    `, [order.id]);
    const hist = await tx('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY occurred_at DESC', [order.id]);

    return formatOrderDTO(updatedRes.rows[0], items.rows, hist.rows);
  });
}

export async function createProduct(payload) {
  const {
    name,
    category = 'Điện thoại',
    storage = '128GB',
    price,
    oldPrice = null,
    stock = 10,
    status = 'Đang bán',
    theme = 'theme-sage',
    description = '',
    image = null,
    thumbnail_url = null,
    sellerId = null
  } = payload;

  const id = `SP-${Date.now().toString().slice(-4)}`;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const finalThumb = image || thumbnail_url || null;

  return await transaction(async (tx) => {
    // Check or find category
    let catId = 'cat-new-phones';
    if (category && (category.includes('cũ') || category.includes('used'))) {
      catId = 'cat-used-phones';
    }

    await tx(
      `INSERT INTO products (id, category_id, name, slug, description, is_published, theme, thumbnail_url, sold_count, seller_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9)`,
      [id, catId, name, slug, description, status !== 'Ẩn', theme, finalThumb, sellerId]
    );

    const variantId = `VAR-${id}`;
    const storageGb = parseInt(String(storage).replace(/\D/g, '')) || 128;
    await tx(
      `INSERT INTO product_variants (id, product_id, sku, storage_gb, price, compare_at_price, stock_quantity, condition, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)`,
      [variantId, id, `SKU-${id}`, storageGb, price, oldPrice, stock, catId === 'cat-used-phones' ? 'used' : 'new']
    );

    return { id, name, slug, price, stock, status, theme, thumbnail_url: finalThumb };
  });
}

export async function updateProduct(id, payload) {
  const { name, price, oldPrice, stock, status, theme, description, storage, image, thumbnail_url } = payload;
  const finalThumb = image || thumbnail_url;

  return await transaction(async (tx) => {
    const prodRes = await tx('SELECT * FROM products WHERE id = $1', [id]);
    if (!prodRes.rows.length) throw new AppError('Sản phẩm không tồn tại', 404);

    if (name || description || theme || status !== undefined || finalThumb !== undefined) {
      await tx(
        `UPDATE products
         SET name = COALESCE($2, name),
             description = COALESCE($3, description),
             theme = COALESCE($4, theme),
             thumbnail_url = COALESCE($5, thumbnail_url),
             is_published = CASE WHEN $6 = 'Ẩn' THEN FALSE ELSE TRUE END,
             updated_at = NOW()
         WHERE id = $1`,
        [id, name, description, theme, finalThumb, status]
      );
    }

    if (price !== undefined || stock !== undefined || oldPrice !== undefined || storage !== undefined) {
      const storageGb = storage ? parseInt(String(storage).replace(/\D/g, '')) : undefined;
      await tx(
        `UPDATE product_variants
         SET price = COALESCE($2, price),
             compare_at_price = COALESCE($3, compare_at_price),
             stock_quantity = COALESCE($4, stock_quantity),
             storage_gb = COALESCE($5, storage_gb),
             updated_at = NOW()
         WHERE product_id = $1`,
        [id, price, oldPrice, stock, storageGb]
      );
    }

    return { id, updated: true };
  });
}

export async function deleteProduct(id) {
  await query('DELETE FROM products WHERE id = $1', [id]);
  return { id, deleted: true };
}

export async function getAllUsers() {
  const res = await query('SELECT * FROM profiles ORDER BY joined_at DESC');
  return res.rows.map(p => formatUserDTO(p));
}

export async function updateUserRoleTier(userId, { role, tier }) {
  const res = await query(
    `UPDATE profiles 
     SET role = COALESCE($2, role),
         tier = COALESCE($3, tier),
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [userId, role, tier]
  );
  if (!res.rows.length) throw new AppError('Không tìm thấy người dùng', 404);
  return formatUserDTO(res.rows[0]);
}
