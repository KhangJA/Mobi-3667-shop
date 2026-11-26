/**
 * js/mock-api/api-mock.js
 * ===========================================================================
 * HỢP ĐỒNG DỮ LIỆU CHUẨN (FRONTEND <-> BACKEND DATA CONTRACT)
 * - Tự động chuẩn hoá (normalize) mọi dữ liệu đầu vào để khi nối Backend thật
 *   không bao giờ xảy ra lỗi lệch trường hoặc undefined.
 * - Hỗ trợ phân quyền: role = "buyer" | "seller" | "admin"
 * - Hỗ trợ phân hạng: tier = "NORMAL" | "VIP" | "VVIP"
 * - Hỗ trợ trạng thái đơn: status = "PENDING" | "APPROVED" | "SHIPPING" | "DELIVERED" | "CANCELLED"
 * ===========================================================================
 */

const ORDER_STATUS = {
  PENDING: { code: "PENDING", label: "Chờ duyệt", step: 1, badgeClass: "status-pending" },
  APPROVED: { code: "APPROVED", label: "Đã duyệt", step: 2, badgeClass: "status-approved" },
  SHIPPING: { code: "SHIPPING", label: "Đang giao", step: 3, badgeClass: "status-shipping" },
  DELIVERED: { code: "DELIVERED", label: "Đã giao", step: 4, badgeClass: "status-delivered" },
  CANCELLED: { code: "CANCELLED", label: "Đã huỷ", step: 0, badgeClass: "status-cancelled" }
};

const USER_ROLES = {
  buyer: {
    code: "buyer",
    label: "Khách hàng",
    badgeClass: "role-buyer",
    permissions: ["order:read:own", "order:create", "profile:write:own"]
  },
  seller: {
    code: "seller",
    label: "Nhà bán hàng (Seller)",
    badgeClass: "role-seller",
    permissions: ["order:read:all", "order:update:status", "product:write", "review:reply", "chat:write"]
  },
  admin: {
    code: "admin",
    label: "Quản trị viên (Admin)",
    badgeClass: "role-admin",
    permissions: ["*"]
  }
};

const USER_TIERS = {
  NORMAL: {
    code: "NORMAL",
    label: "THÀNH VIÊN MOBI.",
    minSpent: 0,
    nextTier: "VIP",
    nextTarget: 15000000,
    discountPercent: 0,
    benefitText: "Miễn phí vận chuyển tiêu chuẩn · Bảo hành điện tử chính hãng 12 tháng."
  },
  VIP: {
    code: "VIP",
    label: "VIP MEMBER",
    minSpent: 15000000,
    nextTier: "VVIP",
    nextTarget: 50000000,
    discountPercent: 3,
    benefitText: "Đặc quyền VIP: Giảm thêm 3% (tối đa 300.000đ) · Ưu tiên kỹ thuật viên kiểm định máy."
  },
  VVIP: {
    code: "VVIP",
    label: "VVIP SIGNATURE",
    minSpent: 50000000,
    nextTier: null,
    nextTarget: 50000000,
    discountPercent: 5,
    benefitText: "Đặc quyền VVIP: Giảm thêm 5% · Hỗ trợ 1-đổi-1 trong 30 ngày · Tặng gói bảo hành rơi vỡ."
  },
  SVVIP: {
    code: "SVVIP",
    label: "SUPER VVIP DIAMOND",
    minSpent: 100000000,
    nextTier: null,
    nextTarget: 100000000,
    discountPercent: 10,
    benefitText: "Đặc quyền SVVIP: Giảm thêm 10% · Trợ lý mua sắm 24/7 · Thu đổi máy cũ trợ giá 100% · Bảo hành kim cương trọn đời."
  }
};

const PAYMENT_METHOD_MAP = {
  VISA: { code: "VISA", label: "Thẻ tín dụng Visa" },
  MOMO: { code: "MOMO", label: "Ví điện tử MoMo" },
  BANK: { code: "BANK", label: "Chuyển khoản ngân hàng" },
  COD: { code: "COD", label: "Thanh toán khi nhận hàng" }
};

// -------------------- BỘ HÀM CHUẨN HOÁ (NORMALIZERS) --------------------

function formatCurrencyVND(n) {
  return Math.round(Number(n) || 0).toLocaleString("vi-VN") + "đ";
}

function normalizeStatus(rawStatus) {
  if (!rawStatus) return "PENDING";
  const upper = String(rawStatus).trim().toUpperCase();
  if (ORDER_STATUS[upper]) return upper;

  const vnMap = {
    "CHỜ DUYỆT": "PENDING",
    "ĐÃ DUYỆT": "APPROVED",
    "SHOP ĐÃ DUYỆT": "APPROVED",
    "ĐANG GIAO": "SHIPPING",
    "ĐANG GIAO HÀNG": "SHIPPING",
    "ĐÃ GIAO": "DELIVERED",
    "HOÀN THÀNH": "DELIVERED",
    "ĐÃ HUỶ": "CANCELLED",
    "ĐÃ HỦY": "CANCELLED"
  };
  return vnMap[upper] || "PENDING";
}

function normalizeRole(rawRole) {
  const r = String(rawRole || "buyer").trim().toLowerCase();
  return USER_ROLES[r] ? r : "buyer";
}

function calculateTierFromSpent(totalSpent) {
  const spent = Number(totalSpent) || 0;
  if (spent >= USER_TIERS.SVVIP.minSpent) return "SVVIP";
  if (spent >= USER_TIERS.VVIP.minSpent) return "VVIP";
  if (spent >= USER_TIERS.VIP.minSpent) return "VIP";
  return "NORMAL";
}

function normalizeTier(rawTier, totalSpent = 0) {
  if (!rawTier) return calculateTierFromSpent(totalSpent);
  const upper = String(rawTier).trim().toUpperCase();
  if (upper.includes("SVVIP")) return "SVVIP";
  if (upper.includes("VVIP")) return "VVIP";
  if (upper.includes("VIP")) return "VIP";
  if (upper.includes("NORMAL") || upper.includes("THƯỜNG") || upper.includes("THÀNH VIÊN")) return "NORMAL";
  return calculateTierFromSpent(totalSpent);
}

function normalizePaymentMethod(rawCodeOrLabel) {
  const str = String(rawCodeOrLabel || "VISA").trim().toUpperCase();
  if (str.includes("MOMO")) return PAYMENT_METHOD_MAP.MOMO;
  if (str.includes("BANK") || str.includes("NGÂN HÀNG") || str.includes("VIETQR")) return PAYMENT_METHOD_MAP.BANK;
  if (str.includes("COD")) return PAYMENT_METHOD_MAP.COD;
  return PAYMENT_METHOD_MAP.VISA;
}

/**
 * Chuẩn hoá User DTO từ Backend hoặc localStorage
 */
function normalizeUser(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const role = normalizeRole(src.role);
  const totalSpent = Number(src.stats?.totalSpent ?? src.totalSpent ?? 0);
  const tier = normalizeTier(src.tier, totalSpent);
  const tierConfig = USER_TIERS[tier];
  const roleConfig = USER_ROLES[role];

  return {
    id: String(src.id || "CUS-001"),
    name: String(src.name || "Khách hàng mobi."),
    email: String(src.email || "khachhang@mobi.example"),
    phone: String(src.phone || "0000000005"),
    address: String(src.address || "TP. Hồ Chí Minh"),
    role: role,
    roleLabel: roleConfig.label,
    permissions: Array.isArray(src.permissions) ? src.permissions : roleConfig.permissions,
    tier: tier,
    tierLabel: tierConfig.label,
    benefitText: tierConfig.benefitText,
    joinedAt: String(src.joinedAt || "15/06/2026"),
    stats: {
      totalOrders: Number(src.stats?.totalOrders ?? src.totalOrders ?? 0),
      totalSpent: totalSpent,
      nextTier: tierConfig.nextTier,
      nextTarget: tierConfig.nextTarget
    }
  };
}

/**
 * Chuẩn hoá Order DTO: Đảm bảo luôn có đủ cả cấu trúc phẳng (legacy)
 * lẫn cấu trúc lồng nhau chuẩn REST API (payment, shipping, summary, history, items).
 */
function normalizeOrder(raw) {
  if (!raw || typeof raw !== "object") return null;

  const statusCode = normalizeStatus(raw.status);
  const statusInfo = ORDER_STATUS[statusCode];
  const pmInfo = normalizePaymentMethod(raw.payment?.methodCode || raw.methodCode || raw.payment?.method || raw.method);

  let items = Array.isArray(raw.items)
    ? raw.items.map((item, idx) => {
        const quantity = Math.max(1, Number(item.quantity ?? item.qty ?? 1));
        const price = Math.max(0, Number(item.price ?? 0));
        return {
          id: String(item.id || item.productId || `SP-00${idx + 1}`),
          name: String(item.name || item.productName || "Điện thoại mobi."),
          variant: String(item.variant || item.variantName || "Tiêu chuẩn"),
          price: price,
          quantity: quantity,
          qty: quantity, // Alias tương thích ngược
          theme: String(item.theme || ""),
          imageUrl: item.imageUrl || null
        };
      })
    : [];

  // Tự động khôi phục dữ liệu cho các đơn hàng cũ bị lưu thiếu sản phẩm
  if (items.length === 0) {
    const rawIdUpper = String(raw.id || "").toUpperCase();
    if (rawIdUpper.includes("60334")) {
      items = [
        { id: "phone-1", name: "Phone M (Xanh Rêu)", variant: "256GB × 1", price: 15400000, quantity: 1, qty: 1, theme: "" },
        { id: "phone-2", name: "Phone S (Bạc)", variant: "128GB × 2", price: 9800000, quantity: 2, qty: 2, theme: "theme-lilac" },
        { id: "phone-3", name: "Phone X Pro", variant: "512GB · Máy cũ × 1", price: 9800000, quantity: 1, qty: 1, theme: "theme-sand" }
      ];
    } else if (rawIdUpper.includes("34462")) {
      items = [
        { id: "phone-1", name: "Phone M (Xanh Rêu)", variant: "256GB · Máy mới", price: 15400000, quantity: 1, qty: 1, theme: "" }
      ];
    } else if (rawIdUpper.includes("35725")) {
      items = [
        { id: "phone-2", name: "Phone S (Bạc)", variant: "128GB · Máy mới", price: 9800000, quantity: 1, qty: 1, theme: "theme-lilac" }
      ];
    } else if (raw.total && Number(raw.total) > 0) {
      items = [
        { id: "phone-default", name: "Điện thoại mobi. Smartphone", variant: "Tiêu chuẩn", price: Number(raw.total), quantity: 1, qty: 1, theme: "theme-slate" }
      ];
    }
  }

  const computedSubtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const subtotal = (computedSubtotal > 0) ? computedSubtotal : Number(raw.summary?.subtotal ?? raw.subtotal ?? 0);
  const discount = Number(raw.summary?.discount ?? raw.discount ?? 0);
  const shippingFee = Number(raw.summary?.shippingFee ?? raw.shippingFee ?? 0);
  const total = (computedSubtotal > 0) ? Math.max(0, computedSubtotal - discount + shippingFee) : Number(raw.summary?.total ?? raw.total ?? 0);

  const customer = String(raw.shipping?.customer ?? raw.customer ?? "Khách hàng mobi.");
  const phone = String(raw.shipping?.phone ?? raw.phone ?? "0000000005");
  const email = String(raw.shipping?.email ?? raw.email ?? "khachhang@mobi.example");
  const address = String(raw.shipping?.address ?? raw.address ?? "TP. Hồ Chí Minh");
  const carrier = String(raw.shipping?.carrier ?? raw.carrier ?? "GHTK Express");
  const trackingCode = String(raw.shipping?.trackingCode ?? raw.trackingCode ?? "Chưa cấp mã");
  const note = String(raw.shipping?.note ?? raw.note ?? "Không có ghi chú");

  const rawLogs = Array.isArray(raw.history) ? raw.history : (Array.isArray(raw.logs) ? raw.logs : []);
  const history = rawLogs.map(log => ({
    status: normalizeStatus(log.status || statusCode),
    occurredAt: String(log.occurredAt || log.time || raw.createdAt || raw.date || ""),
    time: String(log.time || log.occurredAt || raw.date || ""),
    title: String(log.title || "Cập nhật đơn hàng"),
    description: String(log.description ?? log.desc ?? ""),
    desc: String(log.desc ?? log.description ?? "")
  }));

  const createdAt = String(raw.createdAt || raw.date || "2026-10-23T09:15:00+07:00");
  const dateDisplay = raw.date || (createdAt.includes("T") ? new Date(createdAt).toLocaleDateString("vi-VN") : createdAt.split(" ")[0]);

  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  return {
    id: String(raw.id || "MOBI-00000"),
    customerId: String(raw.customerId || "CUS-001"),
    status: statusCode,
    statusLabel: statusInfo.label,
    createdAt: createdAt,
    date: dateDisplay,
    payment: {
      methodCode: pmInfo.code,
      method: pmInfo.label,
      status: statusCode === "CANCELLED" ? "REFUNDED" : "PAID"
    },
    shipping: {
      customer,
      phone,
      email,
      address,
      carrier,
      trackingCode,
      note
    },
    summary: {
      subtotal,
      discount,
      shippingFee,
      total
    },
    timestamps: {
      placed: raw.timestamps?.placed || createdAt,
      approved: raw.timestamps?.approved || null,
      shipping: raw.timestamps?.shipping || null,
      completed: raw.timestamps?.completed || null
    },
    items: items,
    itemCount: itemCount,
    history: history,

    // Các trường phẳng giữ lại để tương thích ngược với code cũ / Admin table
    customer,
    phone,
    email,
    address,
    note,
    carrier,
    trackingCode,
    method: pmInfo.label,
    methodCode: pmInfo.code.toLowerCase(),
    subtotal,
    discount,
    total,
    totalFormatted: formatCurrencyVND(total),
    logs: history
  };
}

// -------------------- DỮ LIỆU MẪU (SEED DATA CHUẨN) --------------------

const DEFAULT_PRODUCTS = [
  {
    id: "PROD-SS-S26U",
    slug: "samsung-galaxy-s26-ultra",
    name: "Samsung Galaxy S26 Ultra",
    brand: "Samsung",
    category: "Điện thoại",
    storage: "512GB",
    ram: "12GB",
    condition: "Mới",
    price: 36990000,
    oldPrice: 38990000,
    stock: 25,
    sold: 142,
    status: "Đang bán",
    badge: "Flagship 2026",
    imgBgColor: "theme-slate",
    image: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    imageUrl: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    thumbnail_url: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    description: "Flagship cao cấp nhất từ Samsung với Snapdragon 8 Elite Gen 5, bút S-Pen tích hợp và cụm camera 200MP đột phá."
  },
  {
    id: "PROD-APPLE-IP16P",
    slug: "iphone-16-pro",
    name: "iPhone 16 Pro",
    brand: "Apple",
    category: "Điện thoại",
    storage: "128GB",
    ram: "8GB",
    condition: "Mới",
    price: 28990000,
    oldPrice: 29990000,
    stock: 18,
    sold: 310,
    status: "Đang bán",
    badge: "Bán chạy",
    imgBgColor: "theme-sand",
    image: "https://lh3.googleusercontent.com/d/1XmN4305h3-5E1n8vL0Zz-NlC9O7QjG4b",
    imageUrl: "https://lh3.googleusercontent.com/d/1XmN4305h3-5E1n8vL0Zz-NlC9O7QjG4b",
    thumbnail_url: "https://lh3.googleusercontent.com/d/1XmN4305h3-5E1n8vL0Zz-NlC9O7QjG4b",
    description: "Khung viền Titan chuẩn hàng không vũ trụ, chip Apple A18 Pro mạnh mẽ và nút Camera Control thế hệ mới."
  },
  {
    id: "PROD-SS-S26",
    slug: "samsung-galaxy-s26",
    name: "Samsung Galaxy S26",
    brand: "Samsung",
    category: "Điện thoại",
    storage: "256GB",
    ram: "12GB",
    condition: "Mới",
    price: 22990000,
    oldPrice: 24990000,
    stock: 30,
    sold: 198,
    status: "Đang bán",
    badge: "Máy mới",
    imgBgColor: "theme-sage",
    image: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    imageUrl: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    thumbnail_url: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    description: "Màn hình Dynamic AMOLED 2X 120Hz mượt mà, tích hợp Galaxy AI đa nhiệm thông minh trong thiết kế công thái học gọn gàng."
  },
  {
    id: "PROD-XM-14T",
    slug: "xiaomi-14t-pro",
    name: "Xiaomi 14T Pro",
    brand: "Xiaomi",
    category: "Điện thoại",
    storage: "256GB",
    ram: "12GB",
    condition: "Mới",
    price: 16990000,
    oldPrice: 17990000,
    stock: 12,
    sold: 95,
    status: "Đang bán",
    badge: "Ống kính Leica",
    imgBgColor: "theme-slate",
    image: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    imageUrl: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    thumbnail_url: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    description: "Hệ thống thấu kính quang học Leica Summilux đỉnh cao, chip Dimensity 9300+ và sạc siêu nhanh HyperCharge 120W."
  },
  {
    id: "PROD-OPPO-X8",
    slug: "oppo-find-x8",
    name: "OPPO Find X8",
    brand: "OPPO",
    category: "Điện thoại",
    storage: "256GB",
    ram: "16GB",
    condition: "Mới",
    price: 22990000,
    oldPrice: 23990000,
    stock: 10,
    sold: 76,
    status: "Đang bán",
    badge: "Camera Hasselblad",
    imgBgColor: "theme-lilac",
    image: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    imageUrl: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    thumbnail_url: "https://lh3.googleusercontent.com/d/1Xl27P3rQJ2FjVv-T0Ewh4E4oXpQ_f9yR",
    description: "Cụm camera hợp tác cùng Hasselblad mang lại màu sắc chân thực, viền màn hình siêu mỏng đều 4 cạnh."
  },
  {
    id: "PROD-SS-S25",
    slug: "samsung-galaxy-s25",
    name: "Samsung Galaxy S25",
    brand: "Samsung",
    category: "Điện thoại",
    storage: "256GB",
    ram: "12GB",
    condition: "Mới",
    price: 19900000,
    oldPrice: 22900000,
    stock: 8,
    sold: 215,
    status: "Đang bán",
    badge: "Giá tốt",
    imgBgColor: "theme-sage",
    image: "https://cdn.tgdd.vn/Products/Images/42/333062/samsung-galaxy-s25-xanh-ngoc-thumb-600x600.jpg",
    imageUrl: "https://cdn.tgdd.vn/Products/Images/42/333062/samsung-galaxy-s25-xanh-ngoc-thumb-600x600.jpg",
    thumbnail_url: "https://cdn.tgdd.vn/Products/Images/42/333062/samsung-galaxy-s25-xanh-ngoc-thumb-600x600.jpg",
    description: "Thiết kế mỏng nhẹ tinh tế, camera 50MP chi tiết sắc nét và thời lượng pin tối ưu vượt trội."
  }
];

// 5 Tài khoản mẫu đại diện cho các Role (buyer | seller | admin) & Tier (NORMAL | VIP | VVIP)
const DEFAULT_USERS = [
  {
    id: "CUS-001",
    name: "Khang (Seller VIP)",
    email: "khang@mobi.example",
    password: "123456",
    phone: "0000000000",
    address: "Demo address 1 (HCMUS CS1)",
    role: "seller",
    tier: "VIP",
    totalOrders: 8,
    totalSpent: 56890000,
    joinedAt: "15/01/2026"
  },
  {
    id: "CUS-002",
    name: "Tiên (Buyer VVIP)",
    email: "tien@mobi.example",
    password: "123456",
    phone: "0000000002",
    address: "Demo address 2",
    role: "buyer",
    tier: "VVIP",
    totalOrders: 6,
    totalSpent: 46990000,
    joinedAt: "02/03/2026"
  },
  {
    id: "CUS-003",
    name: "Nam (Buyer Normal)",
    email: "nam@mobi.example",
    password: "123456",
    phone: "0000000003",
    address: "Demo address 3",
    role: "buyer",
    tier: "NORMAL",
    totalOrders: 1,
    totalSpent: 12490000,
    joinedAt: "10/10/2026"
  },
  {
    id: "CUS-004",
    name: "Duy (Buyer SVVIP)",
    email: "duy@mobi.example",
    password: "123456",
    phone: "0977889900",
    address: "Tòa Landmark 81, Vinhomes Central Park, Bình Thạnh, TP. Hồ Chí Minh",
    role: "buyer",
    tier: "SVVIP",
    totalOrders: 12,
    totalSpent: 145000000,
    joinedAt: "01/01/2026"
  },
  {
    id: "ADM-001",
    name: "Quản Trị Viên mobi.",
    email: "admin@mobi.example",
    password: "123456",
    phone: "0000000000",
    address: "Demo address 5",
    role: "admin",
    tier: "NORMAL",
    totalOrders: 5,
    totalSpent: 98920000,
    joinedAt: "01/01/2026"
  }
];

const DEFAULT_ORDERS = [];
const DEFAULT_CHATS = [];
const DEFAULT_REVIEWS = [];

function initMockStorage() {
  // Tự động thanh lọc data cũ mock (SP-001, Nova One, Phone M) nếu còn lưu trong trình duyệt
  try {
    const existingProducts = JSON.parse(localStorage.getItem("products"));
    if (!existingProducts || !Array.isArray(existingProducts) || existingProducts.some(p => String(p.id).startsWith("SP-") || p.name?.includes("Phone M"))) {
      localStorage.setItem("products", JSON.stringify(DEFAULT_PRODUCTS));
    }
  } catch (e) {
    localStorage.setItem("products", JSON.stringify(DEFAULT_PRODUCTS));
  }

  if (!localStorage.getItem("mobi_users")) {
    localStorage.setItem("mobi_users", JSON.stringify(DEFAULT_USERS));
  }
  // Không tự động gán tài khoản cho khách vãng lai chưa đăng nhập
  if (localStorage.getItem("mobi_user")) {
    try {
      const current = JSON.parse(localStorage.getItem("mobi_user"));
      if (current && current.email) {
        localStorage.setItem("mobi_user", JSON.stringify(normalizeUser(current)));
      } else {
        localStorage.removeItem("mobi_user");
      }
    } catch (e) {
      localStorage.removeItem("mobi_user");
    }
  }

    try {
    const existingOrders = JSON.parse(localStorage.getItem("orders"));
    if (!existingOrders || !Array.isArray(existingOrders) || existingOrders.some(o => o.id === "MOBI-54973" || o.id === "MOBI-34485" || o.id === "MOBI-46703" || o.id === "MOBI-40952" || o.id === "MOBI-25069")) {
      localStorage.setItem("orders", JSON.stringify([]));
    }
  } catch (e) {
    localStorage.setItem("orders", JSON.stringify([]));
  }

  try {
    const existingChats = JSON.parse(localStorage.getItem("chats"));
    if (!existingChats || !Array.isArray(existingChats) || existingChats.some(c => c.customerId === "CUS-001" || c.customerId === "CUS-002")) {
      localStorage.setItem("chats", JSON.stringify([]));
    }
  } catch (e) {
    localStorage.setItem("chats", JSON.stringify([]));
  }

  try {
    const existingReviews = JSON.parse(localStorage.getItem("reviews"));
    if (!existingReviews || !Array.isArray(existingReviews) || existingReviews.some(r => String(r.productId).startsWith("SP-"))) {
      localStorage.setItem("reviews", JSON.stringify(DEFAULT_REVIEWS));
    }
  } catch (e) {
    localStorage.setItem("reviews", JSON.stringify(DEFAULT_REVIEWS));
  }

  if (!localStorage.getItem("chats")) {
    localStorage.setItem("chats", JSON.stringify(DEFAULT_CHATS));
  }
}

initMockStorage();

// -------------------- AUTH & USER API --------------------

const UserAPI = {
  getAllUsers: () => {
    const raw = JSON.parse(localStorage.getItem("mobi_users")) || DEFAULT_USERS;
    return raw.map(normalizeUser);
  },
  getCurrent: () => {
    try {
      const raw = localStorage.getItem("mobi_user");
      if (!raw) return null;
      return normalizeUser(JSON.parse(raw));
    } catch {
      return null;
    }
  },
  updateProfile: (data) => {
    const current = UserAPI.getCurrent();
    const updated = normalizeUser(Object.assign({}, current, data));
    localStorage.setItem("mobi_user", JSON.stringify(updated));

    // Đồng bộ vào danh sách mobi_users
    const all = JSON.parse(localStorage.getItem("mobi_users")) || DEFAULT_USERS;
    const nextList = all.map(u => u.id === updated.id ? Object.assign({}, u, updated) : u);
    localStorage.setItem("mobi_users", JSON.stringify(nextList));
    return updated;
  },
  // Hàm phục vụ test nhanh Role (buyer | seller | admin) và Tier (NORMAL | VIP | VVIP)
  setRoleAndTier: (role, tier) => {
    const current = UserAPI.getCurrent();
    const spentMap = { NORMAL: 8500000, VIP: 24500000, VVIP: 73730000 };
    const nextTier = tier ? normalizeTier(tier) : current.tier;
    const nextSpent = spentMap[nextTier] ?? current.stats.totalSpent;

    return UserAPI.updateProfile({
      role: role || current.role,
      tier: nextTier,
      totalSpent: nextSpent,
      stats: Object.assign({}, current.stats, { totalSpent: nextSpent })
    });
  }
};

const AuthAPI = {
  login: async (email, password) => {
    localStorage.removeItem("mobi_logged_out");
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (window.MobiAPI && window.MobiAPI.auth) {
      try {
        const user = await window.MobiAPI.auth.login(cleanEmail, password);
        if (user) {
          const normalized = normalizeUser(user);
          localStorage.setItem("mobi_user", JSON.stringify(normalized));
          return normalized;
        }
      } catch (err) {
        console.warn("Backend login warning:", err.message);
        if (err.status === 401 || err.status === 400) {
          throw err;
        }
      }
    }

    await new Promise(r => setTimeout(r, 250));
    const users = JSON.parse(localStorage.getItem("mobi_users")) || DEFAULT_USERS;

    let matched = users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!matched) {
      // Nếu nhập email bất kỳ khi test, tạo phiên buyer mặc định với email đó
      matched = Object.assign({}, DEFAULT_USERS[0], {
        id: "CUS-DEMO",
        email: cleanEmail || "khachhang@mobi.example",
        name: cleanEmail.split("@")[0] || "Khách hàng mobi.",
        role: cleanEmail.includes("admin") ? "admin" : (cleanEmail.includes("seller") ? "seller" : "buyer")
      });
    }

    const normalized = normalizeUser(matched);
    localStorage.setItem("mobi_user", JSON.stringify(normalized));
    localStorage.setItem("mobi_token", "session_token_" + (matched.id || "demo") + "_" + Date.now());
    return normalized;
  },
  register: async (userData) => {
    localStorage.removeItem("mobi_logged_out");
    if (window.MobiAPI && window.MobiAPI.auth) {
      try {
        const user = await window.MobiAPI.auth.register(userData);
        if (user) {
          const normalized = normalizeUser(user);
          localStorage.setItem("mobi_user", JSON.stringify(normalized));
          const users = JSON.parse(localStorage.getItem("mobi_users")) || DEFAULT_USERS;
          if (!users.some(u => u.email.toLowerCase() === normalized.email.toLowerCase())) {
            users.push(normalized);
            localStorage.setItem("mobi_users", JSON.stringify(users));
          }
          return normalized;
        }
      } catch (err) {
        throw err;
      }
    }

    const users = JSON.parse(localStorage.getItem("mobi_users")) || DEFAULT_USERS;
    if (users.some(u => u.email.toLowerCase() === userData.email.toLowerCase())) {
      throw new Error("Email này đã được sử dụng");
    }
    const isSeller = userData.role === 'seller';
    const newUser = normalizeUser({
      id: (isSeller ? "SEL-" : "CUS-") + Date.now().toString().slice(-4),
      name: userData.name,
      email: userData.email,
      phone: userData.phone || "",
      role: isSeller ? "seller" : "buyer",
      tier: "NORMAL",
      totalSpent: 0,
      shopName: userData.shopName || "",
      sellerType: userData.sellerType || "",
      taxCode: userData.taxCode || "",
      idCardNumber: userData.idCardNumber || "",
      bankAccount: userData.bankAccount || "",
      bankName: userData.bankName || "",
      warehouseAddress: userData.warehouseAddress || "",
      address: userData.address || ""
    });
    users.push(newUser);
    localStorage.setItem("mobi_users", JSON.stringify(users));
    localStorage.setItem("mobi_user", JSON.stringify(newUser));
    localStorage.setItem("mobi_token", "session_token_" + newUser.id + "_" + Date.now());
    return newUser;
  },
  switchTestAccount: async (accountId) => {
    localStorage.removeItem("mobi_logged_out");
    if (window.MobiAPI && window.MobiAPI.auth) {
      try {
        const user = await window.MobiAPI.auth.switchAccount(accountId);
        if (user) {
          const normalized = normalizeUser(user);
          localStorage.setItem("mobi_user", JSON.stringify(normalized));
          return normalized;
        }
      } catch (e) {}
    }
    const users = JSON.parse(localStorage.getItem("mobi_users")) || DEFAULT_USERS;
    const target = users.find(u => u.id === accountId) || users[0];
    const normalized = normalizeUser(target);
    localStorage.setItem("mobi_user", JSON.stringify(normalized));
    localStorage.setItem("mobi_token", "session_token_" + (target.id || "demo") + "_" + Date.now());
    return normalized;
  },
  logout: () => {
    localStorage.setItem("mobi_logged_out", "true");
    if (window.MobiAPI && window.MobiAPI.auth) {
      window.MobiAPI.auth.logout().catch(() => {});
    }
    localStorage.removeItem("mobi_user");
    localStorage.removeItem("mobi_token");
    const isSub = window.location.pathname.includes("/seller/") || window.location.pathname.includes("/admin/");
    window.location.href = isSub ? "../login.html" : "login.html";
  }
};

// -------------------- PRODUCT API --------------------

const ProductAPI = {
  getAll: () => JSON.parse(localStorage.getItem("products")) || DEFAULT_PRODUCTS,
  getById: (id) => ProductAPI.getAll().find(p => p.id === id) || null,
  add: (product) => {
    const list = ProductAPI.getAll();
    const newItem = Object.assign({
      id: "SP-" + String(list.length + 1).padStart(3, "0"),
      sold: 0,
      status: Number(product.stock) > 0 ? "Đang bán" : "Hết hàng",
      imgBgColor: "theme-sage"
    }, product);
    list.unshift(newItem);
    localStorage.setItem("products", JSON.stringify(list));
    return newItem;
  },
  update: (id, data) => {
    const list = ProductAPI.getAll().map(p => p.id === id ? Object.assign({}, p, data) : p);
    localStorage.setItem("products", JSON.stringify(list));
    return ProductAPI.getById(id);
  },
  remove: (id) => {
    const list = ProductAPI.getAll().filter(p => p.id !== id);
    localStorage.setItem("products", JSON.stringify(list));
  },
  getBestSellers: (limit = 5) => {
    return [...ProductAPI.getAll()].sort((a, b) => (b.sold || 0) - (a.sold || 0)).slice(0, limit);
  },
  getLowStock: (threshold = 5) => {
    return ProductAPI.getAll().filter(p => Number(p.stock) <= threshold);
  }
};

// -------------------- ORDER API (Chuẩn hoá Sync & Async) --------------------

const OrderAPI = {
  getAll: () => {
    try {
      const raw = JSON.parse(localStorage.getItem("orders") || "[]");
      return Array.isArray(raw) ? raw.map(normalizeOrder).filter(Boolean) : [];
    } catch {
      return [];
    }
  },
  getById: (id) => {
    const user = UserAPI.getCurrent();
    const all = OrderAPI.getAll();
    if (!id) {
      if (user && user.role === "buyer") {
        const own = all.filter(o => o.customerId === user.id || (user.email && o.email?.toLowerCase() === user.email.toLowerCase()));
        return own[0] || null;
      }
      return null;
    }
    const cleanId = String(id).replace(/^#/, "").trim().toUpperCase();
    const order = all.find(o => o.id.toUpperCase() === cleanId);
    if (!order) return null;

    // Phân quyền bảo mật:
    // - Admin & Seller xem được toàn bộ đơn
    if (user && (user.role === 'admin' || user.role === 'seller')) {
      return order;
    }

    // - Buyer CHỈ được xem đơn của chính mình
    if (user && user.role === 'buyer') {
      const isOwn = (order.customerId && order.customerId === user.id) ||
                    (order.email && user.email && order.email.toLowerCase() === user.email.toLowerCase());
      if (!isOwn) {
        const err = new Error('Bạn không có quyền truy cập đơn hàng của người khác');
        err.status = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }
      return order;
    }

    // - Khách vãng lai: nếu đơn thuộc về tài khoản thành viên thì yêu cầu đăng nhập
    if (order.customerId) {
      const err = new Error('Đơn hàng này thuộc về tài khoản thành viên. Vui lòng đăng nhập để xem chi tiết.');
      err.status = 401;
      err.code = 'UNAUTHORIZED';
      throw err;
    }

    return order;
  },
  getLatest: async () => {
    await new Promise(r => setTimeout(r, 120));
    const user = UserAPI.getCurrent();
    const all = OrderAPI.getAll();
    if (user && user.role === "buyer") {
      const own = all.filter(o => o.customerId === user.id || (user.email && o.email?.toLowerCase() === user.email.toLowerCase()));
      return own[0] || null; // Chỉ trả về đơn của chính khách hàng này, không trả về đơn của người khác!
    }
    if (user && (user.role === "admin" || user.role === "seller")) {
      return all[0] || null;
    }
    return null; // Khách vãng lai chưa có đơn => trả về null
  },
  /**
   * Chuẩn API phân trang & lọc theo trạng thái dành cho profile.html
   * Nhận: { page = 1, limit = 10, status = "all" }
   * Trả về Promise: { items: [...], pagination: { page, limit, totalItems, totalPages } }
   */
  getMyOrders: async ({ page = 1, limit = 10, status = "all" } = {}) => {
    if (window.MobiAPI && window.MobiAPI.orders) {
      try {
        const res = await window.MobiAPI.orders.getMyOrders({
          page,
          limit,
          status: status === "all" ? undefined : status
        });
        if (res && res.orders) {
          return {
            items: res.orders.map(normalizeOrder),
            pagination: {
              page: res.pagination.page,
              limit: res.pagination.limit,
              totalItems: res.pagination.totalItems,
              totalAll: res.pagination.totalItems,
              totalPages: res.pagination.totalPages
            }
          };
        }
      } catch (e) {
        console.warn("Backend getMyOrders failed, falling back to local:", e.message);
      }
    }

    await new Promise(r => setTimeout(r, 150));
    const user = UserAPI.getCurrent();
    const allOrders = OrderAPI.getAll();

    // Nếu là buyer thì lọc đơn của chính user đó; nếu là seller/admin thì xem được toàn bộ đơn để tiện kiểm tra
    let userOrders = [];
    if (user) {
      userOrders = user.role === "buyer"
        ? allOrders.filter(o => o.customerId === user.id || (user.email && o.shipping && o.shipping.email && o.shipping.email.toLowerCase() === user.email.toLowerCase()))
        : allOrders;
    }

    const totalAll = userOrders.length;

    const filtered = (!status || status === "all")
      ? userOrders
      : userOrders.filter(o => o.status === normalizeStatus(status));

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const startIdx = (safePage - 1) * limit;
    const pagedItems = filtered.slice(startIdx, startIdx + limit);

    return {
      items: pagedItems,
      pagination: {
        page: safePage,
        limit: limit,
        totalItems: totalItems,
        totalAll: totalAll,
        totalPages: totalPages
      }
    };
  },
  create: (orderPayload = {}) => {
    const list = OrderAPI.getAll();
    const user = UserAPI.getCurrent();
    const nowIso = new Date().toISOString();

    const rawNew = Object.assign({
      id: orderPayload.id || ("MOBI-" + Math.floor(10000 + Math.random() * 90000)),
      customerId: user.id,
      customer: orderPayload.customer || user.name,
      phone: orderPayload.phone || user.phone,
      email: orderPayload.email || user.email,
      address: orderPayload.address || user.address,
      status: "PENDING",
      createdAt: nowIso,
      items: orderPayload.items || DEFAULT_ORDERS[0].items,
      history: [
        {
          status: "PENDING",
          occurredAt: nowIso,
          title: "Đặt hàng & xác nhận thanh toán",
          description: "Đơn hàng đã được khởi tạo trên hệ thống mobi."
        }
      ]
    }, orderPayload);

    const normalized = normalizeOrder(rawNew);
    list.unshift(normalized);
    localStorage.setItem("orders", JSON.stringify(list));
    return normalized;
  },
  updateStatus: (id, newStatus, extra = {}) => {
    const statusCode = normalizeStatus(newStatus);
    const statusInfo = ORDER_STATUS[statusCode];
    const nowIso = new Date().toISOString();

    if (window.MobiAPI && window.MobiAPI.admin) {
      window.MobiAPI.admin.updateOrderStatus(id, statusCode, extra).catch(e => console.warn("Backend updateOrderStatus:", e.message));
    }

    const list = OrderAPI.getAll().map(order => {
      if (order.id.toUpperCase() !== String(id).trim().toUpperCase()) return order;

      if (order.status === "DELIVERED" || order.status === "CANCELLED") {
        console.warn(`[OrderAPI] Đơn #${order.id} đã ở trạng thái kết thúc (${order.status}), không thể thay đổi.`);
        return order;
      }

      const updated = Object.assign({}, order, {
        status: statusCode,
        statusLabel: statusInfo.label
      });
      updated.timestamps = Object.assign({}, order.timestamps);
      updated.shipping = Object.assign({}, order.shipping);
      if (extra.carrier) updated.shipping.carrier = extra.carrier;
      if (extra.trackingCode) updated.shipping.trackingCode = extra.trackingCode;
      if (extra.note) updated.shipping.note = extra.note;
      updated.history = Array.isArray(order.history) ? [...order.history] : [];

      const isStatusChanged = (order.status !== statusCode);
      const isCustomNote = Boolean(extra.note && (!order.history[0] || order.history[0].description !== extra.note));

      if (isStatusChanged || isCustomNote) {
        if (statusCode === "APPROVED") {
          updated.timestamps.approved = nowIso;
          updated.history.unshift({
            status: "APPROVED",
            occurredAt: nowIso,
            title: "Shop đã duyệt & kiểm định máy",
            description: customDesc || "Kỹ thuật viên đã hoàn tất kiểm tra ngoại hình, pin và đóng gói tiêu chuẩn."
          });
        } else if (statusCode === "SHIPPING") {
          if (!updated.timestamps.approved) updated.timestamps.approved = nowIso;
          updated.timestamps.shipping = nowIso;
          if (!updated.shipping.carrier || updated.shipping.carrier === "Đang chờ điều phối") {
            updated.shipping.carrier = extra.carrier || "GHTK Express";
          }
          if (extra.trackingCode) {
            updated.shipping.trackingCode = extra.trackingCode;
          }
          updated.history.unshift({
            status: "SHIPPING",
            occurredAt: nowIso,
            title: "Đang giao hàng",
            description: customDesc || `Bàn giao cho ${updated.shipping.carrier} (Mã vận đơn: ${updated.shipping.trackingCode}).`
          });
        } else if (statusCode === "DELIVERED") {
          if (!updated.timestamps.approved) updated.timestamps.approved = nowIso;
          if (!updated.timestamps.shipping) updated.timestamps.shipping = nowIso;
          updated.timestamps.completed = nowIso;
          updated.history.unshift({
            status: "DELIVERED",
            occurredAt: nowIso,
            title: "Giao hàng thành công",
            description: customDesc || "Khách hàng đã nhận máy. Bảo hành điện tử chính thức có hiệu lực."
          });
        } else if (statusCode === "CANCELLED") {
          updated.history.unshift({
            status: "CANCELLED",
            occurredAt: nowIso,
            title: "Đơn hàng đã huỷ",
            description: customDesc || "Đơn hàng đã được huỷ theo yêu cầu."
          });
        }
      }

      // Deduplicate history entries
      const seen = new Set();
      updated.history = updated.history.filter(h => {
        const k = `${h.status}_${h.title}_${h.description}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });

      return normalizeOrder(updated);
    });

    localStorage.setItem("orders", JSON.stringify(list));
    return OrderAPI.getById(id);
  }
};

// Tạo alias OrderService để tương thích với cả 2 chuẩn gọi trong track-order.js
window.OrderService = {
  getById: async (id, token) => {
    if (window.MobiAPI && window.MobiAPI.orders && id) {
      try {
        const queryToken = token || new URLSearchParams(window.location.search).get("token");
        const order = await window.MobiAPI.orders.getById(id, queryToken);
        if (order) return normalizeOrder(order);
      } catch (e) {
        if (e.status === 403 || e.status === 401 || (e.message && e.message.includes('quyền'))) {
          // Bắt buộc ném lỗi phân quyền, KHÔNG được tự ý rơi vào mock xem trộm đơn
          throw e;
        }
        console.warn("Backend getById order warning:", e.message);
      }
    }
    await new Promise(r => setTimeout(r, 120));
    return OrderAPI.getById(id);
  },
  getLatest: () => OrderAPI.getLatest()
};

// -------------------- REVIEW, CUSTOMER & CHAT API --------------------

const ReviewAPI = {
  getAll: () => JSON.parse(localStorage.getItem("reviews")) || DEFAULT_REVIEWS,
  getByRating: (star) => ReviewAPI.getAll().filter(r => Number(r.rating) === Number(star)),
  reply: (id, text) => {
    const list = ReviewAPI.getAll().map(r => r.id === id ? Object.assign({}, r, { reply: text }) : r);
    localStorage.setItem("reviews", JSON.stringify(list));
  },
  getUnrepliedLowRating: () => ReviewAPI.getAll().filter(r => r.rating <= 2 && !r.reply)
};

const CustomerAPI = {
  getAll: () => {
    const orders = OrderAPI.getAll();
    const map = new Map();

    // Đồng bộ người dùng đã đăng ký tài khoản từ PostgreSQL database nếu có
    try {
      const dbUsers = JSON.parse(localStorage.getItem("mobi_users") || "[]");
      dbUsers.filter(u => u && u.role === "buyer").forEach(u => {
        const key = u.phone || u.email;
        if (key && !map.has(key)) {
          map.set(key, {
            id: u.id,
            name: u.full_name || u.name || u.email,
            phone: u.phone || "---",
            email: u.email,
            address: u.address || "---",
            totalOrders: 0,
            totalSpent: 0,
            lastOrderDate: "---"
          });
        }
      });
    } catch (e) {}

    // Tổng hợp từ các đơn hàng thực tế
    orders.forEach(o => {
      const ship = o.shipping || {};
      const key = ship.phone || ship.customer || o.recipient_phone || o.recipient_name;
      if (!key) return;
      if (!map.has(key)) {
        map.set(key, {
          id: o.customerId || ("CUS-" + (map.size + 1)),
          name: ship.customer || o.recipient_name || "Khách hàng",
          phone: ship.phone || o.recipient_phone || "---",
          email: ship.email || "",
          address: ship.address || o.shipping_address || "---",
          totalOrders: 0,
          totalSpent: 0,
          lastOrderDate: o.date || "27/10/2026"
        });
      }
      const c = map.get(key);
      c.totalOrders += 1;
      if (o.status !== "CANCELLED") {
        c.totalSpent += (Number(o.summary?.total ?? o.total) || 0);
      }
      if (o.date) c.lastOrderDate = o.date;
    });

    return Array.from(map.values()).map(c => {
      const tierCode = calculateTierFromSpent(c.totalSpent);
      return Object.assign(c, {
        tier: tierCode,
        tierLabel: USER_TIERS[tierCode]?.label || "Thành viên Thường"
      });
    });
  }
};

const ChatAPI = {
  getConversations: () => {
    let list = [];
    try {
      const saved = JSON.parse(localStorage.getItem("chats") || "null");
      list = (Array.isArray(saved) && saved.length) ? saved : DEFAULT_CHATS;
    } catch (e) {
      list = DEFAULT_CHATS;
    }

    const user = typeof UserAPI !== "undefined" ? UserAPI.getCurrent() : null;
    if (!user) return [];
    if (user.role === "admin") return list;
    if (user.role === "seller") {
      const shopId = user.shopId || "SHOP-Q5";
      return list.filter(c => {
        const cShop = c.customerId.includes("__") ? c.customerId.split("__")[1] : (c.shopId || "SHOP-Q5");
        return cShop.toUpperCase() === shopId.toUpperCase() || c.customerId === user.id;
      });
    }

    // Khách hàng (Buyer): CHỈ xem cuộc trò chuyện của chính mình!
    return list.filter(c => {
      const baseId = c.customerId.includes("__") ? c.customerId.split("__")[0] : c.customerId;
      return baseId === user.id || (user.name && c.customerName && c.customerName.includes(user.name));
    });
  },
  getMessages: (customerId, shopId = null) => {
    const key = (shopId && !String(customerId).includes("__") && String(shopId).toUpperCase() !== "SHOP-Q5")
      ? `${customerId}__${String(shopId).toUpperCase()}`
      : customerId;
    const conv = ChatAPI.getConversations().find(c => c.customerId === key);
    return conv ? conv.messages : [];
  },
  setMessages: (customerId, shopId = "SHOP-Q5", messages = [], customerName = null) => {
    const now = new Date().toTimeString().slice(0, 5);
    const key = (shopId && !String(customerId).includes("__") && String(shopId).toUpperCase() !== "SHOP-Q5")
      ? `${customerId}__${String(shopId).toUpperCase()}`
      : customerId;
    const resolvedShop = (window.MobiShopRegistry && window.MobiShopRegistry.getById(shopId)) || {
      id: shopId || "SHOP-Q5",
      name: "mobi. Flagship Center — CN Quận 5",
      shortName: "CN Quận 5",
      manager: "Nguyễn Thành Khang"
    };
    const list = [...ChatAPI.getConversations()];
    const idx = list.findIndex(c => c.customerId === key);
    if (idx >= 0) {
      list[idx] = Object.assign({}, list[idx], {
        messages,
        updatedAt: now
      });
    } else {
      list.unshift({
        id: "CHAT-" + Date.now(),
        customerId: key,
        customerName: customerName || "Khách hàng (" + key + ")",
        shopId: resolvedShop.id,
        shopName: resolvedShop.name,
        orderId: resolvedShop.id,
        unread: false,
        updatedAt: now,
        messages
      });
    }
    localStorage.setItem("chats", JSON.stringify(list));
  },
  sendMessage: (customerId, text, sender = "seller", customerName = null, orderId = null, shopId = "SHOP-Q5", syncRemote = true) => {
    const now = new Date().toTimeString().slice(0, 5);
    const key = (shopId && !String(customerId).includes("__") && String(shopId).toUpperCase() !== "SHOP-Q5")
      ? `${customerId}__${String(shopId).toUpperCase()}`
      : customerId;
    const resolvedShop = (window.MobiShopRegistry && window.MobiShopRegistry.getById(shopId)) || {
      id: shopId || "SHOP-Q5",
      name: "mobi. Flagship Center — CN Quận 5",
      shortName: "CN Quận 5",
      manager: "Nguyễn Thành Khang"
    };
    const list = [...ChatAPI.getConversations()];
    const idx = list.findIndex(c => c.customerId === key);
    if (idx >= 0) {
      const c = list[idx];
      const msgs = [...(c.messages || []), { sender, text, time: now }];
      list[idx] = Object.assign({}, c, {
        messages: msgs,
        updatedAt: now,
        unread: sender === "customer"
      });
    } else {
      list.unshift({
        id: "CHAT-" + Date.now(),
        customerId: key,
        customerName: customerName || "Khách hàng (" + key + ")",
        shopId: resolvedShop.id,
        shopName: resolvedShop.name,
        orderId: orderId || resolvedShop.id,
        unread: sender === "customer",
        updatedAt: now,
        messages: [
          { sender, text, time: now }
        ]
      });
    }
    localStorage.setItem("chats", JSON.stringify(list));
    if (syncRemote && window.MobiAPI && window.MobiAPI.chat && window.MobiAPI.chat.sendMessage) {
      window.MobiAPI.chat.sendMessage(key, {
        text,
        sender,
        customerName: customerName || "Khách hàng",
        orderId: orderId || resolvedShop.id,
        shopId: resolvedShop.id
      }).catch(() => {});
    }
  }
};

function renderOrderStatusBadge(status) {
  const code = normalizeStatus(status);
  const info = ORDER_STATUS[code] || ORDER_STATUS.PENDING;
  return `<span class="status-badge ${info.badgeClass}">${info.label}</span>`;
}
// ==========================================
// MOCK WARRANTY API (Fallback for offline)
// ==========================================
const WarrantyAPI = {
  lookup: async (rawInput) => {
    // If remote MobiAPI is available, prefer remote API
    if (window.MobiAPI && window.MobiAPI.client && window.MobiAPI.client.baseUrl) {
      try {
        const url = window.MobiAPI.client.baseUrl + '/warranty/lookup?query=' + encodeURIComponent(rawInput || '');
        const res = await fetch(url);
        return await res.json();
      } catch (e) {
        // Fallback to local mock below
      }
    }

    const trimmed = (rawInput || '').trim();
    const clean = trimmed.replace(/^#/, '').trim().toUpperCase();

    if (!clean || clean.length < 5 || !/^[A-Z0-9_-]+$/.test(clean)) {
      return {
        success: false,
        status: 'INVALID',
        message: `Mã tra cứu "${trimmed}" không đúng định dạng. Vui lòng nhập đúng 15 chữ số IMEI (vd: 356891094829102) hoặc Mã đơn hàng đầy đủ (vd: #MOBI-35725).`
      };
    }

    if (clean === '356891094829102' || clean === 'MOBI-35725') {
      return {
        success: true,
        status: 'ACTIVE',
        statusLabel: 'Còn hạn bảo hành',
        data: {
          code: clean,
          imei: clean.length === 15 ? clean : '359102837482910',
          productName: clean === '356891094829102' ? 'iPhone 16 Pro 256GB' : 'Samsung Galaxy S25 Ultra 512GB',
          color: clean === '356891094829102' ? 'Titan Sa Mạc' : 'Titan Đen',
          storage: clean === '356891094829102' ? '256GB' : '512GB',
          condition: 'Máy mới 100% (Nguyên seal)',
          batteryHealth: '100%',
          customerName: 'Nguyễn Thành Khang',
          customerPhone: '090****567',
          purchaseDate: '22/09/2026',
          warrantyEndDate: '22/09/2027',
          daysRemaining: 325,
          daysOverdue: 0,
          warrantyType: 'Bảo Hành Toàn Diện 12 Tháng (Nguồn & Màn hình)',
          returnPeriodDays: 30,
          inspectionStatus: 'Đạt 18/18 tiêu chuẩn xuất xưởng mobi. Certified',
          serviceCenters: 'Bất kỳ chi nhánh nào trong 4 chi nhánh của hệ thống mobi.'
        }
      };
    }

    if (clean === '352849102847591' || clean === 'MOBI-10024') {
      return {
        success: true,
        status: 'EXPIRED',
        statusLabel: 'Đã hết hạn bảo hành',
        data: {
          code: clean,
          imei: clean.length === 15 ? clean : '357192840192847',
          productName: clean === '352849102847591' ? 'iPhone 13 Pro 128GB (Like New 99%)' : 'Samsung Galaxy S22 Ultra 512GB',
          color: clean === '352849102847591' ? 'Xanh Sierra' : 'Burgundy',
          storage: clean === '352849102847591' ? '128GB' : '512GB',
          condition: clean === '352849102847591' ? 'Máy cũ Like New 99%' : 'Máy mới 100%',
          batteryHealth: '89%',
          customerName: 'Lê Quốc Bảo',
          customerPhone: '093****999',
          purchaseDate: '07/09/2025',
          warrantyEndDate: '07/09/2026',
          daysRemaining: 0,
          daysOverdue: 55,
          warrantyType: 'Bảo Hành Tiêu Chuẩn 6 Tháng (mobi. Care)',
          returnPeriodDays: 30,
          inspectionStatus: 'Đạt 18/18 tiêu chuẩn xuất xưởng mobi. Certified',
          serviceCenters: 'Bất kỳ chi nhánh nào trong 4 chi nhánh của hệ thống mobi.'
        }
      };
    }

    return {
      success: false,
      status: 'NOT_FOUND',
      message: `Không tìm thấy hồ sơ bảo hành cho mã "${trimmed}". Thiết bị chưa được kích hoạt bảo hành tại hệ thống mobi. hoặc mã chưa chính xác. Vui lòng kiểm tra lại 15 chữ số IMEI trên thân máy/vỏ hộp hoặc Mã đơn hàng #MOBI-xxxxx.`
    };
  }
};
window.WarrantyAPI = WarrantyAPI;
if (window.MobiAPI && !window.MobiAPI.warranty) {
  window.MobiAPI.warranty = WarrantyAPI;
}
