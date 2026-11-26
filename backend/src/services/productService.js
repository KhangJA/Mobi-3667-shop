import { query } from '../database/db.js';
import { normalizeVietnamese } from '../utils/vietnamese.js';
import { AppError } from '../middleware/errorHandler.js';

export const MOBI_SHOPS = [
  {
    id: 'SHOP-Q5',
    sellerId: 'CUS-001',
    name: 'mobi. Flagship Center — CN Quận 5',
    shortName: 'CN Quận 5 (Flagship)',
    avatarText: 'Q5',
    manager: 'Nguyễn Thành Khang (Seller VIP)',
    warehouse: 'Số 227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP.HCM',
    phone: '0000000000',
    specialty: 'Chuyên Flagship Apple iPhone, Samsung S-Series & Máy cũ kiểm định 18 bước',
    description: 'Trung tâm kiểm định phần cứng và phân phối Flagship chính hãng lớn nhất hệ thống mobi. tại TP.HCM.',
    rating: 4.9,
    reviewCount: 142,
    responseRate: '99% (Trong 5 phút)',
    verifiedBadge: 'OFFICIAL FLAGSHIP STORE',
    joinedAt: '2023',
    brands: ['apple', 'samsung', 'mobi']
  },
  {
    id: 'SHOP-Q1',
    sellerId: 'SELLER-Q1',
    name: 'mobi. Apple & Pixel Studio — CN Quận 1',
    shortName: 'CN Quận 1 (Apple & Pixel)',
    avatarText: 'Q1',
    manager: 'Phạm Minh Tuấn (Chuyên gia iOS & Google)',
    warehouse: 'Số 88 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM',
    phone: '0908112288',
    specialty: 'Chuyên iPhone Nguyên Seal, Google Pixel & Máy lướt Like New 99% Pin cao',
    description: 'Gian hàng trải nghiệm chuyên sâu hệ sinh thái iOS và nhiếp ảnh thuật toán Google Pixel nguyên bản.',
    rating: 4.9,
    reviewCount: 98,
    responseRate: '98% (Trong 10 phút)',
    verifiedBadge: 'AUTHORIZED STUDIO',
    joinedAt: '2024',
    brands: ['apple', 'google', 'pixel', 'mobi']
  },
  {
    id: 'SHOP-TD',
    sellerId: 'SELLER-TD',
    name: 'mobi. Gaming & Android Hub — CN Thủ Đức',
    shortName: 'CN Thủ Đức (Gaming & Pin)',
    avatarText: 'TĐ',
    manager: 'Lê Hoàng Bảo (Kỹ sư Phần cứng)',
    warehouse: 'Khu Công Nghệ Cao, Xa Lộ Hà Nội, TP. Thủ Đức',
    phone: '0919334455',
    specialty: 'Chuyên Xiaomi, OPPO, Redmi Gaming, Smartphone Pin Trâu 5000mAh+ & Sạc Nhanh',
    description: 'Không gian dành riêng cho game thủ mobile và sinh viên cần điện thoại hiệu năng trên giá thành (P/P) tối ưu.',
    rating: 4.8,
    reviewCount: 86,
    responseRate: '97% (Trong 10 phút)',
    verifiedBadge: 'GAMING PARTNER SHOP',
    joinedAt: '2024',
    brands: ['xiaomi', 'redmi', 'oppo', 'samsung']
  },
  {
    id: 'SHOP-HN',
    sellerId: 'SELLER-HN',
    name: 'mobi. Official Store — CN Cầu Giấy, Hà Nội',
    shortName: 'CN Hà Nội (Cầu Giấy)',
    avatarText: 'HN',
    manager: 'Trần Thu Hà (Quản lý Miền Bắc)',
    warehouse: 'Số 144 Xuân Thủy, Quận Cầu Giấy, Hà Nội',
    phone: '0000000004',
    specialty: 'Phân phối toàn bộ dòng máy chính hãng & Giao hỏa tốc 2h Nội thành Hà Nội',
    description: 'Trung tâm phân phối và bảo hành chính hãng mobi. Care khu vực miền Bắc, cam kết giao nhanh trong 2 giờ.',
    rating: 4.9,
    reviewCount: 115,
    responseRate: '99% (Trong 5 phút)',
    verifiedBadge: 'NORTHERN HUB VERIFIED',
    joinedAt: '2023',
    brands: ['apple', 'samsung', 'xiaomi', 'oppo', 'google']
  }
];

export function resolveShopForProduct(rowOrProd = {}) {
  const nameSlug = `${rowOrProd.name || ''} ${rowOrProd.slug || ''} ${rowOrProd.brand_name || rowOrProd.brand || ''}`.toLowerCase();
  if (nameSlug.includes('pixel') || nameSlug.includes('iphone 15') || nameSlug.includes('phone-s') || nameSlug.includes('phone s')) {
    return MOBI_SHOPS[1]; // SHOP-Q1
  }
  if (nameSlug.includes('xiaomi') || nameSlug.includes('redmi') || nameSlug.includes('oppo') || nameSlug.includes('a57') || nameSlug.includes('a06')) {
    return MOBI_SHOPS[2]; // SHOP-TD
  }
  return MOBI_SHOPS[0]; // SHOP-Q5
}

export function doesShopCarryProduct(shop, prod) {
  if (!shop || !prod) return true;
  if (prod.shopId === shop.id) return true;
  if (shop.id === 'SHOP-HN') return true; // Kho miền Bắc phân phối toàn bộ danh mục
  const text = `${prod.name || ''} ${prod.slug || ''} ${prod.brand || ''}`.toLowerCase();
  return (shop.brands || []).some(b => text.includes(b));
}

export async function getAllBrands() {
  const res = await query('SELECT * FROM brands ORDER BY name ASC');
  return res.rows;
}

export async function getAllCategories() {
  const res = await query('SELECT * FROM categories ORDER BY name ASC');
  return res.rows;
}

export async function getProducts(filters = {}) {
  const {
    query: searchQ,
    q,
    brand,
    condition,
    budget,
    need,
    shop,
    shopId,
    sort = 'default',
    page = 1,
    limit = 12
  } = filters;

  const searchQuery = (searchQ || q || '').trim();
  const targetShopId = (shop || shopId || '').trim().toUpperCase();

  // Query products with their primary variant, specs, and brand
  const sql = `
    SELECT 
      p.id,
      p.name,
      p.slug,
      p.description,
      p.is_published,
      p.featured,
      p.theme,
      p.thumbnail_url,
      p.needs,
      p.sold_count,
      b.name as brand_name,
      b.slug as brand_slug,
      c.name as category_name,
      c.slug as category_slug,
      v.id as variant_id,
      v.sku,
      v.color,
      v.ram_gb,
      v.storage_gb,
      v.price,
      v.compare_at_price,
      v.stock_quantity,
      v.condition,
      v.is_flash_sale,
      v.flash_sale_price,
      v.flash_sale_stock,
      v.flash_sale_sold,
      v.flash_sale_end,
      u.unit_code,
      u.battery_health,
      u.cosmetic_grade,
      u.status as used_status,
      s.chip,
      s.screen,
      s.camera,
      s.battery
    FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
    LEFT JOIN product_specs s ON s.product_id = p.id
    LEFT JOIN used_devices u ON u.variant_id = v.id
    WHERE p.is_published = TRUE
  `;

  const res = await query(sql);
  let items = res.rows.map(r => {
    let parsedNeeds = [];
    try {
      parsedNeeds = typeof r.needs === 'string' ? JSON.parse(r.needs) : (r.needs || []);
    } catch (e) {
      parsedNeeds = [];
    }

    const isUsed = r.condition === 'used';
    const effectiveStock = isUsed ? (r.used_status === 'available' ? 1 : 0) : Number(r.stock_quantity || 0);
    const rawPrice = Number(r.price || 0);
    const rawComparePrice = r.compare_at_price ? Number(r.compare_at_price) : Math.round(rawPrice * 1.15);
    const isFlashSale = Boolean(r.is_flash_sale) || (rawComparePrice > rawPrice && (rawComparePrice - rawPrice) / rawComparePrice >= 0.08);
    const discountPercent = rawComparePrice > rawPrice ? Math.round(((rawComparePrice - rawPrice) / rawComparePrice) * 100) : 12;

    // Support both local path (/images/...) and external web links (https://...), with Google Drive auto-conversion
    let thumb = r.thumbnail_url || null;
    if (thumb && thumb.includes('drive.google.com/file/d/')) {
      const gDriveMatch = thumb.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (gDriveMatch && gDriveMatch[1]) {
        thumb = `https://lh3.googleusercontent.com/d/${gDriveMatch[1]}`;
      }
    }

    const assignedShop = resolveShopForProduct(r);

    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      brand: r.brand_name || 'Khác',
      theme: r.theme ? r.theme.replace('theme-', '') : 'sage',
      storage_gb: Number(r.storage_gb || 128),
      ram_gb: Number(r.ram_gb || 8),
      color: r.color || '',
      price: rawPrice,
      oldPrice: rawComparePrice,
      discountPercent,
      isFlashSale,
      flashSaleStock: Number(r.flash_sale_stock || 15),
      flashSaleSold: Number(r.flash_sale_sold || Math.min(12, Math.max(3, Math.floor((r.sold_count || 10) % 13)))),
      condition: r.condition || 'new',
      stock: effectiveStock,
      sold: Number(r.sold_count || 0),
      unit_code: r.unit_code || null,
      battery_health: r.battery_health ? Number(r.battery_health) : null,
      thumbnail_url: thumb,
      image: thumb,
      needs: parsedNeeds,
      description: r.description,
      category: r.category_name,
      variantId: r.variant_id,
      shopId: assignedShop.id,
      shopName: assignedShop.name,
      shopShortName: assignedShop.shortName,
      shopManager: assignedShop.manager,
      shopWarehouse: assignedShop.warehouse,
      specs: {
        chip: r.chip,
        screen: r.screen,
        camera: r.camera,
        battery: r.battery
      }
    };
  });

  // Lọc theo Shop / Gian hàng
  if (targetShopId && targetShopId !== 'ALL') {
    const matchedShop = MOBI_SHOPS.find(s => s.id.toUpperCase() === targetShopId || s.sellerId.toUpperCase() === targetShopId);
    if (matchedShop) {
      items = items.filter(p => doesShopCarryProduct(matchedShop, p));
    }
  }

  // Client-compatible in-memory filtering for Vietnamese unaccented search & flexible tags
  if (searchQuery) {
    const normQ = normalizeVietnamese(searchQuery);
    items = items.filter(p => {
      const haystack = normalizeVietnamese(`${p.name} ${p.brand} ${p.color} ${p.storage_gb}GB ${p.ram_gb}GB`);
      return haystack.includes(normQ);
    });
  }

  if (brand && brand !== 'all') {
    items = items.filter(p => p.brand.toLowerCase() === brand.toLowerCase());
  }

  if (condition && condition !== 'all') {
    items = items.filter(p => p.condition === condition);
  }

  if (need && need !== 'all') {
    items = items.filter(p => Array.isArray(p.needs) && p.needs.includes(need));
  }

  if (budget && budget !== 'all') {
    if (budget === 'under5') items = items.filter(p => p.price < 5000000);
    else if (budget === '5to10') items = items.filter(p => p.price >= 5000000 && p.price <= 10000000);
    else if (budget === 'over10') items = items.filter(p => p.price > 10000000);
  }

  // Sorting
  if (sort === 'price-asc') items.sort((a, b) => a.price - b.price);
  else if (sort === 'price-desc') items.sort((a, b) => b.price - a.price);
  else if (sort === 'bestseller') items.sort((a, b) => b.sold - a.sold);
  else if (sort === 'newest') items.sort((a, b) => b.id.localeCompare(a.id));

  // Pagination
  const totalItems = items.length;
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Number(limit) || 12);
  const totalPages = Math.max(1, Math.ceil(totalItems / limitNum));
  const startIdx = (pageNum - 1) * limitNum;
  const pagedItems = items.slice(startIdx, startIdx + limitNum);

  return {
    items: pagedItems,
    pagination: {
      page: pageNum,
      limit: limitNum,
      totalItems,
      totalPages
    }
  };
}

export async function getProductByIdOrSlug(idOrSlug) {
  const clean = String(idOrSlug || '').trim();

  const res = await query(
    `SELECT p.*, b.name as brand_name, c.name as category_name, s.chip, s.screen, s.camera, s.battery, s.os, s.raw_specs
     FROM products p
     LEFT JOIN brands b ON p.brand_id = b.id
     LEFT JOIN categories c ON p.category_id = c.id
     LEFT JOIN product_specs s ON s.product_id = p.id
     WHERE LOWER(p.id) = LOWER($1) 
        OR LOWER(p.slug) = LOWER($1)
        OR LOWER(p.name) = LOWER($1)
        OR p.name ILIKE $1
         OR LOWER(p.slug) = LOWER(REPLACE(REPLACE(REPLACE($1, 'apple-', ''), 'samsung-', ''), 'xiaomi-', ''))
         OR LOWER($1) LIKE '%' || LOWER(p.slug) || '%'
         OR LOWER(p.slug) LIKE '%' || LOWER($1) || '%'
        OR p.id IN (SELECT product_id FROM product_variants WHERE LOWER(sku) = LOWER($1) OR id = $1)
        OR p.id IN (SELECT v.product_id FROM used_devices u JOIN product_variants v ON u.variant_id = v.id WHERE LOWER(u.unit_code) = LOWER($1))`,
    [clean]
  );

  if (!res.rows.length) {
    throw new AppError('Không tìm thấy sản phẩm', 404);
  }

  const p = res.rows[0];

  // Fetch all variants
  const varRes = await query(
    `SELECT v.*, u.id as used_device_id, u.unit_code, u.battery_health, u.cosmetic_grade, u.cosmetic_description, u.inspection_report, u.warranty_months, u.status as used_status
     FROM product_variants v
     LEFT JOIN used_devices u ON u.variant_id = v.id
     WHERE v.product_id = $1 AND v.is_active = TRUE`,
    [p.id]
  );

  let rawSpecs = {};
  try {
    rawSpecs = typeof p.raw_specs === 'string' ? JSON.parse(p.raw_specs) : (p.raw_specs || {});
  } catch (e) {}

  const primaryVar = varRes.rows[0] || {};
  const basePrice = Number(primaryVar.price || 0);

  // Fetch real seller profile from profiles table
  const sellerId = p.seller_id || 'CUS-001';
  let sellerProfile = {
    id: 'CUS-001',
    full_name: 'Nguyễn Thành Khang',
    phone: '0000000000',
    tier: 'VIP',
    role: 'seller',
    address: 'Số 227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP.HCM'
  };
  try {
    const sRes = await query('SELECT id, full_name, email, phone, role, tier, address FROM profiles WHERE id = $1', [sellerId]);
    if (sRes.rows.length) sellerProfile = sRes.rows[0];
  } catch (e) {}

  // Fetch reviews for this product
  let productReviews = [];
  try {
    const rRes = await query(
      `SELECT id, customer_name, rating, content, reply, images, videos, created_at 
       FROM reviews 
       WHERE product_id = $1 OR product_id = $2
       ORDER BY created_at DESC`,
      [p.id, p.slug]
    );
    productReviews = rRes.rows.map(r => ({
      id: r.id,
      customerName: r.customer_name,
      rating: Number(r.rating),
      content: r.content,
      images: Array.isArray(r.images) ? r.images : (typeof r.images === 'string' ? JSON.parse(r.images || '[]') : []),
      videos: Array.isArray(r.videos) ? r.videos : (typeof r.videos === 'string' ? JSON.parse(r.videos || '[]') : []),
      reply: r.reply,
      createdAt: r.created_at
    }));
  } catch (e) {}

  const reviewCount = productReviews.length;
  const ratingAvg = reviewCount > 0 
    ? Number((productReviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount).toFixed(1))
    : 5.0;

  // Shop statistics for this seller across all products
  let shopAvgRating = 4.9;
  let shopTotalReviews = 28;
  let shopTotalProducts = 7;
  try {
    const statRes = await query(
      `SELECT 
         COUNT(DISTINCT r.id) as total_shop_reviews,
         COALESCE(AVG(r.rating), 4.9) as shop_avg_rating,
         COUNT(DISTINCT p2.id) as total_products
       FROM products p2
       LEFT JOIN reviews r ON r.product_id = p2.id
       WHERE p2.seller_id = $1`,
      [sellerId]
    );
    if (statRes.rows.length && Number(statRes.rows[0].total_shop_reviews) > 0) {
      shopAvgRating = Number(Number(statRes.rows[0].shop_avg_rating).toFixed(1));
      shopTotalReviews = Number(statRes.rows[0].total_shop_reviews);
      shopTotalProducts = Math.max(1, Number(statRes.rows[0].total_products));
    }
  } catch (e) {}

  // Support both local path (/images/...) and external web links (https://...), with Google Drive auto-conversion
  let detailThumb = p.thumbnail_url || null;
  if (detailThumb && detailThumb.includes('drive.google.com/file/d/')) {
    const gDriveMatch = detailThumb.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (gDriveMatch && gDriveMatch[1]) {
      detailThumb = `https://lh3.googleusercontent.com/d/${gDriveMatch[1]}`;
    }
  }

  const primaryShop = resolveShopForProduct(p);
  const availableShops = MOBI_SHOPS.filter(s => doesShopCarryProduct(s, {
    name: p.name,
    slug: p.slug,
    brand: p.brand_name,
    shopId: primaryShop.id
  }));

  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    brand: p.brand_name,
    category: p.category_name,
    theme: p.theme,
    thumbnail_url: detailThumb,
    image: detailThumb,
    needs: typeof p.needs === 'string' ? JSON.parse(p.needs) : p.needs,
    soldCount: p.sold_count,
    shopId: primaryShop.id,
    availableShops,
    seller: {
      id: primaryShop.id,
      shopId: primaryShop.id,
      sellerId: sellerProfile.id,
      shopName: p.shop_name || primaryShop.name,
      shortName: primaryShop.shortName,
      manager: primaryShop.manager,
      warehouse: p.shop_location || primaryShop.warehouse,
      phone: primaryShop.phone || sellerProfile.phone,
      tier: sellerProfile.tier,
      rating: primaryShop.rating || shopAvgRating,
      reviewCount: primaryShop.reviewCount || shopTotalReviews,
      productCount: shopTotalProducts,
      responseRate: primaryShop.responseRate || "99% (Phản hồi trong 15 phút)",
      specialty: primaryShop.specialty
    },
    reviews: {
      average: ratingAvg,
      count: reviewCount,
      items: productReviews
    },
    scores: {
      perf: basePrice > 12000000 ? 94 : (basePrice > 7000000 ? 86 : 78),
      camera: basePrice > 12000000 ? 92 : 88,
      battery: 88,
      display: 90,
      durability: 94,
      value: basePrice < 8000000 ? 95 : 85
    },
    specs: {
      chip: p.chip,
      screen: p.screen,
      camera: p.camera,
      battery: p.battery,
      os: p.os,
      ...rawSpecs
    },
    variants: varRes.rows.map(v => ({
      id: v.id,
      sku: v.sku,
      color: v.color,
      ramGb: v.ram_gb,
      storageGb: v.storage_gb,
      price: Number(v.price),
      compareAtPrice: v.compare_at_price ? Number(v.compare_at_price) : null,
      stockQuantity: v.condition === 'used' ? (v.used_status === 'available' ? 1 : 0) : v.stock_quantity,
      condition: v.condition,
      usedDevice: v.used_device_id ? {
        id: v.used_device_id,
        unitCode: v.unit_code,
        batteryHealth: v.battery_health,
        cosmeticGrade: v.cosmetic_grade,
        cosmeticDescription: v.cosmetic_description,
        inspectionReport: typeof v.inspection_report === 'string' ? JSON.parse(v.inspection_report) : v.inspection_report,
        warrantyMonths: v.warranty_months,
        status: v.used_status
      } : null
    }))
  };
}

export async function getRelatedProducts(productId) {
  const current = await query('SELECT category_id, brand_id, id FROM products WHERE id = $1', [productId]);
  if (!current.rows.length) return [];

  const { category_id, brand_id, id } = current.rows[0];
  const res = await query(
    `SELECT p.*, v.price, v.ram_gb, v.storage_gb, v.color, v.condition, b.name as brand_name
     FROM products p
     JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
     LEFT JOIN brands b ON p.brand_id = b.id
     WHERE p.id != $1 AND (p.category_id = $2 OR p.brand_id = $3)
     LIMIT 4`,
    [id, category_id, brand_id]
  );
  return res.rows.map(r => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    brand: r.brand_name,
    price: Number(r.price),
    ram_gb: r.ram_gb,
    storage_gb: r.storage_gb,
    color: r.color,
    condition: r.condition,
    theme: r.theme
  }));
}

export async function compareProducts(ids = []) {
  if (!ids.length) return [];
  const cleanIds = ids.slice(0, 3);

  const list = [];
  for (const id of cleanIds) {
    try {
      const prod = await getProductByIdOrSlug(id);
      list.push(prod);
    } catch (e) {}
  }
  return list;
}

export async function getUsedDeviceByCode(codeOrId) {
  const res = await query(
    `SELECT u.*, v.ram_gb, v.storage_gb, v.color, p.name as product_name, p.slug as product_slug, b.name as brand_name
     FROM used_devices u
     JOIN product_variants v ON u.variant_id = v.id
     JOIN products p ON v.product_id = p.id
     LEFT JOIN brands b ON p.brand_id = b.id
     WHERE u.id = $1 OR u.unit_code = $1`,
    [codeOrId]
  );
  if (!res.rows.length) {
    throw new AppError('Không tìm thấy chiếc máy cũ này', 404);
  }
  const row = res.rows[0];
  return {
    ...row,
    inspection_report: typeof row.inspection_report === 'string' ? JSON.parse(row.inspection_report) : row.inspection_report,
    real_images: typeof row.real_images === 'string' ? JSON.parse(row.real_images) : row.real_images,
    price: Number(row.price)
  };
}


export async function getAllShops() {
  const catalog = await getProducts({ limit: 100 });
  const allProducts = catalog.items || [];

  // Deduplicate by product id so each shop shows unique models
  const uniqueMap = new Map();
  allProducts.forEach(p => {
    const existing = uniqueMap.get(p.id);
    if (!existing || p.condition === 'new') {
      uniqueMap.set(p.id, p);
    }
  });
  const uniqueProducts = Array.from(uniqueMap.values());

  return MOBI_SHOPS.map(shop => {
    const shopProds = uniqueProducts.filter(p => doesShopCarryProduct(shop, p));
    const usedProds = allProducts.filter(p => p.condition === 'used' && doesShopCarryProduct(shop, p));
    const flashProds = shopProds.filter(p => p.isFlashSale);
    return {
      ...shop,
      stats: {
        totalProducts: shopProds.length,
        usedProducts: usedProds.length,
        flashSaleProducts: flashProds.length
      },
      previewProducts: shopProds.slice(0, 6)
    };
  });
}

export async function getShopDetailWithProducts(shopId, filters = {}) {
  const cleanId = String(shopId || 'SHOP-Q5').trim().toUpperCase();
  const shop = MOBI_SHOPS.find(s => s.id.toUpperCase() === cleanId || s.sellerId.toUpperCase() === cleanId) || MOBI_SHOPS[0];

  const catalog = await getProducts({
    ...filters,
    shopId: shop.id,
    limit: 60
  });

  const allItems = catalog.items || [];
  // Group variants by product id/condition so the storefront grid is clean
  const seenKeys = new Set();
  let items = allItems.filter(p => {
    const k = `${p.id}_${p.condition}`;
    if (seenKeys.has(k)) return false;
    seenKeys.add(k);
    return true;
  });

  if (filters.flash === 'true' || filters.flash === true) {
    items = items.filter(p => p.isFlashSale);
  }

  return {
    shop: {
      ...shop,
      stats: {
        totalProducts: items.length,
        newCount: items.filter(p => p.condition === 'new').length,
        usedCount: items.filter(p => p.condition === 'used').length,
        flashCount: items.filter(p => p.isFlashSale).length
      }
    },
    products: items
  };
}
