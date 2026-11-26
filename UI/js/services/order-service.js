
/**
 * Order Service
 * Nhiệm vụ:
 * - Lấy dữ liệu từ mock hoặc API.
 * - Chuẩn hóa dữ liệu đầu vào.
 * - Không xử lý DOM tại đây.
 */

const OrderService = (() => {
  const STATUS_MAP = {
    "Chờ duyệt": "PENDING",
    "Đã duyệt": "APPROVED",
    "Đang giao": "SHIPPING",
    "Đã giao": "DELIVERED",
    "Đã huỷ": "CANCELLED",
    "Đã hủy": "CANCELLED",

    PENDING: "PENDING",
    APPROVED: "APPROVED",
    SHIPPING: "SHIPPING",
    DELIVERED: "DELIVERED",
    CANCELLED: "CANCELLED"
  };

  function normalizeStatus(status) {
    return STATUS_MAP[String(status ?? "").trim()]
      ?? "UNKNOWN";
  }

  function toNumber(value, fallback = 0) {
    const number = Number(value);

    return Number.isFinite(number)
      ? number
      : fallback;
  }

  function toText(value, fallback = "") {
    return value == null ? fallback : String(value);
  }

  function normalizeOrder(raw) {
    if (!raw || typeof raw !== "object") {
      return null;
    }

    const rawItems = Array.isArray(raw.items)
      ? raw.items
      : [];

    const rawHistory = Array.isArray(raw.history)
      ? raw.history
      : Array.isArray(raw.logs)
        ? raw.logs
        : [];

    const shipping = raw.shipping ?? {};

    const items = rawItems.map(item => ({
      productId: toText(item.productId ?? item.id),
      name: toText(item.name, "Sản phẩm"),
      variant: toText(item.variant),
      price: toNumber(item.price),
      quantity: Math.max(
        0,
        toNumber(item.quantity ?? item.qty)
      ),
      imageUrl: toText(item.imageUrl),
      theme: toText(item.theme)
    }));

    const subtotal = toNumber(
      raw.summary?.subtotal ?? raw.subtotal,
      items.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
      )
    );

    const discount = toNumber(
      raw.summary?.discount ?? raw.discount
    );

    const shippingFee = toNumber(
      raw.summary?.shippingFee ?? raw.shippingFee,
      0
    );

    const total = toNumber(
      raw.summary?.total ?? raw.total,
      Math.max(0, subtotal - discount + shippingFee)
    );

    return {
      id: toText(raw.id),
      status: normalizeStatus(raw.status),

      createdAt: toText(
        raw.createdAt ?? raw.date,
        ""
      ),

      payment: {
        method: toText(
          raw.payment?.method ?? raw.method,
          "Chưa cập nhật"
        ),
        status: toText(raw.payment?.status)
      },

      shipping: {
        customer: toText(
          shipping.customer ?? raw.customer
        ),
        phone: toText(
          shipping.phone ?? raw.phone
        ),
        address: toText(
          shipping.address ?? raw.address
        ),
        carrier: toText(
          shipping.carrier ?? raw.carrier,
          "Chưa cập nhật"
        ),
        trackingCode: toText(
          shipping.trackingCode ?? raw.trackingCode,
          "Chưa cấp mã"
        ),
        note: toText(
          shipping.note ?? raw.note,
          "Không có ghi chú"
        )
      },

      items,

      summary: {
        subtotal,
        discount,
        shippingFee,
        total,
        currency: toText(
          raw.summary?.currency,
          "VND"
        )
      },

      history: rawHistory.map(log => ({
        title: toText(
          log.title,
          "Cập nhật đơn hàng"
        ),
        description: toText(
          log.description ?? log.desc
        ),
        occurredAt: toText(
          log.occurredAt ?? log.time
        ),
        status: normalizeStatus(log.status)
      })),

      // Giữ lại dữ liệu timeline nếu mock đã có.
      timestamps: raw.timestamps ?? {}
    };
  }

  async function getById(id) {
    if (!id || !String(id).trim()) {
      return null;
    }

    // Hiện tại dùng mock.
    // Sau này thay phần này bằng fetch() đến backend.
    const raw = await OrderAPI.getById(String(id).trim());

    return normalizeOrder(raw);
  }

  async function getLatest() {
    // Dùng cho trang demo khi chưa có mã đơn trên URL.
    const orders = await OrderAPI.getAll();
    const firstOrder = Array.isArray(orders)
      ? orders[0]
      : null;

    return normalizeOrder(firstOrder);
  }

  return {
    getById,
    getLatest,
    normalizeOrder
  };
})();
