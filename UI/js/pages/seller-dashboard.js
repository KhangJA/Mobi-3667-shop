/**
 * js/seller-dashboard.js — logic cho seller/dashboard.html
 * Phụ thuộc: Chart.js (CDN) và js/mock-api/api-mock.js
 */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const PROFIT_RATE = 0.22; // lợi nhuận ước tính — thay bằng giá vốn thật khi có backend
  const state = { view: "overview", orderFilter: "all", star: "all", chatId: null, period: "7d" };
  const charts = {};
  let lastFocus = null;

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const initials = n => String(n || "?").trim().split(/\s+/).slice(-2).map(w => w[0]).join("").toUpperCase() || "?";
  const stars = n => "★".repeat(n) + "☆".repeat(5 - n);
  const profitOf = v => Math.round(v * PROFIT_RATE);

  function toast(msg, type = "") {
    const el = document.createElement("div");
    el.className = "toast" + (type ? " " + type : "");
    el.textContent = msg;
    $("toast-stack").appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  /* ---------- Kiểm tra quyền: seller hoặc admin ---------- */
  const me = UserAPI.getCurrent();
  if (me.role !== "seller" && me.role !== "admin") {
    $("seller-shell").style.display = "none";
    $("access-denied").classList.add("show");
    $("btn-dev-seller").addEventListener("click", () => { AuthAPI.switchTestAccount("SEL-001"); location.reload(); });
    return;
  }
  $("access-denied").remove();

  /* ---------- Tiện ích ngày ---------- */
  function orderDate(o) {
    let d = new Date(o.createdAt);
    if (isNaN(d)) { const [dd, mm, yy] = String(o.date).split("/").map(Number); d = new Date(yy, mm - 1, dd); }
    return d;
  }
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const pad = n => String(n).padStart(2, "0");
  const toInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ddmm = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  const liveOrders = () => OrderAPI.getAll().filter(o => o.status !== "CANCELLED");
  const sumTotal = list => list.reduce((s, o) => s + (Number(o.summary.total) || 0), 0);
  // Mốc "hôm nay" của biểu đồ = ngày có đơn mới nhất, để dữ liệu mẫu luôn có số liệu
  function anchorDate() {
    const all = OrderAPI.getAll();
    return all.length ? startOfDay(new Date(Math.max(...all.map(o => orderDate(o).getTime())))) : startOfDay(new Date());
  }

  /* ---------- Chart.js helper ---------- */
  function setupChartDefaults() {
    if (typeof Chart === "undefined") return;
    const d = Chart.defaults, t = d.plugins.tooltip;
    d.font.family = '"Segoe UI", Arial, Helvetica, sans-serif'; d.font.size = 13; d.color = "#4A5A50";
    Object.assign(t, { backgroundColor: "#14241B", titleColor: "#98D8B1", bodyColor: "#FFFFFF", padding: 14, cornerRadius: 12 });
  }
  function drawChart(key, canvasId, config) {
    const canvas = $(canvasId);
    if (!canvas) return; // thư viện biểu đồ không tải được ở lần render trước
    if (charts[key]) { charts[key].destroy(); delete charts[key]; }
    if (typeof Chart === "undefined") {
      canvas.parentElement.innerHTML = '<div class="chart-note">Không tải được thư viện biểu đồ. Kiểm tra kết nối mạng.</div>';
      return;
    }
    charts[key] = new Chart(canvas.getContext("2d"), config);
  }
  function grad(id, h, c1, c2) {
    const ctx = $(id)?.getContext("2d");
    if (!ctx) return c1;
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, c1); g.addColorStop(1, c2); return g;
  }
  const triệu = v => v.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

  /* ---------- Số liệu theo kỳ (từ đơn hàng thật) ---------- */
  function buildSeries(period) {
    const anchor = anchorDate();
    const orders = liveOrders();
    const buckets = [];
    if (period === "7d") {
      for (let i = 6; i >= 0; i--) { const s = new Date(anchor); s.setDate(s.getDate() - i); const e = new Date(s); e.setDate(e.getDate() + 1); buckets.push({ label: ddmm(s), s, e }); }
    } else if (period === "30d") {
      for (let k = 0; k < 4; k++) { const s = new Date(anchor); s.setDate(s.getDate() - 27 + k * 7); const e = new Date(s); e.setDate(e.getDate() + 7); buckets.push({ label: `Tuần ${k + 1}`, s, e }); }
    } else {
      for (let k = 11; k >= 0; k--) { const s = new Date(anchor.getFullYear(), anchor.getMonth() - k, 1); const e = new Date(anchor.getFullYear(), anchor.getMonth() - k + 1, 1); buckets.push({ label: `T${s.getMonth() + 1}/${String(s.getFullYear()).slice(2)}`, s, e }); }
    }
    // Ngày cuối của bucket tuần/ngày phải gồm cả ngày anchor
    const last = buckets[buckets.length - 1]; if (period !== "12m") last.e = new Date(anchor.getTime() + 864e5);
    const revenue = buckets.map(b => sumTotal(orders.filter(o => { const t = orderDate(o); return t >= b.s && t < b.e; })) / 1e6);
    return { labels: buckets.map(b => b.label), revenue, profit: revenue.map(v => v * PROFIT_RATE) };
  }

  /* ---------- Badge sidebar & chuông ---------- */
  function updateBadges() {
    const orders = OrderAPI.getAll();
    const lowUnreplied = ReviewAPI.getUnrepliedLowRating().length;
    const unreadChats = ChatAPI.getConversations().filter(c => c.unread).length;
    $("nav-badge-orders").textContent = orders.filter(o => o.status === "PENDING").length;
    $("nav-badge-products").textContent = ProductAPI.getAll().length;
    $("nav-badge-reviews").textContent = lowUnreplied;
    $("nav-badge-chat").textContent = unreadChats;
    $("notif-dot").hidden = lowUnreplied === 0;
  }

  /* ---------- 1. TỔNG QUAN ---------- */
  function statCard({ icon, tone = "", cls = "", trend, trendCls = "up", value, label }) {
    return `<div class="stat-card ${cls}"><div class="stat-card-top"><span class="stat-icon-circle ${tone}">${icon}</span><span class="stat-trend ${trendCls}">${trend}</span></div><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;
  }
  const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${p}</svg>`;
  const ICON = {
    money: svg('<line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>'),
    trend: svg('<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline>'),
    phone: svg('<rect x="6.5" y="2" width="11" height="20" rx="2.5"></rect><path d="M10 5h4M11 19h2"></path>'),
    clock: svg('<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>'),
    x: svg('<circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line>'),
    star: svg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>'),
    warn: svg('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>')
  };

  function renderOverview() {
    const orders = OrderAPI.getAll(), products = ProductAPI.getAll(), reviews = ReviewAPI.getAll();
    const revenue = sumTotal(liveOrders());
    const unitsSold = products.reduce((s, p) => s + (Number(p.sold) || 0), 0);
    const top = ProductAPI.getBestSellers(1)[0];
    const pending = orders.filter(o => o.status === "PENDING").length;
    const cancelled = orders.filter(o => o.status === "CANCELLED").length;
    const cancelRate = orders.length ? (cancelled / orders.length * 100).toFixed(1) : "0.0";
    const activeProds = products.filter(p => p.status === "Đang bán").length;
    const lowStock = ProductAPI.getLowStock(5).length;
    const avg = reviews.length ? (reviews.reduce((s, r) => s + Number(r.rating), 0) / reviews.length).toFixed(1) : "—";

    $("overview-8-stats").innerHTML = [
      statCard({ icon: ICON.money, trend: `${liveOrders().length} đơn`, value: formatCurrencyVND(revenue), label: "Tổng doanh thu (trừ đơn huỷ)" }),
      statCard({ icon: ICON.trend, trend: "Biên ~22%", value: formatCurrencyVND(profitOf(revenue)), label: "Lợi nhuận ròng ước tính" }),
      statCard({ icon: ICON.phone, tone: "blue", trend: top ? `Top: ${esc(top.name.split("(")[0].trim())}` : "—", value: `${unitsSold.toLocaleString("vi-VN")} máy`, label: "Tổng số máy đã bán" }),
      statCard({ icon: ICON.phone, trend: "Đang bán", value: `${activeProds}/${products.length} mã`, label: "Sản phẩm đang bán" }),
      statCard({ icon: ICON.clock, tone: "amber", cls: "warn-border", trend: "Cần xử lý", trendCls: "down", value: `${pending} đơn`, label: "Đơn chờ duyệt" }),
      statCard({ icon: ICON.x, tone: "red", trend: `${cancelled}/${orders.length} đơn`, trendCls: "down", value: `${cancelRate}%`, label: "Tỷ lệ huỷ đơn" }),
      statCard({ icon: ICON.star, tone: "amber", trend: `${reviews.length} đánh giá`, value: `${avg} ★`, label: "Đánh giá trung bình" }),
      statCard({ icon: ICON.warn, tone: "red", cls: "danger-border", trend: "Cảnh báo kho", trendCls: "down", value: lowStock, label: "Tồn kho thấp (≤ 5 máy)" })
    ].join("");

    const best = ProductAPI.getBestSellers(5);
    $("bestsellers-mini-tbody").innerHTML = best.map((p, i) => {
      const rev = (p.sold || 0) * (p.price || 0);
      return `<tr><td><strong>#${i + 1} ${esc(p.name)}</strong></td><td><strong>${p.sold || 0}</strong> máy</td><td class="order-total-cell">${formatCurrencyVND(rev)}</td><td class="profit-plus">+${formatCurrencyVND(profitOf(rev))}</td><td>${Number(p.stock) <= 5 ? `<span class="low-stock-alert">⚠ ${p.stock}</span>` : p.stock}</td></tr>`;
    }).join("");

    $("overview-recent-orders").innerHTML = orders.slice(0, 5).map(o =>
      `<tr><td><strong class="order-id-cell">#${esc(o.id)}</strong></td><td>${esc(o.shipping.customer)}</td><td class="order-total-cell">${formatCurrencyVND(o.summary.total)}</td><td>${renderOrderStatusBadge(o.status)}</td></tr>`).join("");

    const low = reviews.filter(r => r.rating <= 2);
    $("overview-low-reviews").innerHTML = low.length ? low.map(r => `
      <div class="review-item-card low-rating compact">
        <div class="review-card-top"><strong>${esc(r.customer)} · <span class="muted small">${esc(r.productName || "Sản phẩm")}</span></strong><span class="review-stars low">${stars(r.rating)}</span></div>
        <p class="review-content-text">${esc(r.content)}</p>
        <div class="row-between"><span class="muted small">${esc(r.date)}</span>
          ${r.reply ? '<span class="status-badge status-delivered">Đã phản hồi</span>' : '<button type="button" class="table-action-link" data-goto-view="reviews">Phản hồi →</button>'}</div>
      </div>`).join("") : '<div class="empty-state">Không có đánh giá thấp nào. Tốt lắm!</div>';

    renderOverviewCharts();
  }

  function renderOverviewCharts() {
    const s = buildSeries(state.period);
    const fill = grad("chart-overview-revenue", 270, "rgba(40,95,69,.28)", "rgba(231,239,228,.02)");
    drawChart("rev", "chart-overview-revenue", {
      type: "line",
      data: { labels: s.labels, datasets: [
        { label: "Doanh thu", data: s.revenue, borderColor: "#1C3A2E", backgroundColor: fill, borderWidth: 3, fill: true, tension: .35, pointRadius: 4, pointHoverRadius: 7 },
        { label: "Lợi nhuận ước tính", data: s.profit, borderColor: "#52946B", borderDash: [6, 4], borderWidth: 2.5, tension: .35, pointRadius: 3, pointHoverRadius: 6 }
      ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        plugins: { tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${triệu(c.parsed.y)} triệu VNĐ` } } },
        scales: { y: { beginAtZero: true, grid: { color: "#EBF0E9" } }, x: { grid: { display: false } } } }
    });

    const o = OrderAPI.getAll();
    const counts = [o.filter(x => x.status === "PENDING").length, o.filter(x => x.status === "APPROVED").length, o.filter(x => x.status === "SHIPPING").length, o.filter(x => x.status === "DELIVERED").length, o.filter(x => x.status === "CANCELLED").length];
    drawChart("status", "chart-overview-status", {
      type: "doughnut",
      data: { labels: ["Chờ duyệt", "Đã duyệt", "Đang giao", "Đã giao", "Đã huỷ"], datasets: [{ data: counts, backgroundColor: ["#F3C969", "#9DB8F0", "#5295F7", "#285F45", "#E57373"], hoverOffset: 10, borderWidth: 2.5, borderColor: "#fff" }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: "64%", plugins: { legend: { position: "bottom", labels: { boxWidth: 13, padding: 12 } },
        tooltip: { callbacks: { label: c => { const t = c.dataset.data.reduce((a, b) => a + b, 0) || 1; return ` ${c.label}: ${c.parsed} đơn (${(c.parsed / t * 100).toFixed(1)}%)`; } } } } }
    });

    const top5 = ProductAPI.getBestSellers(5);
    drawChart("best", "chart-bestsellers-bar", {
      type: "bar",
      data: { labels: top5.map(p => p.name), datasets: [{ label: "Đã bán", data: top5.map(p => p.sold || 0), backgroundColor: ["#1C3A2E", "#285F45", "#3E7B5B", "#629677", "#8AB399"], borderRadius: 9 }] },
      options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false },
        tooltip: { callbacks: { label: c => { const p = top5[c.dataIndex]; return ` ${c.parsed.x} máy · ${formatCurrencyVND((p.sold || 0) * (p.price || 0))}`; } } } },
        scales: { x: { beginAtZero: true, grid: { color: "#EBF0E9" } }, y: { grid: { display: false } } } }
    });
  }

  /* ---------- 2. ĐƠN HÀNG ---------- */
  function renderSellerOrders() {
    const q = $("seller-order-search").value.trim().toLowerCase();
    const list = OrderAPI.getAll().filter(o =>
      (state.orderFilter === "all" || o.status === state.orderFilter) &&
      (!q || `${o.id} ${o.shipping.customer} ${o.shipping.phone}`.toLowerCase().includes(q)));
    $("seller-orders-tbody").innerHTML = list.length ? list.map(o => {
      const first = o.items[0]?.name || "Điện thoại mobi.";
      const extra = o.items.length > 1 ? ` (+${o.items.length - 1} SP)` : "";
      const opts = Object.values(ORDER_STATUS).map(s => `<option value="${s.code}" ${o.status === s.code ? "selected" : ""}>${esc(s.label)}</option>`).join("");
      return `<tr><td><strong class="order-id-cell">#${esc(o.id)}</strong></td>
        <td><strong>${esc(o.shipping.customer)}</strong><span class="order-items-preview">${esc(o.shipping.phone)}</span></td>
        <td><strong>${esc(first)}</strong>${extra}</td><td class="order-total-cell">${formatCurrencyVND(o.summary.total)}</td>
        <td>${esc(o.payment.method)}</td><td>${renderOrderStatusBadge(o.status)}</td><td>${esc(o.date)}</td>
        <td><select class="status-select-inline" data-id="${esc(o.id)}" aria-label="Đổi trạng thái đơn ${esc(o.id)}">${opts}</select></td></tr>`;
    }).join("") : '<tr><td colspan="8" class="empty-row">Không có đơn hàng phù hợp.</td></tr>';
  }

  function onOrderStatusChange(sel) {
    const id = sel.dataset.id, next = sel.value, cur = OrderAPI.getById(id);
    if (!cur || cur.status === next) return;
    let warn = "";
    if (next === "CANCELLED") warn = `Huỷ đơn #${id}? Thanh toán sẽ được đánh dấu hoàn tiền.`;
    else if (cur.status === "DELIVERED" || cur.status === "CANCELLED") warn = `Đơn #${id} đang "${cur.statusLabel}". Vẫn chuyển sang "${ORDER_STATUS[next].label}"?`;
    if (warn && !confirm(warn)) { sel.value = cur.status; return; }
    OrderAPI.updateStatus(id, next);
    renderAll();
    toast(`Đơn #${id} → ${ORDER_STATUS[next].label}`);
  }

  /* ---------- 3. SẢN PHẨM ---------- */
  function renderProducts() {
    const q = $("prod-search-input").value.trim().toLowerCase(), cat = $("prod-cat-filter").value, st = $("prod-status-filter").value;
    const list = ProductAPI.getAll().filter(p => (cat === "all" || p.category === cat) && (st === "all" || p.status === st) && (!q || `${p.name} ${p.brand || ""}`.toLowerCase().includes(q)));
    const badge = s => s === "Đang bán" ? '<span class="status-badge status-delivered">Đang bán</span>' : s === "Hết hàng" ? '<span class="status-badge status-cancelled">Hết hàng</span>' : '<span class="status-badge status-unknown">Đang ẩn</span>';
    $("seller-products-tbody").innerHTML = list.length ? list.map(p => `
      <tr><td><div class="item-thumb ${esc(p.imgBgColor || "theme-sage")}">${svg('<rect x="7" y="2" width="10" height="20" rx="2.5"></rect><line x1="10.5" y1="19" x2="13.5" y2="19"></line>')}</div></td>
        <td><strong>${esc(p.name)}</strong><span class="order-items-preview">${esc(p.storage || "")} · Mã: ${esc(p.id)}</span></td>
        <td>${esc(p.category || "Điện thoại")}</td><td class="order-total-cell">${formatCurrencyVND(p.price)}</td>
        <td>${Number(p.stock) <= 5 ? `<span class="low-stock-alert">⚠ ${p.stock} máy</span>` : `<strong>${p.stock}</strong> máy`}</td>
        <td><strong>${p.sold || 0}</strong> máy</td><td class="order-total-cell">${formatCurrencyVND((p.sold || 0) * (p.price || 0))}</td><td>${badge(p.status)}</td>
        <td><div class="action-group">
          <button type="button" class="icon-action-btn" data-act="edit" data-id="${esc(p.id)}" title="Sửa" aria-label="Sửa ${esc(p.name)}">✎</button>
          <button type="button" class="icon-action-btn" data-act="toggle" data-id="${esc(p.id)}" title="Ẩn / hiện" aria-label="Ẩn hoặc hiện ${esc(p.name)}">◐</button>
          <button type="button" class="icon-action-btn danger" data-act="del" data-id="${esc(p.id)}" title="Xoá" aria-label="Xoá ${esc(p.name)}">✕</button></div></td></tr>`).join("")
      : '<tr><td colspan="9" class="empty-row">Không có sản phẩm phù hợp.</td></tr>';
  }

  function onProductAction(btn) {
    const p = ProductAPI.getById(btn.dataset.id);
    if (!p) return;
    if (btn.dataset.act === "edit") return openProductModal(p, btn);
    if (btn.dataset.act === "toggle") {
      const next = p.status === "Ẩn" ? (Number(p.stock) > 0 ? "Đang bán" : "Hết hàng") : "Ẩn";
      ProductAPI.update(p.id, { status: next }); renderAll(); return toast(`"${p.name}" → ${next}`);
    }
    if (confirm(`Xoá "${p.name}" khỏi danh mục? Thao tác này không hoàn tác được.`)) { ProductAPI.remove(p.id); renderAll(); toast("Đã xoá sản phẩm."); }
  }

  function openProductModal(p = null, opener = null) {
    lastFocus = opener || document.activeElement;
    $("product-modal-title").textContent = p ? `Chỉnh sửa: ${p.name}` : "Thêm sản phẩm mới";
    $("modal-prod-id").value = p ? p.id : "";
    $("modal-prod-name").value = p ? p.name : "";
    $("modal-prod-category").value = p?.category || "Điện thoại";
    $("modal-prod-storage").value = p?.storage || "256GB";
    $("modal-prod-price").value = p ? p.price : "";
    $("modal-prod-oldprice").value = p?.oldPrice || "";
    $("modal-prod-stock").value = p ? p.stock : 10;
    $("modal-prod-status").value = p?.status || "Đang bán";
    $("modal-prod-theme").value = p?.imgBgColor || "theme-sage";
    $("modal-prod-desc").value = p?.description || "";
    $("modal-preview-art").className = `phone-art model-preview ${$("modal-prod-theme").value}`;
    $("product-modal").classList.add("open");
    $("modal-prod-name").focus();
  }
  function closeProductModal() { $("product-modal").classList.remove("open"); lastFocus?.focus?.(); }

  function saveProduct(e) {
    e.preventDefault();
    const id = $("modal-prod-id").value;
    const name = $("modal-prod-name").value.trim();
    const price = Number($("modal-prod-price").value), stock = Math.max(0, Math.floor(Number($("modal-prod-stock").value)));
    if (!name || !(price > 0)) return toast("Vui lòng nhập tên và giá bán hợp lệ.", "error");
    let status = $("modal-prod-status").value;
    if (stock === 0 && status === "Đang bán") status = "Hết hàng";
    const payload = { name, brand: name.split(" ")[0], category: $("modal-prod-category").value, storage: $("modal-prod-storage").value.trim(), price,
      oldPrice: Number($("modal-prod-oldprice").value) || null, stock, status, imgBgColor: $("modal-prod-theme").value, description: $("modal-prod-desc").value.trim() };
    if (id) ProductAPI.update(id, payload);
    else {
      // Tự tạo mã mới không trùng (ProductAPI.add dựa vào độ dài mảng nên dễ trùng sau khi xoá)
      const max = ProductAPI.getAll().reduce((m, p) => Math.max(m, Number(String(p.id).replace(/\D/g, "")) || 0), 0);
      ProductAPI.add(Object.assign({ id: "SP-" + String(max + 1).padStart(3, "0") }, payload));
    }
    closeProductModal(); renderAll(); toast(id ? "Đã cập nhật sản phẩm." : "Đã thêm sản phẩm mới.");
  }

  /* ---------- 4. DOANH THU ---------- */
  function revenueRange() {
    const from = $("rev-date-from").value ? new Date($("rev-date-from").value + "T00:00:00") : new Date(0);
    const to = $("rev-date-to").value ? new Date($("rev-date-to").value + "T23:59:59") : new Date(8.64e15);
    return liveOrders().filter(o => { const t = orderDate(o); return t >= from && t <= to; });
  }

  function renderRevenue() {
    const orders = revenueRange(), total = sumTotal(orders), products = ProductAPI.getAll();
    const catOf = id => products.find(p => p.id === id)?.category || "Điện thoại";
    const catSum = {}; let used = 0;
    orders.forEach(o => o.items.forEach(i => { const c = catOf(i.id), v = i.price * i.quantity; catSum[c] = (catSum[c] || 0) + v; if (c === "Máy đã qua sử dụng") used += v; }));
    const methodSum = {}; orders.forEach(o => { methodSum[o.payment.method] = (methodSum[o.payment.method] || 0) + o.summary.total; });
    const aov = orders.length ? Math.round(total / orders.length) : 0;

    $("revenue-stat-cards").innerHTML = [
      ["Tổng doanh thu trong kỳ", formatCurrencyVND(total), `${orders.length} đơn`],
      ["Lợi nhuận ròng ước tính (~22%)", formatCurrencyVND(profitOf(total)), "Ước tính, chưa có giá vốn thật"],
      ["Giá trị đơn trung bình", formatCurrencyVND(aov), "Doanh thu / số đơn"],
      ["Doanh thu máy đã qua sử dụng", formatCurrencyVND(used), total ? `${(used / total * 100).toFixed(0)}% tổng doanh thu` : "—"]
    ].map(([l, v, t]) => `<div class="stat-card"><div class="stat-label">${l}</div><div class="stat-value">${v}</div><span class="stat-trend up self-start">${t}</span></div>`).join("");

    $("revenue-tx-tbody").innerHTML = orders.length ? orders.map(o =>
      `<tr><td><strong class="order-id-cell">#${esc(o.id)}</strong></td><td>${esc(o.date)}</td><td><strong>${esc(o.shipping.customer)}</strong></td><td>${esc(o.items.map(i => i.name).join(", "))}</td><td class="order-total-cell">${formatCurrencyVND(o.summary.total)}</td><td class="profit-plus">+${formatCurrencyVND(profitOf(o.summary.total))}</td><td>${esc(o.payment.method)}</td></tr>`).join("")
      : '<tr><td colspan="7" class="empty-row">Không có giao dịch trong khoảng thời gian này.</td></tr>';

    const byDay = new Map();
    orders.slice().sort((a, b) => orderDate(a) - orderDate(b)).forEach(o => { const d = startOfDay(orderDate(o)); byDay.set(d.getTime(), (byDay.get(d.getTime()) || 0) + o.summary.total); });
    const days = [...byDay.entries()];
    const g = grad("chart-revenue-detail", 260, "rgba(28,58,46,.28)", "rgba(231,239,228,0)");
    drawChart("detail", "chart-revenue-detail", { type: "line",
      data: { labels: days.map(([t]) => ddmm(new Date(t))), datasets: [{ label: "Doanh thu", data: days.map(([, v]) => v), borderColor: "#1C3A2E", backgroundColor: g, borderWidth: 3, pointRadius: 5, pointHoverRadius: 8, fill: true, tension: .35 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${formatCurrencyVND(c.parsed.y)}` } } }, scales: { y: { beginAtZero: true, grid: { color: "#EBF0E9" } }, x: { grid: { display: false } } } } });
    drawChart("cat", "chart-revenue-category", { type: "bar",
      data: { labels: Object.keys(catSum), datasets: [{ data: Object.values(catSum), backgroundColor: ["#1C3A2E", "#3E7B5B", "#8AB399"], borderRadius: 9 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${formatCurrencyVND(c.parsed.y)}` } } } } });
    drawChart("method", "chart-revenue-method", { type: "doughnut",
      data: { labels: Object.keys(methodSum), datasets: [{ data: Object.values(methodSum), backgroundColor: ["#1C3A2E", "#2B6CB0", "#A50064", "#C0683F"], hoverOffset: 8 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { tooltip: { callbacks: { label: c => ` ${c.label}: ${formatCurrencyVND(c.parsed)}` } } } } });
  }

  function exportCSV() {
    const orders = revenueRange();
    if (!orders.length) return toast("Không có dữ liệu để xuất.", "error");
    const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Mã đơn", "Ngày", "Khách hàng", "SĐT", "Doanh thu", "Lợi nhuận ước tính (22%)", "Phương thức", "Trạng thái"],
      ...orders.map(o => [o.id, o.date, o.shipping.customer, o.shipping.phone, o.summary.total, profitOf(o.summary.total), o.payment.method, o.statusLabel])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `mobi-doanh-thu-${$("rev-date-from").value}_${$("rev-date-to").value}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`Đã xuất ${orders.length} giao dịch.`);
  }

  /* ---------- 5. KHÁCH HÀNG ---------- */
  function renderCustomers() {
    $("seller-customers-tbody").innerHTML = CustomerAPI.getAll().map(c =>
      `<tr><td><div class="cell-user"><div class="admin-mini-avatar sm">${esc(initials(c.name))}</div><strong>${esc(c.name)}</strong></div></td>
        <td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td><strong>${c.totalOrders}</strong> đơn</td><td class="order-total-cell">${formatCurrencyVND(c.totalSpent)}</td>
        <td>${esc(c.lastOrderDate)}</td><td><span class="tier-badge tier-${c.tier.toLowerCase()}">${esc(c.tierLabel)}</span></td>
        <td><button type="button" class="table-action-link" data-phone="${esc(c.phone)}">Xem chi tiết →</button></td></tr>`).join("");
  }
  function openCustomerDrawer(phone, opener) {
    const c = CustomerAPI.getAll().find(x => x.phone === phone);
    if (!c) return;
    lastFocus = opener;
    const orders = OrderAPI.getAll().filter(o => o.shipping.phone === phone);
    $("customer-drawer-body").innerHTML = `
      <div class="drawer-hero"><strong>${esc(c.name)}</strong><span class="muted small">${esc(c.email)} · ${esc(c.phone)}</span>
        <div><span class="tier-badge tier-${c.tier.toLowerCase()}">${esc(c.tierLabel)}</span></div>
        <p class="small muted">Địa chỉ: ${esc(c.address)}</p></div>
      <h4 class="modal-section-title spaced">Lịch sử đơn hàng (${orders.length})</h4>
      <div class="stack-col">${orders.map(o => `<div class="drawer-order"><div class="row-between"><strong class="order-id-cell">#${esc(o.id)}</strong>${renderOrderStatusBadge(o.status)}</div>
        <div class="small muted">${esc(o.date)} · ${esc(o.payment.method)}</div>
        <div class="row-between"><span>${o.itemCount} sản phẩm</span><strong class="order-total-cell">${formatCurrencyVND(o.summary.total)}</strong></div></div>`).join("")}</div>`;
    $("customer-drawer").classList.add("open");
    $("close-customer-drawer").focus();
  }
  function closeDrawer() { $("customer-drawer").classList.remove("open"); lastFocus?.focus?.(); }

  /* ---------- 6. ĐÁNH GIÁ ---------- */
  function renderReviews() {
    const all = ReviewAPI.getAll();
    const n1 = all.filter(r => r.rating === 1 && !r.reply).length, n2 = all.filter(r => r.rating === 2 && !r.reply).length;
    $("star1-dot").textContent = n1 ? `(${n1})` : ""; $("star2-dot").textContent = n2 ? `(${n2})` : "";
    const list = state.star === "all" ? all : all.filter(r => String(r.rating) === state.star);
    $("seller-reviews-list").innerHTML = list.length ? list.map(r => {
      const low = r.rating <= 2;
      return `<div class="review-item-card ${low ? "low-rating" : ""}">
        <div class="review-card-top"><div class="review-author"><div class="admin-mini-avatar sm">${esc(initials(r.customer))}</div>
          <div><strong>${esc(r.customer)}</strong><span class="muted small" style="display:block">${esc(r.productName || r.productId)} · ${esc(r.date)}</span></div></div>
          <div class="cell-user">${low && !r.reply ? '<span class="status-badge status-cancelled">Cần phản hồi</span>' : ""}<span class="review-stars ${low ? "low" : ""}" aria-label="${r.rating} trên 5 sao">${stars(r.rating)}</span></div></div>
        <p class="review-content-text">${esc(r.content)}</p>
        ${r.reply ? `<div class="review-reply-box"><strong>Phản hồi từ cửa hàng</strong><span>${esc(r.reply)}</span></div>`
          : `<form class="review-reply-form" data-review-id="${esc(r.id)}"><textarea placeholder="Nhập phản hồi lịch sự, rõ ràng cho khách..." required aria-label="Nội dung phản hồi"></textarea><button type="submit" class="button primary auto-width">Gửi phản hồi</button></form>`}</div>`;
    }).join("") : `<div class="empty-state">Chưa có đánh giá nào ở mức này.</div>`;
  }

  /* ---------- 7. CHAT (Đồng bộ 2 chiều Buyer <-> Seller + AI Vector RAG Gợi ý) ---------- */
  function markRead(cid) {
    const list = ChatAPI.getConversations().map(c => c.customerId === cid ? Object.assign({}, c, { unread: false }) : c);
    localStorage.setItem("chats", JSON.stringify(list));
  }
  async function syncRemoteChatsToLocal() {
    if (window.MobiAPI && window.MobiAPI.chat && window.MobiAPI.chat.getConversations) {
      try {
        const remoteConvs = await window.MobiAPI.chat.getConversations();
        if (Array.isArray(remoteConvs) && remoteConvs.length) {
          const localConvs = ChatAPI.getConversations();
          const map = new Map();
          localConvs.forEach(c => map.set(c.customerId, c));
          remoteConvs.forEach(rc => {
            const existing = map.get(rc.customerId);
            if (!existing || (rc.messages && rc.messages.length >= (existing.messages?.length || 0))) {
              // Giữ trạng thái "đã đọc" ở máy Seller nếu không có tin nhắn mới
              const sameCount = existing && (existing.messages?.length || 0) === (rc.messages?.length || 0);
              map.set(rc.customerId, sameCount && existing.unread === false ? Object.assign({}, rc, { unread: false }) : rc);
            }
          });
          localStorage.setItem("chats", JSON.stringify(Array.from(map.values())));
        }
      } catch (e) {}
    }
  }
  function renderChat() {
    let convs = ChatAPI.getConversations();
    if (!state.chatId && convs[0]) state.chatId = convs[0].customerId;
    markRead(state.chatId);
    convs = ChatAPI.getConversations();
    $("chat-conv-list").innerHTML = convs.map(c => `
      <div class="chat-conv-item ${c.customerId === state.chatId ? "active" : ""}" data-cid="${esc(c.customerId)}" role="button" tabindex="0">
        <div class="admin-mini-avatar">${esc(initials(c.customerName))}</div>
        <div class="chat-conv-info"><strong><span>${esc(c.customerName)}</span><small>${esc(c.updatedAt)}</small></strong><p>${esc(c.messages.at(-1)?.text || "")}</p></div>
        ${c.unread ? '<span class="unread-dot"></span>' : ""}</div>`).join("");
        const cur = convs.find(c => c.customerId === state.chatId);
    if (!cur) {
      $("chat-active-name").textContent = "Chưa có hội thoại nào";
      $("chat-active-order").textContent = "Danh sách tin nhắn sẽ hiển thị khi khách hàng gửi câu hỏi.";
      $("chat-order-link").style.display = "none";
      $("chat-messages-box").innerHTML = `
        <div style="padding:48px 16px;text-align:center;color:var(--muted);font-size:13px;margin:auto">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="margin:0 auto 10px;display:block;opacity:0.4">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
          <p style="margin:0 0 4px;font-weight:700;color:var(--text);font-size:14px">Hộp thư hỗ trợ đang trống</p>
          <span>Khi khách hàng chat từ trang sản phẩm hoặc trang cá nhân, tin nhắn sẽ hiển thị tại đây theo thời gian thực.</span>
        </div>`;
      return;
    }
    $("chat-active-name").textContent = cur.customerName || "Khách hàng";
    if (cur.orderId && cur.orderId !== "null" && !cur.orderId.startsWith("SHOP-")) {
      $("chat-active-order").textContent = `Đơn liên quan: #${cur.orderId}`;
      $("chat-order-link").href = `../track-orders.html?id=${encodeURIComponent(cur.orderId)}`;
      $("chat-order-link").style.display = "inline-flex";
    } else {
      $("chat-active-order").textContent = "Khách hàng tư vấn trực tiếp";
      $("chat-order-link").style.display = "none";
    }
    const box = $("chat-messages-box");
    box.innerHTML = cur.messages.map(m => `<div class="chat-bubble ${m.sender === "seller" ? "seller" : "customer"}"><div>${esc(m.text)}</div><small>${esc(m.time)}</small></div>`).join("");
    box.scrollTop = box.scrollHeight;
    updateBadges();

    // Thêm nút AI Soạn Trả Lời (Vector RAG) vào form chat của Seller nếu chưa có
    const chatForm = $("chat-send-form");
    if (chatForm && !$("seller-ai-suggest-btn")) {
      const aiBtn = document.createElement("button");
      aiBtn.type = "button";
      aiBtn.id = "seller-ai-suggest-btn";
      aiBtn.className = "button secondary auto-width";
      aiBtn.style.cssText = "padding:0 12px;font-size:12px;white-space:nowrap";
      aiBtn.textContent = "AI Gợi ý (RAG)";
      aiBtn.addEventListener("click", async () => {
        if (!state.chatId) return;
        aiBtn.disabled = true;
        aiBtn.textContent = "Đang soạn...";
        try {
          const activeConv = ChatAPI.getConversations().find(c => c.customerId === state.chatId);
          const custMsgs = (activeConv?.messages || []).filter(m => m.sender === "customer");
          const lastQ = custMsgs.length ? custMsgs[custMsgs.length - 1].text : "Tư vấn sản phẩm và bảo hành";
          const res = await window.MobiAPI.ai.askAdvisor({ query: lastQ, chatHistory: activeConv?.messages || [] });
          if (res && res.answer) {
            $("chat-input-text").value = res.answer.replace(/\*\*/g, "");
            $("chat-input-text").focus();
            toast("AI RAG đã soạn sẵn câu trả lời theo tồn kho thực tế.");
          }
        } catch (err) {
          toast("Không thể lấy gợi ý AI lúc này.", "error");
        } finally {
          aiBtn.disabled = false;
          aiBtn.textContent = "AI Gợi ý (RAG)";
        }
      });
      chatForm.insertBefore(aiBtn, chatForm.querySelector('button[type="submit"]'));
    }
  }

  /* ---------- 8. CÀI ĐẶT (lưu localStorage) ---------- */
  const SETTING_IDS = ["set-name", "set-hotline", "set-bank", "set-momo"];
  function loadSettings() {
    try { const s = JSON.parse(localStorage.getItem("mobi_store_settings")) || {}; SETTING_IDS.forEach(id => { if (s[id]) $(id).value = s[id]; }); } catch { /* bỏ qua dữ liệu hỏng */ }
  }

  /* ---------- Điều hướng & render ---------- */
  const RENDER = { overview: renderOverview, orders: renderSellerOrders, products: renderProducts, revenue: renderRevenue, customers: renderCustomers, reviews: renderReviews, chat: renderChat, settings: () => {} };
  function renderAll() { updateBadges(); RENDER[state.view](); }
  function switchView(view) {
    if (!RENDER[view]) view = "overview";
    state.view = view;
    document.querySelectorAll("[data-view]").forEach(b => { const on = b.dataset.view === view; b.classList.toggle("active", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
    document.querySelectorAll(".admin-view-section").forEach(s => s.classList.toggle("active", s.id === "view-" + view));
    history.replaceState(null, "", view === "overview" ? location.pathname : "#" + view);
    renderAll();
    toggleSidebar(false);
  }
  function toggleSidebar(open) {
    $("seller-sidebar").classList.toggle("mobile-open", open);
    $("sidebar-backdrop").classList.toggle("show", open);
    $("seller-mobile-btn").setAttribute("aria-expanded", String(open));
  }

  function init() {
    setupChartDefaults();
    $("sidebar-avatar").textContent = $("topbar-avatar").textContent = initials(me.name);
    $("sidebar-name").textContent = $("topbar-name").textContent = me.name;
    $("sidebar-role").textContent = me.roleLabel;
    if (me.role === "admin") { $("link-admin").hidden = false; $("quick-admin").hidden = false; }
    loadSettings();

    const anchor = anchorDate();
    $("rev-date-from").value = toInput(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    $("rev-date-to").value = toInput(anchor);

    const hash = location.hash.slice(1);
    switchView(RENDER[hash] ? hash : "overview");

    // Điều hướng
    document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => switchView(b.dataset.view)));
    document.addEventListener("click", e => { const g = e.target.closest("[data-goto-view]"); if (g) switchView(g.dataset.gotoView); });
    $("seller-mobile-btn").addEventListener("click", () => toggleSidebar(!$("seller-sidebar").classList.contains("mobile-open")));
    $("sidebar-backdrop").addEventListener("click", () => toggleSidebar(false));
    $("btn-logout").addEventListener("click", () => AuthAPI.logout());
    $("notif-bell-btn").addEventListener("click", () => { state.star = "all"; document.querySelectorAll("#review-star-tabs button").forEach(b => b.classList.toggle("active", b.dataset.star === "all")); switchView("reviews"); });

    // Tổng quan
    document.querySelectorAll("#rev-period-toggle button").forEach(b => b.addEventListener("click", () => {
      document.querySelectorAll("#rev-period-toggle button").forEach(x => x.classList.toggle("active", x === b));
      state.period = b.dataset.period; renderOverviewCharts();
    }));
    $("overview-add-product-btn").addEventListener("click", () => { switchView("products"); openProductModal(null, $("overview-add-product-btn")); });

    // Đơn hàng
    document.querySelectorAll("#seller-order-pills button").forEach(b => b.addEventListener("click", () => {
      document.querySelectorAll("#seller-order-pills button").forEach(x => x.classList.toggle("active", x === b));
      state.orderFilter = b.dataset.status; renderSellerOrders();
    }));
    $("seller-order-search").addEventListener("input", renderSellerOrders);
    $("seller-orders-tbody").addEventListener("change", e => { if (e.target.matches(".status-select-inline")) onOrderStatusChange(e.target); });

    // Sản phẩm
    ["prod-search-input", "prod-cat-filter", "prod-status-filter"].forEach(id => $(id).addEventListener(id === "prod-search-input" ? "input" : "change", renderProducts));
    $("btn-open-product-modal").addEventListener("click", e => openProductModal(null, e.currentTarget));
    $("seller-products-tbody").addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b) onProductAction(b); });
    $("close-product-modal").addEventListener("click", closeProductModal);
    $("cancel-product-modal").addEventListener("click", closeProductModal);
    $("product-modal").addEventListener("click", e => { if (e.target === $("product-modal")) closeProductModal(); });
    $("modal-prod-theme").addEventListener("change", e => { $("modal-preview-art").className = `phone-art model-preview ${e.target.value}`; });
    $("product-modal-form").addEventListener("submit", saveProduct);

    // Doanh thu
    $("rev-date-from").addEventListener("change", renderRevenue);
    $("rev-date-to").addEventListener("change", renderRevenue);
    $("btn-export-csv").addEventListener("click", exportCSV);

    // Khách hàng
    $("seller-customers-tbody").addEventListener("click", e => { const b = e.target.closest("[data-phone]"); if (b) openCustomerDrawer(b.dataset.phone, b); });
    $("close-customer-drawer").addEventListener("click", closeDrawer);
    $("customer-drawer").addEventListener("click", e => { if (e.target === $("customer-drawer")) closeDrawer(); });

    // Đánh giá
    document.querySelectorAll("#review-star-tabs button").forEach(b => b.addEventListener("click", () => {
      document.querySelectorAll("#review-star-tabs button").forEach(x => x.classList.toggle("active", x === b));
      state.star = b.dataset.star; renderReviews();
    }));
    $("seller-reviews-list").addEventListener("submit", e => {
      const f = e.target.closest(".review-reply-form"); if (!f) return;
      e.preventDefault();
      const text = f.querySelector("textarea").value.trim(); if (!text) return;
      ReviewAPI.reply(f.dataset.reviewId, text); renderAll(); toast("Đã gửi phản hồi.");
    });

    // Chat (mỗi sự kiện chỉ gắn 1 lần)
    const pickChat = async el => { 
      const it = el.closest(".chat-conv-item"); 
      if (it) { 
        state.chatId = it.dataset.cid; 
        
        // 1. Xoá ngay chấm đỏ đã đọc trên giao diện tức thì
        const redDot = it.querySelector(".unread-dot");
        if (redDot) redDot.remove();

        // 2. Cập nhật state đã đọc trong storage và badge
        markRead(state.chatId);
        updateBadges();

        // 3. Đồng bộ trạng thái đã đọc lên Backend Database
        if (window.MobiAPI && window.MobiAPI.chat && window.MobiAPI.chat.markRead) {
          const shopId = state.chatId.includes("__") ? state.chatId.split("__")[1] : "SHOP-Q5";
          const baseId = state.chatId.includes("__") ? state.chatId.split("__")[0] : state.chatId;
          window.MobiAPI.chat.markRead(baseId, shopId).catch(() => {});
        }

        renderChat();

        // 4. Nạp tin nhắn mới nhất từ backend nếu có
        if (window.MobiAPI && window.MobiAPI.chat && window.MobiAPI.chat.getMessages) {
          try {
            const shopId = state.chatId.includes("__") ? state.chatId.split("__")[1] : "SHOP-Q5";
            const baseId = state.chatId.includes("__") ? state.chatId.split("__")[0] : state.chatId;
            const remoteMsgs = await window.MobiAPI.chat.getMessages(baseId, shopId);
            if (Array.isArray(remoteMsgs) && remoteMsgs.length) {
              ChatAPI.setMessages(state.chatId, shopId, remoteMsgs);
              renderChat();
            }
          } catch(e) {}
        }
      } 
    };
    $("chat-conv-list").addEventListener("click", e => pickChat(e.target));
    $("chat-conv-list").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickChat(e.target); } });
    $("chat-send-form").addEventListener("submit", async e => {
      e.preventDefault();
      const text = $("chat-input-text").value.trim(); if (!text || !state.chatId) return;
      const curConv = ChatAPI.getConversations().find(c => c.customerId === state.chatId);
      
      // 1. Lưu ngay vào local state để UI phản hồi tức thì
      ChatAPI.sendMessage(state.chatId, text, "seller", curConv?.customerName, curConv?.orderId);
      $("chat-input-text").value = ""; 
      renderChat();

      // 2. Đồng bộ 2 chiều lên PostgreSQL Backend và phát Realtime SSE cho Buyer
      if (window.MobiAPI && window.MobiAPI.chat && window.MobiAPI.chat.sendMessage) {
        try {
          const shopId = state.chatId.includes("__") ? state.chatId.split("__")[1] : (curConv?.shopId || "SHOP-Q5");
          const baseCustomerId = state.chatId.includes("__") ? state.chatId.split("__")[0] : state.chatId;
          const res = await window.MobiAPI.chat.sendMessage(baseCustomerId, {
            text,
            sender: "seller",
            customerName: curConv?.customerName || "Khách hàng",
            orderId: curConv?.orderId || null,
            shopId: shopId,
            autoReply: false
          });
          if (res && res.messages) {
            await syncRemoteChatsToLocal();
            renderChat();
          }
        } catch (err) {
          console.warn("Seller push chat warning:", err);
        }
      }
    });
    syncRemoteChatsToLocal().then(() => { if (state.view === "chat") renderChat(); updateBadges(); });

    // Đăng ký nhận tin nhắn Realtime SSE từ Server
    (function subscribeSellerLiveStream() {
      if (typeof EventSource === "undefined") return;
      try {
        const apiBase = window.MOBI_API_BASE_URL || (window.location.port === "5000" ? `${window.location.origin}/api/v1` : "http://localhost:5000/api/v1");
        const es = new EventSource(`${apiBase}/chats/stream/staff`);
        es.onmessage = async (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === "incoming_chat") {
              // 1. Cập nhật dữ liệu hội thoại từ remote
              await syncRemoteChatsToLocal();

              // 2. Nếu Seller đang mở đúng cuộc trò chuyện này, append bubble real-time không cần reload!
              if (state.view === "chat" && state.chatId === data.chatKey) {
                const box = $("chat-messages-box");
                if (box && data.messages && data.messages.length) {
                  const lastMsg = data.messages[data.messages.length - 1];
                  const lastBubble = box.lastElementChild;
                  if (!lastBubble || !lastBubble.textContent.includes(lastMsg.text)) {
                    const bubble = document.createElement("div");
                    bubble.className = `chat-bubble ${lastMsg.sender === "seller" ? "seller" : "customer"}`;
                    bubble.innerHTML = `<div>${esc(lastMsg.text)}</div><small>${esc(lastMsg.time || '')}</small>`;
                    box.appendChild(bubble);
                    box.scrollTop = box.scrollHeight;
                  }
                }
              }

              // 3. Render lại danh sách convs bên trái để cập nhật preview tin nhắn và chấm đỏ
              renderChat();
              updateBadges();
            }
          } catch(e) {}
        };
      } catch(e) {}
    })();
    setInterval(async () => {
      if (!document.hidden) {
        await syncRemoteChatsToLocal();
        updateBadges();
        if (state.view === "chat") renderChat();
      }
    }, 4000);

    // Cài đặt
    $("store-settings-form").addEventListener("submit", e => {
      e.preventDefault();
      const data = {}; SETTING_IDS.forEach(id => { data[id] = $(id).value.trim(); });
      localStorage.setItem("mobi_store_settings", JSON.stringify(data));
      const t = $("settings-toast"); t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2200);
      toast("Đã lưu cấu hình cửa hàng.");
    });

    // Tìm nhanh
    $("seller-quick-search").addEventListener("keydown", e => {
      if (e.key !== "Enter") return;
      const v = e.target.value.trim(); if (!v) return;
      if (/^#?mobi-/i.test(v)) { $("seller-order-search").value = v.replace(/^#/, ""); state.orderFilter = "all"; document.querySelectorAll("#seller-order-pills button").forEach(b => b.classList.toggle("active", b.dataset.status === "all")); switchView("orders"); }
      else { $("prod-search-input").value = v; switchView("products"); }
    });

    document.addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      if ($("product-modal").classList.contains("open")) closeProductModal();
      if ($("customer-drawer").classList.contains("open")) closeDrawer();
      toggleSidebar(false);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
