import bcrypt from 'bcryptjs';
import { query, closeDb, transaction } from './db.js';
import { runMigrations } from './migrate.js';

export async function seedDatabase(options = {}) {
  const shouldSeedSampleData = Boolean(options.sampleData || process.env.NODE_ENV === 'test' || process.argv.includes('--sample'));
  console.log(`--- Seeding Database (Sample Products/Orders/Reviews/Chats: ${shouldSeedSampleData ? 'ENABLED' : 'DISABLED - Clean DB Mode'}) ---`);
  await runMigrations();

  const passwordHash = await bcrypt.hash('123456', 10);

  await transaction(async (tx) => {
    // 1. Brands
    const brands = [
      { id: 'brand-nova', name: 'Nova', slug: 'nova' },
      { id: 'brand-orbit', name: 'Orbit', slug: 'orbit' },
      { id: 'brand-luma', name: 'Luma', slug: 'luma' },
      { id: 'brand-aster', name: 'Aster', slug: 'aster' }
    ];
    for (const b of brands) {
      await tx(`
        INSERT INTO brands (id, name, slug)
        VALUES ($1, $2, $3)
        ON CONFLICT (id) DO UPDATE SET name = $2, slug = $3
      `, [b.id, b.name, b.slug]);
    }

    // 2. Categories
    const categories = [
      { id: 'cat-new-phones', name: 'Điện thoại', slug: 'dien-thoai', description: 'Điện thoại mới chính hãng 100%' },
      { id: 'cat-used-phones', name: 'Máy đã qua sử dụng', slug: 'may-da-qua-su-dung', description: 'Điện thoại cũ kiểm định độc lập từng chiếc' }
    ];
    for (const c of categories) {
      await tx(`
        INSERT INTO categories (id, name, slug, description)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (id) DO UPDATE SET name = $2, slug = $3, description = $4
      `, [c.id, c.name, c.slug, c.description]);
    }

    // 3. Profiles - 5 Tài khoản mẫu theo yêu cầu
    const users = [
      {
        id: 'CUS-001',
        name: 'Khang',
        email: 'khang@mobi.example',
        phone: '0000000000',
        address: 'Demo address 1',
        role: 'seller',
        tier: 'VIP',
        totalSpent: 35000000,
        joinedAt: '2026-06-15T00:00:00Z'
      },
      {
        id: 'CUS-002',
        name: 'Tiên',
        email: 'tien@mobi.example',
        phone: '0000000002',
        address: 'Demo address 2',
        role: 'buyer',
        tier: 'VVIP',
        totalSpent: 65000000,
        joinedAt: '2026-08-02T00:00:00Z'
      },
      {
        id: 'CUS-003',
        name: 'Nam',
        email: 'nam@mobi.example',
        phone: '0000000003',
        address: 'Demo address 3',
        role: 'buyer',
        tier: 'NORMAL',
        totalSpent: 8500000,
        joinedAt: '2026-10-10T00:00:00Z'
      },
      {
        id: 'CUS-004',
        name: 'Duy',
        email: 'duy@mobi.example',
        phone: '0000000004',
        address: 'Demo address 4',
        role: 'buyer',
        tier: 'SVVIP',
        totalSpent: 120000000,
        joinedAt: '2026-05-01T00:00:00Z'
      },
      {
        id: 'ADM-001',
        name: 'Admin',
        email: 'admin@mobi.example',
        phone: '0000000005',
        address: 'Demo address 5',
        role: 'admin',
        tier: 'NORMAL',
        totalSpent: 0,
        joinedAt: '2026-01-01T00:00:00Z'
      }
    ];

    for (const u of users) {
      await tx(`
        INSERT INTO profiles (id, full_name, email, password_hash, phone, address, role, tier, total_spent, joined_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO UPDATE SET
          full_name = $2, email = $3, password_hash = $4, phone = $5, address = $6,
          role = $7, tier = $8, total_spent = $9, joined_at = $10
      `, [u.id, u.name, u.email, passwordHash, u.phone, u.address, u.role, u.tier, u.totalSpent, u.joinedAt]);

      // Add default address
      await tx(`
        INSERT INTO addresses (id, user_id, recipient_name, phone, address_line, is_default)
        VALUES ($1, $2, $3, $4, $5, TRUE)
        ON CONFLICT (id) DO UPDATE SET recipient_name = $3, phone = $4, address_line = $5
      `, [`addr-${u.id}`, u.id, u.name, u.phone, u.address]);
    }

    // Always seed rich Vouchers so Cart & Checkout Voucher Wallet always has data
    const defaultVouchers = [
      { id: 'v-mobi10', code: 'MOBI10', title: 'Giảm 10% tối đa 500K', description: 'Áp dụng cho mọi đơn hàng điện thoại tại mobi.', discount_type: 'percent', discount_value: 10, min_order_value: 0, max_discount: 500000, usage_limit: 100, is_flash: false },
      { id: 'v-mobi50k', code: 'MOBI50K', title: 'Giảm ngay 50.000đ', description: 'Cho đơn hàng từ 5.000.000đ trở lên', discount_type: 'fixed', discount_value: 50000, min_order_value: 5000000, max_discount: 50000, usage_limit: 200, is_flash: false },
      { id: 'v-flash300k', code: 'FLASH300K', title: '⚡ Flash Voucher Giảm 300K', description: 'Ưu đãi khung giờ vàng cho đơn từ 10.000.000đ', discount_type: 'fixed', discount_value: 300000, min_order_value: 10000000, max_discount: 300000, usage_limit: 50, is_flash: true },
      { id: 'v-vvip1m', code: 'MOBIPRO1M', title: '🔥 Siêu Voucher Giảm 1 Triệu', description: 'Dành cho đơn hàng Flagship từ 20.000.000đ', discount_type: 'fixed', discount_value: 1000000, min_order_value: 20000000, max_discount: 1000000, usage_limit: 30, is_flash: true }
    ];
    for (const v of defaultVouchers) {
      await tx(`
        INSERT INTO vouchers (id, code, title, description, discount_type, discount_value, min_order_value, max_discount, usage_limit, is_flash_voucher, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
        ON CONFLICT (id) DO UPDATE SET
          code = $2, title = $3, description = $4, discount_type = $5,
          discount_value = $6, min_order_value = $7, max_discount = $8, is_flash_voucher = $10
      `, [v.id, v.code, v.title, v.description, v.discount_type, v.discount_value, v.min_order_value, v.max_discount, v.usage_limit, v.is_flash]);
    }

    // Check if real products already exist
    const prodCountRes = await tx(`SELECT COUNT(*) as count FROM products WHERE id LIKE 'PROD-%'`);
    const hasRealProducts = Number(prodCountRes.rows[0]?.count || 0) > 0;

    // Refresh sample products on --sample/test seed, or remove them once real PROD-* catalog exists;
    // do not wipe previously seeded SP-0* demo products during normal server startup.
    if (shouldSeedSampleData || hasRealProducts) {
      await tx(`DELETE FROM products WHERE id LIKE 'SP-0%'`);
    }

    if (shouldSeedSampleData && !hasRealProducts) {
      // 4. Products & Variants & Specs & Used Devices (Only as fallback when no real products imported)
      const rawProducts = [
      {
        id: 'SP-001',
        slug: 'nova-one',
        name: 'Phone M (Xanh Rêu)',
        brand_id: 'brand-nova',
        category_id: 'cat-new-phones',
        storage_gb: 128,
        ram_gb: 8,
        color: 'Xanh rêu',
        condition: 'new',
        price: 15400000,
        oldPrice: 16900000,
        stock: 23,
        sold: 142,
        theme: 'theme-sage',
        needs: ['everyday', 'photo'],
        description: 'Màn hình OLED 6.4 inch sắc nét, thời lượng pin bền bỉ cho nhu cầu làm việc và chụp ảnh hằng ngày.',
        specs: { chip: 'Snapdragon 7+ Gen 3', screen: '6.4" OLED FHD+ 120Hz', camera: '50MP OIS + 12MP Ultra-wide', battery: '5000 mAh · Sạc 67W', os: 'Android 15' }
      },
      {
        id: 'SP-002',
        slug: 'orbit-pro',
        name: 'Phone S (Bạc)',
        brand_id: 'brand-orbit',
        category_id: 'cat-new-phones',
        storage_gb: 128,
        ram_gb: 8,
        color: 'Bạc',
        condition: 'new',
        price: 9800000,
        oldPrice: 10900000,
        stock: 3,
        sold: 310,
        theme: 'theme-lilac',
        needs: ['everyday'],
        description: 'Thiết kế mỏng nhẹ, hiệu năng ổn định và camera tự nhiên phù hợp cho người dùng trẻ.',
        specs: { chip: 'Dimensity 8200', screen: '6.55" AMOLED 120Hz', camera: '64MP OIS', battery: '4800 mAh · Sạc 45W', os: 'Android 14' }
      },
      {
        id: 'SP-003',
        slug: 'phone-x-pro-used',
        name: 'Phone X Pro (Máy cũ)',
        brand_id: 'brand-luma',
        category_id: 'cat-used-phones',
        storage_gb: 512,
        ram_gb: 12,
        color: 'Kem cát',
        condition: 'used',
        price: 9800000,
        oldPrice: 13500000,
        stock: 2,
        sold: 89,
        theme: 'theme-sand',
        needs: ['game', 'photo'],
        unitCode: 'DEMO-004',
        batteryHealth: 92,
        description: 'Hồ sơ máy cũ độc lập: Pin thực tế 92%, ngoại hình đẹp không cấn móp, đã qua 18 bước kiểm định.',
        specs: { chip: 'Snapdragon 8 Gen 2', screen: '6.7" LTPO AMOLED 120Hz', camera: '50MP Triple OIS', battery: '4700 mAh (Thực tế 92%)', os: 'Android 14' }
      },
      {
        id: 'SP-004',
        slug: 'aster-note',
        name: 'Aster Note 256GB',
        brand_id: 'brand-aster',
        category_id: 'cat-new-phones',
        storage_gb: 256,
        ram_gb: 12,
        color: 'Xanh lá',
        condition: 'new',
        price: 12990000,
        oldPrice: 14200000,
        stock: 15,
        sold: 198,
        theme: 'theme-slate',
        needs: ['game', 'everyday'],
        description: 'Hiệu năng cao cấp, tản nhiệt buồng hơi chuyên dụng cho tác vụ nặng và chơi game dài giờ.',
        specs: { chip: 'Snapdragon 8s Gen 3', screen: '6.67" AMOLED 144Hz', camera: '50MP Sony IMX890', battery: '5500 mAh · Sạc 100W', os: 'Android 15' }
      },
      {
        id: 'SP-005',
        slug: 'orbit-mini-used',
        name: 'Orbit Mini 128GB (Máy cũ)',
        brand_id: 'brand-orbit',
        category_id: 'cat-used-phones',
        storage_gb: 128,
        ram_gb: 6,
        color: 'Vàng cát',
        condition: 'used',
        price: 7390000,
        oldPrice: 8900000,
        stock: 4,
        sold: 116,
        theme: 'theme-sand',
        needs: ['everyday'],
        unitCode: 'DEMO-006',
        batteryHealth: 90,
        description: 'Nhỏ gọn vừa lòng bàn tay, pin kiểm định 90%, đầy đủ hộp và cáp sạc tiêu chuẩn.',
        specs: { chip: 'Snapdragon 778G', screen: '5.9" OLED 120Hz', camera: '50MP Dual', battery: '4300 mAh (Thực tế 90%)', os: 'Android 14' }
      },
      {
        id: 'SP-006',
        slug: 'nova-pro-max',
        name: 'Nova Pro 512GB (Đen Nhám)',
        brand_id: 'brand-nova',
        category_id: 'cat-new-phones',
        storage_gb: 512,
        ram_gb: 12,
        color: 'Đen nhám',
        condition: 'new',
        price: 15990000,
        oldPrice: 17500000,
        stock: 11,
        sold: 264,
        theme: 'theme-slate',
        needs: ['photo', 'game'],
        description: 'Dòng máy đầu bảng của Nova với cụm camera tele 5x và khung viền hợp kim bền bỉ.',
        specs: { chip: 'Snapdragon 8 Gen 3', screen: '6.78" AMOLED 2K 144Hz', camera: '50MP 1-inch sensor + 64MP Periscope', battery: '5400 mAh · Sạc 120W', os: 'Android 15' }
      },
      {
        id: 'SP-007',
        slug: 'luma-air',
        name: 'Luma Air 128GB (Tím Sương)',
        brand_id: 'brand-luma',
        category_id: 'cat-new-phones',
        storage_gb: 128,
        ram_gb: 8,
        color: 'Tím sương',
        condition: 'new',
        price: 4590000,
        oldPrice: 5290000,
        stock: 0,
        sold: 175,
        theme: 'theme-lilac',
        needs: ['everyday'],
        description: 'Lựa chọn tiết kiệm ngân sách cho nhu cầu liên lạc, học tập và giải trí cơ bản.',
        specs: { chip: 'Helio G99', screen: '6.5" IPS LCD 90Hz', camera: '50MP', battery: '5000 mAh · Sạc 33W', os: 'Android 14' }
      }
    ];

    for (const p of rawProducts) {
      const sellerId = p.seller_id || 'CUS-001';
      const shopName = p.shop_name || 'mobi. Pro Center — CN Quận 5';
      const shopLoc = p.shop_location || 'Số 227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP.HCM';

      await tx(`
        INSERT INTO products (id, brand_id, category_id, name, slug, description, is_published, featured, theme, needs, sold_count, seller_id, shop_name, shop_location)
        VALUES ($1, $2, $3, $4, $5, $6, TRUE, TRUE, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (id) DO UPDATE SET
          name = $4, slug = $5, description = $6, theme = $7, needs = $8, sold_count = $9,
          seller_id = $10, shop_name = $11, shop_location = $12
      `, [p.id, p.brand_id, p.category_id, p.name, p.slug, p.description, p.theme, JSON.stringify(p.needs), p.sold, sellerId, shopName, shopLoc]);

      const variantId = `VAR-${p.id}`;
      await tx(`
        INSERT INTO product_variants (id, product_id, sku, color, ram_gb, storage_gb, price, compare_at_price, stock_quantity, condition, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
        ON CONFLICT (id) DO UPDATE SET
          price = $7, compare_at_price = $8, stock_quantity = $9, condition = $10
      `, [variantId, p.id, `SKU-${p.id}`, p.color, p.ram_gb, p.storage_gb, p.price, p.oldPrice, p.stock, p.condition]);

      if (p.specs) {
        await tx(`
          INSERT INTO product_specs (id, product_id, chip, screen, camera, battery, os, raw_specs)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (id) DO UPDATE SET
            chip = $3, screen = $4, camera = $5, battery = $6, os = $7, raw_specs = $8
        `, [`spec-${p.id}`, p.id, p.specs.chip, p.specs.screen, p.specs.camera, p.specs.battery, p.specs.os, JSON.stringify(p.specs)]);
      }

      if (p.condition === 'used' && p.unitCode) {
        const usedId = `USED-${p.unitCode}`;
        await tx(`
          INSERT INTO used_devices (id, variant_id, unit_code, battery_health, cosmetic_grade, cosmetic_description, inspection_report, price, status)
          VALUES ($1, $2, $3, $4, '99%', 'Ngoại hình đẹp, không cấn móp, màn hình sáng đẹp nguyên bản', $5, $6, 'available')
          ON CONFLICT (id) DO UPDATE SET
            unit_code = $3, battery_health = $4, price = $6, status = 'available'
        `, [
          usedId,
          variantId,
          p.unitCode,
          p.batteryHealth,
          JSON.stringify({
            screen: 'Đạt (Zin, không trầy)',
            camera: 'Đạt (Lấy nét nhanh, kính sạch)',
            speaker: 'Đạt (Âm trong, không rè)',
            mic: 'Đạt',
            ports: 'Đạt (Type-C sạc chuẩn)',
            biometrics: 'Đạt (Vân tay & Khuôn mặt nhạy)',
            battery: `${p.batteryHealth}% dung lượng thực tế`
          }),
          p.price
        ]);
      }
    }

    // 5. Vouchers
    const vouchers = [
      { id: 'v-mobi10', code: 'MOBI10', discount_type: 'percent', discount_value: 10, min_order_value: 0, max_discount: 500000, usage_limit: 100 },
      { id: 'v-mobi50k', code: 'MOBI50K', discount_type: 'fixed', discount_value: 50000, min_order_value: 5000000, max_discount: 50000, usage_limit: 200 }
    ];
    for (const v of vouchers) {
      await tx(`
        INSERT INTO vouchers (id, code, discount_type, discount_value, min_order_value, max_discount, usage_limit, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
        ON CONFLICT (id) DO UPDATE SET code = $2, discount_type = $3, discount_value = $4
      `, [v.id, v.code, v.discount_type, v.discount_value, v.min_order_value, v.max_discount, v.usage_limit]);
    }

    // 6. Orders
    const orders = [
      {
        id: 'MOBI-84920',
        userId: 'CUS-001',
        status: 'SHIPPING',
        date: '2026-10-23T09:15:00+07:00',
        paymentMethod: 'BANK',
        paymentStatus: 'paid',
        customer: 'Nguyễn Thành Khang',
        phone: '0000000000',
        email: 'khang.nguyen@mobi.example',
        address: 'Demo address 1 (HCMUS CS1)',
        carrier: 'Giao Hàng Tiết Kiệm (GHTK Express)',
        trackingCode: 'GHTK-99284102',
        note: 'Giao trong giờ hành chính, gọi trước 15 phút.',
        subtotal: 44800000,
        discount: 0,
        shippingFee: 0,
        total: 44800000,
        items: [
          { id: 'SP-001', name: 'Phone M (Xanh Rêu)', variant: '256GB · Máy mới', price: 15400000, qty: 1, theme: 'theme-sage' },
          { id: 'SP-002', name: 'Phone S (Bạc)', variant: '128GB · Máy mới', price: 9800000, qty: 2, theme: 'theme-lilac' },
          { id: 'SP-003', name: 'Phone X Pro', variant: '512GB · Máy cũ (Pin 92%)', price: 9800000, qty: 1, theme: 'theme-sand' }
        ],
        history: [
          { status: 'SHIPPING', occurredAt: '2026-10-23T13:40:00+07:00', title: 'Đơn vị vận chuyển đã lấy hàng', desc: 'Bưu kiện đang trên đường từ Kho trung tâm Quận 1 đến Quận 5.' },
          { status: 'APPROVED', occurredAt: '2026-10-23T10:05:00+07:00', title: 'Shop đã duyệt & hoàn tất kiểm định máy', desc: 'Kỹ thuật viên đã kiểm tra ngoại hình, test pin (92%) và niêm phong hộp.' },
          { status: 'PENDING', occurredAt: '2026-10-23T09:15:00+07:00', title: 'Đặt hàng & xác nhận thanh toán thành công', desc: 'Hệ thống đã ghi nhận giao dịch VietQR Napas 247.' }
        ]
      },
      {
        id: 'MOBI-73105',
        userId: 'CUS-001',
        status: 'PENDING',
        date: '2026-10-22T16:30:00+07:00',
        paymentMethod: 'MOMO',
        paymentStatus: 'paid',
        customer: 'Nguyễn Thành Khang',
        phone: '0000000000',
        email: 'khang.nguyen@mobi.example',
        address: 'Demo address 7',
        carrier: 'Đang chờ điều phối',
        trackingCode: 'Chưa cấp mã',
        note: 'Giao tại cổng trước.',
        subtotal: 12990000,
        discount: 0,
        shippingFee: 0,
        total: 12990000,
        items: [
          { id: 'SP-004', name: 'Aster Note 256GB', variant: '256GB · Xanh lá', price: 12990000, qty: 1, theme: 'theme-slate' }
        ],
        history: [
          { status: 'PENDING', occurredAt: '2026-10-22T16:30:00+07:00', title: 'Đặt hàng thành công', desc: 'Đơn hàng đang chờ kỹ thuật viên của mobi. kiểm tra và xác nhận.' }
        ]
      },
      {
        id: 'MOBI-61904',
        userId: 'CUS-001',
        status: 'DELIVERED',
        date: '2026-10-14T11:20:00+07:00',
        paymentMethod: 'VISA',
        paymentStatus: 'paid',
        customer: 'Nguyễn Thành Khang',
        phone: '0000000000',
        email: 'khang.nguyen@mobi.example',
        address: 'Demo address 1 (HCMUS CS1)',
        carrier: 'Viettel Post',
        trackingCode: 'VTP-8837192',
        note: 'Không có ghi chú',
        subtotal: 15990000,
        discount: 50000,
        shippingFee: 0,
        total: 15940000,
        items: [
          { id: 'SP-006', name: 'Nova Pro 512GB (Đen Nhám)', variant: '512GB · Máy mới', price: 15990000, qty: 1, theme: 'theme-slate' }
        ],
        history: [
          { status: 'DELIVERED', occurredAt: '2026-10-15T10:45:00+07:00', title: 'Giao hàng thành công', desc: 'Người nhận: Nguyễn Thành Khang. Đã kích hoạt bảo hành điện tử 12 tháng.' },
          { status: 'SHIPPING', occurredAt: '2026-10-14T15:10:00+07:00', title: 'Đang giao hàng', desc: 'Bưu tá đang trên đường giao đến Quận 5.' },
          { status: 'APPROVED', occurredAt: '2026-10-14T12:00:00+07:00', title: 'Shop đã duyệt đơn', desc: 'Đã đóng gói chống sốc tiêu chuẩn mobi.' },
          { status: 'PENDING', occurredAt: '2026-10-14T11:20:00+07:00', title: 'Đặt đơn thành công', desc: 'Thanh toán qua thẻ Visa •••• 4532.' }
        ]
      },
      {
        id: 'MOBI-50218',
        userId: 'CUS-002',
        status: 'APPROVED',
        date: '2026-10-21T14:10:00+07:00',
        paymentMethod: 'VISA',
        paymentStatus: 'paid',
        customer: 'Trần Minh Ngọc',
        phone: '0000000002',
        email: 'ngoc.tran@gmail.com',
        address: 'Demo address 2',
        carrier: 'GHTK Express',
        trackingCode: 'GHTK-5021899',
        note: 'Gọi lễ tân nhận giúp',
        subtotal: 15400000,
        discount: 0,
        shippingFee: 0,
        total: 15400000,
        items: [
          { id: 'SP-001', name: 'Phone M (Xanh Rêu)', variant: '256GB · Máy mới', price: 15400000, qty: 1, theme: 'theme-sage' }
        ],
        history: [
          { status: 'APPROVED', occurredAt: '2026-10-21T15:00:00+07:00', title: 'Shop đã duyệt đơn', desc: 'Đang đóng gói bàn giao cho đơn vị vận chuyển.' },
          { status: 'PENDING', occurredAt: '2026-10-21T14:10:00+07:00', title: 'Đặt hàng thành công', desc: 'Đã xác nhận thanh toán qua thẻ Visa.' }
        ]
      },
      {
        id: 'MOBI-49811',
        userId: 'CUS-003',
        status: 'DELIVERED',
        date: '2026-10-19T08:45:00+07:00',
        paymentMethod: 'BANK',
        paymentStatus: 'paid',
        customer: 'Lê Hoàng Nam',
        phone: '0000000003',
        email: 'nam.le@outlook.com',
        address: 'Demo address 3',
        carrier: 'GHTK Express',
        trackingCode: 'GHTK-7712910',
        note: 'Không có ghi chú',
        subtotal: 9800000,
        discount: 0,
        shippingFee: 0,
        total: 9800000,
        items: [
          { id: 'SP-002', name: 'Phone S (Bạc)', variant: '128GB · Máy mới', price: 9800000, qty: 1, theme: 'theme-lilac' }
        ],
        history: [
          { status: 'DELIVERED', occurredAt: '2026-10-20T16:20:00+07:00', title: 'Giao hàng thành công', desc: 'Khách đã nhận và kiểm tra máy.' },
          { status: 'SHIPPING', occurredAt: '2026-10-19T14:00:00+07:00', title: 'Đang giao hàng', desc: 'Bưu kiện đang giao tại Quận 10.' },
          { status: 'APPROVED', occurredAt: '2026-10-19T09:30:00+07:00', title: 'Shop đã duyệt đơn', desc: 'Đã kiểm tra ngoại hình và đóng gói.' },
          { status: 'PENDING', occurredAt: '2026-10-19T08:45:00+07:00', title: 'Đặt hàng thành công', desc: 'Đã nhận chuyển khoản VietQR.' }
        ]
      }
    ];

    for (const o of orders) {
      await tx(`
        INSERT INTO orders (id, user_id, recipient_name, recipient_phone, recipient_email, shipping_address, shipping_carrier, tracking_code, shipping_note, subtotal, discount, shipping_fee, total, payment_method, payment_status, order_status, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
        ON CONFLICT (id) DO UPDATE SET
          recipient_name = $3, recipient_phone = $4, recipient_email = $5, shipping_address = $6,
          order_status = $16, total = $13
      `, [o.id, o.userId, o.customer, o.phone, o.email, o.address, o.carrier, o.trackingCode, o.note, o.subtotal, o.discount, o.shippingFee, o.total, o.paymentMethod, o.paymentStatus, o.status, o.date]);

      // Items
      for (const it of o.items) {
        await tx(`
          INSERT INTO order_items (id, order_id, product_id, product_name, variant_name, price, quantity, theme)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (id) DO NOTHING
        `, [`item-${o.id}-${it.id}`, o.id, it.id, it.name, it.variant, it.price, it.qty, it.theme]);
      }

      // History
      for (const h of o.history) {
        await tx(`
          INSERT INTO order_status_history (id, order_id, to_status, title, description, occurred_at)
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (id) DO NOTHING
        `, [`hist-${o.id}-${h.status}`, o.id, h.status, h.title, h.desc, h.occurredAt]);
      }
    }

    // 7. Reviews
    const reviews = [
      { id: 'RV-001', productId: 'SP-001', productName: 'Phone M (Xanh Rêu)', customer: 'Phạm Quốc Bảo', rating: 4, content: 'Máy dùng rất mượt, màu xanh rêu bên ngoài nhìn sang hơn trong ảnh. Đóng gói cẩn thận 2 lớp chống sốc.', reply: 'Cảm ơn bạn Bảo đã ủng hộ mobi.! Chúc bạn trải nghiệm máy thật tốt nhé.', date: '2026-10-22T08:30:00Z' },
      { id: 'RV-002', productId: 'SP-001', productName: 'Phone M (Xanh Rêu)', customer: 'Nguyễn Thị Hà', rating: 5, content: 'Camera chụp sắc nét, sạc 67W tầm 40 phút là đầy pin. Shop tư vấn nhiệt tình và giao nhanh 2h.', reply: 'mobi. cảm ơn chị Hà rất nhiều ạ!', date: '2026-10-23T14:15:00Z' },
      { id: 'RV-003', productId: 'SP-002', productName: 'Phone S (Bạc)', customer: 'Lê Hoàng Nam', rating: 5, content: 'Màu bạc kim loại rất đẹp và thanh lịch, máy mỏng nhẹ cầm không mỏi tay. Tư vấn đúng nhu cầu không ép mua máy đắt hơn.', reply: 'Cảm ơn anh Nam đã đánh giá 5 sao cho shop!', date: '2026-10-20T10:00:00Z' },
      { id: 'RV-004', productId: 'SP-002', productName: 'Phone S (Bạc)', customer: 'Hoàng Minh Tuấn', rating: 5, content: 'Máy nguyên seal kích hoạt bảo hành điện tử chính hãng đủ 12 tháng. Giá rất tốt so với cấu hình.', reply: 'mobi. cảm ơn bạn Tuấn đã tin chọn sản phẩm!', date: '2026-10-24T09:40:00Z' },
      { id: 'RV-005', productId: 'SP-003', productName: 'Phone X Pro (Máy cũ)', customer: 'Võ Thảo Vy', rating: 5, content: 'Hồ sơ máy cũ minh bạch, pin thực tế đo đúng 92%, viền máy đẹp keng không một vết xước. Tặng kèm củ sạc nhanh và ốp lưng.', reply: 'Dạ cảm ơn chị Vy! Máy đã qua 18 bước test kỹ càng trước khi xuất kho nên chị yên tâm sử dụng nhé.', date: '2026-10-21T16:20:00Z' },
      { id: 'RV-006', productId: 'SP-004', productName: 'Aster Note 256GB', customer: 'Đỗ Tuấn Kiệt', rating: 5, content: 'Hiệu năng Snapdragon 8s Gen 3 tản nhiệt buồng hơi chơi Genshin Impact 60fps cực ổn định, màn hình 144Hz siêu mượt.', reply: 'Cảm ơn game thủ Kiệt đã review chi tiết cho dòng Aster Note!', date: '2026-10-22T20:10:00Z' },
      { id: 'RV-007', productId: 'SP-005', productName: 'Orbit Mini 128GB (Máy cũ)', customer: 'Ngô Thanh Trúc', rating: 4, content: 'Máy nhỏ gọn vừa tay, pin 90% dùng được cả ngày. Shop kiểm định có dán tem bảo hành 6 tháng.', reply: 'Dạ cảm ơn Trúc nhiều ạ! Cần hỗ trợ kỹ thuật bạn cứ nhắn shop nhé.', date: '2026-10-23T11:05:00Z' },
      { id: 'RV-008', productId: 'SP-006', productName: 'Nova Pro 512GB (Đen Nhám)', customer: 'Nguyễn Thành Khang', rating: 5, content: 'Đỉnh cao camera 1-inch và ống kính tiềm vọng tele 5x, hoàn thiện kim loại nguyên khối cực kỳ cao cấp!', reply: 'Cảm ơn anh Khang đã đồng hành và lựa chọn mobi. Pro!', date: '2026-10-16T15:30:00Z' },
      { id: 'RV-009', productId: 'SP-007', productName: 'Luma Air 128GB (Tím Sương)', customer: 'Trần Mỹ Duyên', rating: 5, content: 'Máy siêu nhẹ 165g, màu tím pastel trẻ trung, pin 5000mAh trâu lắm. Rất hợp cho học sinh sinh viên.', reply: 'Cảm ơn Mỹ Duyên nhiều nha!', date: '2026-10-25T13:45:00Z' }
    ];
    for (const r of reviews) {
      await tx(`
        INSERT INTO reviews (id, product_id, product_name, customer_name, rating, content, reply, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (id) DO UPDATE SET content = $6, reply = $7, rating = $5
      `, [r.id, r.productId, r.productName, r.customer, r.rating, r.content, r.reply, r.date]);
    }

    // 8. Chats
    const chats = [
      {
        id: 'chat-CUS-001',
        customerId: 'CUS-001',
        customerName: 'Nguyễn Thành Khang',
        orderId: 'MOBI-84920',
        unread: true,
        messages: [
          { sender: 'customer', text: 'Chào shop, đơn MOBI-84920 của mình chiều nay giao kịp trước 16h ở Nguyễn Văn Cừ Q5 không ạ?' },
          { sender: 'seller', text: 'Chào bạn Khang! Đơn MOBI-84920 đã xuất kho lúc 13:40, bưu tá đang trên tuyến Quận 5 và sẽ giao trước 15h30 chiều nay nhé!' },
          { sender: 'customer', text: 'Dạ cảm ơn shop, nhớ dặn shipper gọi trước giúp mình 15p nha.' }
        ]
      },
      {
        id: 'chat-CUS-002',
        customerId: 'CUS-002',
        customerName: 'Trần Minh Ngọc',
        orderId: 'MOBI-50218',
        unread: true,
        messages: [
          { sender: 'customer', text: 'Shop ơi kiểm tra giúp mình chiếc Phone M màu xanh rêu còn hàng nguyên seal không ạ?' }
        ]
      }
    ];
    for (const c of chats) {
      await tx(`
        INSERT INTO chats (id, customer_id, customer_name, order_id, unread)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO UPDATE SET unread = $5, customer_name = $3
      `, [c.id, c.customerId, c.customerName, c.orderId, c.unread]);

      let idx = 0;
      for (const m of c.messages) {
        idx++;
        await tx(`
          INSERT INTO chat_messages (id, chat_id, sender, text)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (id) DO NOTHING
        `, [`msg-${c.id}-${idx}`, c.id, m.sender, m.text]);
        }
      }
    } else {
      console.log('--- Preserved clean database: only 5 test accounts (Khang, Tiên, Nam, Duy, Admin) were verified/seeded. ---');
    }
  });

  console.log('--- Seeding Completed Successfully ---');
}

// Standalone execution
if (process.argv[1] === new URL(import.meta.url).pathname || process.argv[1]?.endsWith('seed.js')) {
  seedDatabase()
    .then(async () => {
      await closeDb();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seeding failed:', err);
      await closeDb();
      process.exit(1);
    });
}
