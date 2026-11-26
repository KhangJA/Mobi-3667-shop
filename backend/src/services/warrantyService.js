import { query } from '../database/db.js';

/**
 * Validate warranty lookup query
 */
export function validateQuery(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') {
    return {
      isValid: false,
      reason: 'EMPTY',
      message: 'Vui lòng nhập số IMEI (15 chữ số) hoặc Mã đơn hàng (#MOBI-xxxxx).'
    };
  }

  const trimmed = rawInput.trim();
  const cleanCode = trimmed.replace(/^#/, '').trim();

  // If query is too short (e.g. "#M", "12", "abc")
  if (cleanCode.length < 5) {
    return {
      isValid: false,
      reason: 'INVALID_FORMAT',
      message: `Mã tra cứu "${trimmed}" không đúng định dạng. Vui lòng nhập đúng 15 chữ số IMEI (vd: 356891094829102) hoặc Mã đơn hàng đầy đủ (vd: #MOBI-35725).`
    };
  }

  // Reject invalid characters (must be alphanumeric or dashes)
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanCode)) {
    return {
      isValid: false,
      reason: 'INVALID_CHARACTERS',
      message: `Mã tra cứu "${trimmed}" chứa ký tự không hợp lệ. Vui lòng chỉ sử dụng chữ cái, số và dấu gạch nối.`
    };
  }

  return {
    isValid: true,
    rawQuery: trimmed,
    cleanCode: cleanCode.toUpperCase()
  };
}

/**
 * Format date to Vietnamese string DD/MM/YYYY
 */
function formatDateVN(dateInput) {
  if (!dateInput) return 'N/A';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return 'N/A';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Lookup warranty by code (IMEI, orderId, or unitCode)
 */
export async function lookupWarranty(rawInput) {
  const validation = validateQuery(rawInput);
  if (!validation.isValid) {
    return {
      success: false,
      status: 'INVALID',
      message: validation.message
    };
  }

  const { rawQuery, cleanCode } = validation;
  const now = new Date();

  // 1. Check in warranties table
  const warrantyRes = await query(
    `SELECT * FROM warranties 
     WHERE UPPER(code) = $1 
        OR UPPER(imei) = $1 
        OR UPPER(order_id) = $1
        OR UPPER(REPLACE(code, '#', '')) = $1
     LIMIT 1`,
    [cleanCode]
  );

  if (warrantyRes.rows && warrantyRes.rows.length > 0) {
    const item = warrantyRes.rows[0];
    const endDate = new Date(item.warranty_end_date);
    const purchaseDate = new Date(item.purchase_date);
    const diffMs = endDate.getTime() - now.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    const isOverdue = diffDays < 0;

    const status = isOverdue ? 'EXPIRED' : 'ACTIVE';
    const statusLabel = isOverdue ? 'Đã hết hạn bảo hành' : 'Còn hạn bảo hành';

    return {
      success: true,
      status,
      statusLabel,
      message: isOverdue 
        ? `Thiết bị đã hết hạn bảo hành vào ngày ${formatDateVN(endDate)} (Quá hạn ${Math.abs(diffDays)} ngày). mobi. vẫn hỗ trợ vệ sinh máy, cài phần mềm trọn đời và giảm 15% phí sửa chữa linh kiện chính hãng.`
        : `Thiết bị hợp lệ: Còn hạn bảo hành đến ngày ${formatDateVN(endDate)} (Còn ${diffDays} ngày).`,
      data: {
        query: rawQuery,
        code: item.code,
        imei: item.imei || 'Đang cập nhật',
        orderId: item.order_id || null,
        productName: item.product_name,
        modelName: item.model_name || item.product_name,
        color: item.color || 'Tiêu chuẩn',
        storage: item.storage || 'Tiêu chuẩn',
        condition: item.condition === 'used' ? 'Máy cũ Like New 99%' : 'Máy mới 100% (Nguyên seal)',
        batteryHealth: item.battery_health ? `${item.battery_health}%` : '100%',
        customerName: item.customer_name ? item.customer_name.replace(/(?<=.).(?=.*@)/g, '*') : 'Khách hàng mobi.',
        customerPhone: item.customer_phone ? item.customer_phone.replace(/(\d{3})\d{4}(\d{3})/, '$1****$2') : 'N/A',
        purchaseDate: formatDateVN(purchaseDate),
        warrantyEndDate: formatDateVN(endDate),
        daysRemaining: Math.max(0, diffDays),
        daysOverdue: Math.max(0, -diffDays),
        warrantyType: item.warranty_type || 'Bảo Hành Toàn Diện 12 Tháng (Nguồn & Màn hình)',
        returnPeriodDays: item.return_period_days || 30,
        inspectionStatus: `Đạt ${item.inspection_passed_steps || 18}/18 tiêu chuẩn xuất xưởng mobi. Certified`,
        serviceCenters: item.service_centers || 'Bất kỳ chi nhánh nào trong 4 chi nhánh của hệ thống mobi.',
        notes: item.notes || null
      }
    };
  }

  // 2. Check in orders table
  const orderRes = await query(
    `SELECT o.*, 
            oi.product_name, 
            oi.variant_name, 
            oi.price as item_price
     FROM orders o
     LEFT JOIN order_items oi ON o.id = oi.order_id
     WHERE UPPER(o.id) = $1 
        OR UPPER(REPLACE(o.id, '#', '')) = $1
     LIMIT 1`,
    [cleanCode]
  );

  if (orderRes.rows && orderRes.rows.length > 0) {
    const ord = orderRes.rows[0];
    const purchaseDate = new Date(ord.created_at);
    // Standard warranty: 12 months for new orders
    const endDate = new Date(purchaseDate.getTime() + 365 * 24 * 60 * 60 * 1000);
    const diffMs = endDate.getTime() - now.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    const isOverdue = diffDays < 0;

    const status = isOverdue ? 'EXPIRED' : 'ACTIVE';
    const statusLabel = isOverdue ? 'Đã hết hạn bảo hành' : 'Còn hạn bảo hành';

    return {
      success: true,
      status,
      statusLabel,
      message: isOverdue 
        ? `Đơn hàng #${ord.id} đã hết hạn bảo hành vào ngày ${formatDateVN(endDate)} (Quá hạn ${Math.abs(diffDays)} ngày).`
        : `Đơn hàng #${ord.id} hợp lệ: Còn hạn bảo hành đến ngày ${formatDateVN(endDate)} (Còn ${diffDays} ngày).`,
      data: {
        query: rawQuery,
        code: ord.id,
        imei: 'Kích hoạt theo đơn hàng',
        orderId: ord.id,
        productName: ord.product_name || 'Sản phẩm tại mobi.',
        modelName: ord.product_name || 'Thiết bị thông minh mobi.',
        color: ord.variant_name || 'Tiêu chuẩn',
        storage: 'Tiêu chuẩn',
        condition: 'Máy chính hãng mobi.',
        batteryHealth: '100%',
        customerName: ord.recipient_name ? ord.recipient_name.slice(0, 3) + '***' : 'Khách hàng',
        customerPhone: ord.recipient_phone ? ord.recipient_phone.replace(/(\d{3})\d{4}(\d{3})/, '$1****$2') : 'N/A',
        purchaseDate: formatDateVN(purchaseDate),
        warrantyEndDate: formatDateVN(endDate),
        daysRemaining: Math.max(0, diffDays),
        daysOverdue: Math.max(0, -diffDays),
        warrantyType: 'Bảo Hành Toàn Diện 12 Tháng (Nguồn & Màn hình)',
        returnPeriodDays: 30,
        inspectionStatus: 'Đạt 18/18 tiêu chuẩn xuất xưởng mobi. Certified',
        serviceCenters: 'Bất kỳ chi nhánh nào trong 4 chi nhánh của hệ thống mobi.',
        notes: `Đơn hàng #${ord.id} - Trạng thái: ${ord.order_status || 'Hoàn tất'}`
      }
    };
  }

  // 3. Check in used_devices table
  const usedRes = await query(
    `SELECT ud.*, 
            p.name as product_name, 
            pv.color, 
            pv.storage_gb 
     FROM used_devices ud 
     JOIN product_variants pv ON ud.variant_id = pv.id 
     JOIN products p ON pv.product_id = p.id 
     WHERE UPPER(ud.unit_code) = $1 
        OR UPPER(COALESCE(ud.serial_number, '')) = $1
     LIMIT 1`,
    [cleanCode]
  );

  if (usedRes.rows && usedRes.rows.length > 0) {
    const dev = usedRes.rows[0];
    const inspectedDate = new Date(dev.inspected_at || dev.created_at);
    const months = dev.warranty_months || 6;
    const endDate = new Date(inspectedDate.getTime() + months * 30 * 24 * 60 * 60 * 1000);
    const diffMs = endDate.getTime() - now.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    const isOverdue = diffDays < 0;

    const status = isOverdue ? 'EXPIRED' : 'ACTIVE';
    const statusLabel = isOverdue ? 'Đã hết hạn bảo hành' : 'Còn hạn bảo hành';

    return {
      success: true,
      status,
      statusLabel,
      message: isOverdue 
        ? `Thiết bị cũ #${dev.unit_code} đã hết hạn bảo hành vào ngày ${formatDateVN(endDate)}.`
        : `Thiết bị cũ #${dev.unit_code} hợp lệ: Còn hạn bảo hành đến ngày ${formatDateVN(endDate)} (Còn ${diffDays} ngày).`,
      data: {
        query: rawQuery,
        code: dev.unit_code,
        imei: dev.serial_number || dev.unit_code,
        orderId: null,
        productName: `${dev.product_name} (${dev.cosmetic_grade || '99%'})`,
        modelName: dev.product_name,
        color: dev.color || 'Tiêu chuẩn',
        storage: dev.storage_gb ? `${dev.storage_gb}GB` : 'Tiêu chuẩn',
        condition: `Máy cũ Like New ${dev.cosmetic_grade || '99%'}`,
        batteryHealth: `${dev.battery_health || 90}%`,
        customerName: 'Khách hàng mobi.',
        customerPhone: 'N/A',
        purchaseDate: formatDateVN(inspectedDate),
        warrantyEndDate: formatDateVN(endDate),
        daysRemaining: Math.max(0, diffDays),
        daysOverdue: Math.max(0, -diffDays),
        warrantyType: `Bảo Hành Tiêu Chuẩn ${months} Tháng (mobi. Care)`,
        returnPeriodDays: 30,
        inspectionStatus: 'Đạt 18/18 tiêu chuẩn xuất xưởng mobi. Certified',
        serviceCenters: 'Bất kỳ chi nhánh nào trong 4 chi nhánh của hệ thống mobi.',
        notes: dev.cosmetic_description || 'Máy nguyên zin chưa qua sửa chữa'
      }
    };
  }

  // 4. Not found
  return {
    success: false,
    status: 'NOT_FOUND',
    message: `Không tìm thấy hồ sơ bảo hành cho mã "${rawQuery}". Thiết bị chưa được kích hoạt bảo hành tại hệ thống mobi. hoặc mã chưa chính xác. Vui lòng kiểm tra lại 15 chữ số IMEI trên thân máy/vỏ hộp hoặc Mã đơn hàng #MOBI-xxxxx.`
  };
}

