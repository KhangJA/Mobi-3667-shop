/**
 * js/pages/profile.js
 * Xử lý hiển thị Hồ sơ, Phân quyền (buyer | seller | admin),
 * Hạng thành viên (NORMAL | VIP | VVIP) và Lịch sử đơn hàng bất đồng bộ.
 */

(() => {
  "use strict";
  // Tự động thanh lọc các đơn hàng cũ đã duyệt khỏi localStorage nếu còn lưu
  try {
    const existingOrders = JSON.parse(localStorage.getItem("orders") || "[]");
    if (Array.isArray(existingOrders) && existingOrders.some(o => o.id === "MOBI-54973" || o.id === "MOBI-34485" || o.id === "MOBI-46703" || o.id === "MOBI-40952" || o.id === "MOBI-25069")) {
      localStorage.removeItem("orders");
    }
  } catch (e) {}


  const $ = id => document.getElementById(id);

  let currentFilterStatus = "all";
  let currentPage = 1;
  const PAGE_SIZE = 5;
  let ordersRequestId = 0;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function getInitials(name) {
    const parts = (name || "M").trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  
  // ---------- Render & Sync Multi-Shop Buyer <-> Seller Chat & Storefront in Profile ----------
  let activeProfileShopId = null;

  async function initBuyerSellerChatSection() {
    const box = $("profile-buyer-chat-box");
    const form = $("profile-buyer-chat-form");
    const input = $("profile-buyer-chat-input");
    const badge = $("nav-chat-count");
    const selectorGrid = $("profile-shops-selector");
    const prodsDrawer = $("profile-shop-products-drawer");
    const toggleProdsBtn = $("btn-profile-toggle-shop-prods");
    const prodsListEl = $("profile-shop-products-list");
    if (!box || !form || !input) return;

    const urlShop = new URLSearchParams(window.location.search).get("shop");
    if (!activeProfileShopId) {
      activeProfileShopId = urlShop || (window.MobiShopRegistry ? window.MobiShopRegistry.getActiveShopId() : "SHOP-Q5");
    }

    function renderMessagesMarkup(msgs, user, shop) {
      if (badge) badge.textContent = msgs.length;
      if (!msgs || !msgs.length) {
        box.innerHTML = `
          <div style="padding:48px 16px;text-align:center;color:var(--muted);font-size:13px">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="margin:0 auto 10px;display:block;opacity:0.4">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
            </svg>
            <p style="margin:0 0 4px;font-weight:700;color:var(--text);font-size:14px">Chưa có tin nhắn nào</p>
            <span>Nhập câu hỏi bên dưới để bắt đầu trao đổi trực tiếp với ${escapeHTML(shop.shortName)} (${escapeHTML(shop.manager)}).</span>
          </div>
        `;
        return;
      }
      box.innerHTML = msgs.map(m => `
        <div class="buyer-chat-bubble ${m.sender === 'customer' ? 'customer' : 'seller'}">
          <div>${escapeHTML(m.text)}</div>
          <small>${m.sender === 'customer' ? 'Bạn (' + escapeHTML(user.name) + ')' : escapeHTML(shop.shortName) + ' · ' + escapeHTML(shop.manager)} · ${escapeHTML(m.time || '')}</small>
        </div>
      `).join("");
      box.scrollTop = box.scrollHeight;
    }

    function renderShopSelectorCards() {
      if (!selectorGrid || !window.MobiShopRegistry) return;
      const shops = window.MobiShopRegistry.getAll();
      selectorGrid.innerHTML = shops.map(s => {
        const isActive = s.id === activeProfileShopId;
        return `
          <button type="button" class="profile-shop-card ${isActive ? 'active' : ''}" data-profile-shop="${s.id}">
            <div class="mobi-shop-avatar-sm" style="width:38px;height:38px;font-size:13px">${escapeHTML(s.avatarText)}</div>
            <div style="flex:1;min-width:0">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                <strong style="font-size:12.5px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHTML(s.shortName)}</strong>
                <span style="font-size:10.5px;font-weight:700;color:var(--green)">${s.rating} ★</span>
              </div>
              <span style="display:block;font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px">${escapeHTML(s.manager)}</span>
              <span style="display:inline-block;margin-top:4px;font-size:10.5px;font-weight:600;color:${isActive ? 'var(--green)' : 'var(--muted)'}">
                ${isActive ? '● Đang chọn chat & xem kho' : 'Bấm chọn Shop này →'}
              </span>
            </div>
          </button>
        `;
      }).join("");

      selectorGrid.querySelectorAll("[data-profile-shop]").forEach(btn => {
        btn.addEventListener("click", async () => {
          activeProfileShopId = btn.getAttribute("data-profile-shop");
          if (window.MobiShopRegistry) window.MobiShopRegistry.setActiveShopId(activeProfileShopId);
          renderShopSelectorCards();
          await renderActiveShopHeaderAndProducts();
          await renderBuyerMessages();
        });
      });
    }

    async function renderActiveShopHeaderAndProducts() {
      if (!window.MobiShopRegistry) return;
      const shop = window.MobiShopRegistry.getById(activeProfileShopId);
      if ($("profile-active-shop-avatar")) $("profile-active-shop-avatar").textContent = shop.avatarText;
      if ($("profile-active-shop-name")) $("profile-active-shop-name").textContent = shop.name;
      if ($("profile-active-shop-meta")) $("profile-active-shop-meta").textContent = `Phụ trách: ${shop.manager} · Kho: ${shop.warehouse} · ${shop.rating}/5.0`;
      if ($("link-profile-visit-shop")) $("link-profile-visit-shop").href = `shop.html?shop=${encodeURIComponent(shop.id)}`;
      if ($("profile-drawer-shop-heading")) $("profile-drawer-shop-heading").textContent = `Sản phẩm đang bán tại ${shop.name}:`;
      input.placeholder = `Nhập tin nhắn gửi tới ${shop.shortName} (${shop.manager})...`;

      const prods = await window.MobiShopRegistry.getProductsForShop(shop.id);
      if ($("profile-shop-prods-btn-label")) {
        $("profile-shop-prods-btn-label").textContent = `SP của Shop (${prods.length} máy)`;
      }

      if (prodsListEl) {
        prodsListEl.innerHTML = prods.slice(0, 6).map(p => {
          const priceStr = formatCurrencyVND(p.price || 0);
          const cond = p.condition === "used" ? `Máy cũ · Pin ${p.battery_health || 95}%` : "Máy mới 100%";
          const thumb = p.image || p.thumbnail_url || "./images/duy/iphone-16-pro.png";
          return `
            <div class="mobi-shop-mini-item">
              <div style="display:flex;align-items:center;gap:10px;min-width:0">
                <img src="${thumb}" alt="${escapeHTML(p.name)}" class="mobi-shop-mini-thumb" onerror="this.onerror=null;this.src='./images/duy/iphone-16-pro.png'" referrerpolicy="no-referrer">
                <div style="min-width:0">
                  <a href="san-pham.html?slug=${encodeURIComponent(p.slug || p.id)}&shop=${encodeURIComponent(shop.id)}" style="font-size:13px;font-weight:700;color:var(--text);text-decoration:none;display:block">${escapeHTML(p.name)}</a>
                  <span style="font-size:12px;font-weight:700;color:var(--green)">${priceStr}</span>
                  <span style="font-size:11px;color:var(--muted);margin-left:6px">· ${cond} · Kho còn ${p.stock || 8} máy</span>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-shrink:0">
                <button type="button" class="mobi-ai-tool-btn" data-profile-ask-prod="${escapeHTML(p.name)} (${priceStr} - ${cond})">Hỏi máy này</button>
                <a href="san-pham.html?slug=${encodeURIComponent(p.slug || p.id)}&shop=${encodeURIComponent(shop.id)}" class="mobi-ai-tool-btn" style="text-decoration:none">Xem chi tiết ↗</a>
              </div>
            </div>
          `;
        }).join("");

        prodsListEl.querySelectorAll("[data-profile-ask-prod]").forEach(btn => {
          btn.addEventListener("click", () => {
            const pText = btn.getAttribute("data-profile-ask-prod");
            const currentShop = window.MobiShopRegistry.getById(activeProfileShopId);
            input.value = `Chào ${currentShop.shortName}, tư vấn giúp mình chiếc ${pText} hiện còn sẵn tại kho không ạ?`;
            form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit"));
          });
        });
      }
    }

    async function renderBuyerMessages(overrideShopId) {
      if (overrideShopId) {
        activeProfileShopId = overrideShopId;
        renderShopSelectorCards();
        await renderActiveShopHeaderAndProducts();
      }
      const user = UserAPI.getCurrent();
      if (!user) return;
      const shop = window.MobiShopRegistry ? window.MobiShopRegistry.getById(activeProfileShopId) : { id: "SHOP-Q5", name: "mobi. Official Store", shortName: "CN Quận 5", manager: "Nguyễn Thành Khang" };
      const chatKey = window.MobiShopRegistry ? window.MobiShopRegistry.buildChatKey(user.id, shop.id) : user.id;

      let msgs = [];
      if (window.MobiAPI && window.MobiAPI.chat) {
        try {
          const remoteMsgs = await window.MobiAPI.chat.getMessages(user.id, shop.id);
          if (Array.isArray(remoteMsgs) && remoteMsgs.length) {
            msgs = remoteMsgs;
            if (typeof ChatAPI !== "undefined" && ChatAPI.setMessages) {
              ChatAPI.setMessages(chatKey, shop.id, msgs, `${user.name} (${shop.shortName})`);
            }
          }
        } catch (e) {}
      }
      if (!msgs.length && typeof ChatAPI !== "undefined") {
        msgs = ChatAPI.getMessages(chatKey) || (shop.id === "SHOP-Q5" ? ChatAPI.getMessages(user.id) : []) || [];
      }
      // Nếu chưa có tin nhắn, không tạo tin bot giả lập
      renderMessagesMarkup(msgs, user, shop);
      subscribeProfileRealtimeChat(user.id, shop.id);
    }

    let profileEventSource = null;
    function subscribeProfileRealtimeChat(userId, shopId) {
      if (profileEventSource) {
        profileEventSource.close();
        profileEventSource = null;
      }
      if (typeof EventSource === "undefined") return;
      try {
        const apiBase = window.MOBI_API_BASE_URL || (
          window.location.port === "5000" 
            ? `${window.location.origin}/api/v1` 
            : "http://localhost:5000/api/v1"
        );
        const url = `${apiBase}/chats/${encodeURIComponent(userId)}/stream?shopId=${encodeURIComponent(shopId)}`;
        profileEventSource = new EventSource(url);
        profileEventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === "new_messages" && Array.isArray(data.messages)) {
              const u = UserAPI.getCurrent();
              const s = window.MobiShopRegistry ? window.MobiShopRegistry.getById(activeProfileShopId) : { shortName: "Shop", manager: "Quản lý" };
              renderMessagesMarkup(data.messages, u, s);
            }
          } catch (e) {}
        };
      } catch (e) {}
    }

    window.refreshProfileBuyerChat = renderBuyerMessages;

    renderShopSelectorCards();
    await renderActiveShopHeaderAndProducts();
    await renderBuyerMessages();

    if (form.dataset.boundChat === "1") return;
    form.dataset.boundChat = "1";

    if (toggleProdsBtn && prodsDrawer) {
      toggleProdsBtn.addEventListener("click", () => {
        const open = prodsDrawer.classList.toggle("is-open");
        toggleProdsBtn.classList.toggle("is-active", open);
      });
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      const user = UserAPI.getCurrent();
      if (!user) return;
      const shop = window.MobiShopRegistry ? window.MobiShopRegistry.getById(activeProfileShopId) : { id: "SHOP-Q5", name: "mobi. Official Store", shortName: "CN Quận 5", manager: "Nguyễn Thành Khang" };
      const chatKey = window.MobiShopRegistry ? window.MobiShopRegistry.buildChatKey(user.id, shop.id) : user.id;
      const now = new Date().toTimeString().slice(0, 5);
      input.value = "";

      // 1. Hiển thị ngay tin nhắn của Buyer lên khung chat
      if (typeof ChatAPI !== "undefined") {
        ChatAPI.sendMessage(chatKey, text, "customer", `${user.name} (${shop.shortName})`, shop.id, shop.id, false);
        const optimisticMsgs = ChatAPI.getMessages(chatKey);
        renderMessagesMarkup(optimisticMsgs, user, shop);
      }

      // 2. Gửi lên PostgreSQL Backend và nhận câu trả lời tự động từ Quản lý Gian hàng
      let syncedFromServer = false;
      if (window.MobiAPI && window.MobiAPI.chat) {
        try {
          const res = await window.MobiAPI.chat.sendMessage(user.id, {
            text,
            sender: "customer",
            customerName: user.name,
            shopId: shop.id
          });
          if (res && Array.isArray(res.messages) && res.messages.length) {
            syncedFromServer = true;
            if (typeof ChatAPI !== "undefined" && ChatAPI.setMessages) {
              ChatAPI.setMessages(chatKey, shop.id, res.messages, `${user.name} (${shop.shortName})`);
            }
            renderMessagesMarkup(res.messages, user, shop);
          }
        } catch (err) {
          console.warn("Profile chat send warning:", err.message);
        }
      }

      if (!syncedFromServer) {
        await renderBuyerMessages();
      }
    });

    document.querySelectorAll("[data-buyer-quick]").forEach(btn => {
      btn.addEventListener("click", () => {
        input.value = btn.getAttribute("data-buyer-quick");
        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit"));
      });
    });

    setInterval(() => {
      if (!document.hidden) renderBuyerMessages();
    }, 5000);
  }

  // ---------- Render User Profile, Role & Membership Tier ----------

  function renderUserProfile() {
    const user = UserAPI.getCurrent();
    if (!user) {
      window.location.replace("login.html");
      return;
    }

    $("sidebar-avatar").textContent = getInitials(user.name);
    $("sidebar-name").textContent = user.name;
    $("sidebar-email").textContent = user.email;
    $("header-user-name").textContent = user.name.split(" ").slice(-2).join(" ");

    // 1. Render Role Badge (buyer | seller | admin)
    const roleBadge = $("sidebar-role-badge");
    roleBadge.className = `role-badge role-${user.role}`;
    roleBadge.textContent = user.roleLabel;

    // 2. Render Tier Badge (NORMAL | VIP | VVIP)
    const tierBadge = $("sidebar-tier-badge");
    const tierLower = user.tier.toLowerCase();
    tierBadge.className = `tier-badge tier-${tierLower}`;
    tierBadge.textContent = user.tierLabel;

    // 3. Hiển thị nút Workspace nếu là Seller hoặc Admin
    const workspaceLink = $("workspace-nav-link");
    const workspaceText = $("workspace-link-text");
    const pageIndicator = $("page-role-indicator");

    if (user.role === "admin") {
      workspaceLink.classList.remove("d-none");
      workspaceLink.href = "admin/dashboard.html";
      workspaceText.textContent = "Quản trị hệ thống (Admin) ↗";
      pageIndicator.textContent = "SYSTEM ADMIN · TOÀN QUYỀN HỆ THỐNG";
      $("orders-subtitle").textContent = "Đang xem ở quyền Admin: Hiển thị toàn bộ đơn hàng trên hệ thống mobi.";
    } else if (user.role === "seller") {
      workspaceLink.classList.remove("d-none");
      workspaceLink.href = "seller/dashboard.html";
      workspaceText.textContent = "Vào Kênh Người Bán (Seller) ↗";
      pageIndicator.textContent = "SELLER WORKSPACE · QUẢN LÝ CỬA HÀNG";
      $("orders-subtitle").textContent = "Đang xem ở quyền Seller: Hiển thị toàn bộ đơn hàng cần xử lý của cửa hàng.";
    } else {
      workspaceLink.classList.add("d-none");
      pageIndicator.textContent = `KHÁCH HÀNG XÁC THỰC · HẠNG ${user.tier}`;
      $("orders-subtitle").textContent = "Theo dõi tiến độ kiểm định và vận chuyển từng đơn hàng của bạn.";
    }

    // 4. Render Thẻ Hạng Thành Viên & Thanh Tiến Trình Chi Tiêu
    const banner = $("membership-banner");
    banner.className = `membership-banner tier-${tierLower}`;
    $("tier-heading").textContent = `Hạng thành viên: ${user.tierLabel}`;
    $("tier-benefit-desc").textContent = user.benefitText;
    $("tier-total-spent").textContent = formatCurrencyVND(user.stats.totalSpent);

    const fill = $("tier-progress-fill");
    const progressText = $("tier-progress-text");

    if (user.tier === "VVIP" || user.tier === "SVVIP") {
      fill.style.width = "100%";
      progressText.textContent = `Bạn đã đạt hạng ${user.tier} cao nhất tại mobi.`;
    } else {
      const target = user.stats.nextTarget || 15000000;
      const pct = Math.min(100, Math.round((user.stats.totalSpent / target) * 100));
      const remaining = Math.max(0, target - user.stats.totalSpent);
      fill.style.width = `${pct}%`;
      progressText.textContent = `Cần chi tiêu thêm ${formatCurrencyVND(remaining)} để thăng hạng ${user.stats.nextTier} (${pct}%)`;
    }

    $("tier-role-permission-hint").textContent = `Vai trò: ${user.roleLabel} (${user.permissions.join(", ")})`;

    // 5. Điền dữ liệu vào Form
    $("pf-name").value = user.name;
    $("pf-email").value = user.email;
    $("pf-phone").value = user.phone;
    $("pf-address").value = user.address;
    $("pf-joined").value = user.joinedAt;

    // 6. Highlight nút Demo Switcher hiện tại
    document.querySelectorAll("[data-switch-account]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.switchAccount === user.id);
    });
  }

  // ---------- Render Orders History (Async + Pagination) ----------

  async function renderOrdersHistory() {
    const tbody = $("profile-orders-tbody");
    const countBadge = $("nav-orders-count");
    const paginationEl = $("orders-pagination");
    const requestId = ++ordersRequestId;

    tbody.innerHTML = [1, 2, 3].map(() => `
      <tr>
        <td><div class="mobi-skeleton" style="width: 80px; height: 16px; border-radius: 4px;"></div></td>
        <td><div class="mobi-skeleton" style="width: 75px; height: 14px; border-radius: 4px;"></div></td>
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="mobi-skeleton" style="width:38px;height:38px;border-radius:6px;flex-shrink:0;"></div>
            <div style="flex:1;">
              <div class="mobi-skeleton" style="width:140px;height:14px;margin-bottom:6px;border-radius:4px;"></div>
              <div class="mobi-skeleton" style="width:80px;height:12px;border-radius:4px;"></div>
            </div>
          </div>
        </td>
        <td><div class="mobi-skeleton" style="width: 90px; height: 16px; border-radius: 4px;"></div></td>
        <td><div class="mobi-skeleton" style="width: 70px; height: 22px; border-radius: 12px;"></div></td>
        <td><div class="mobi-skeleton" style="width: 80px; height: 14px; border-radius: 4px;"></div></td>
      </tr>
    `).join("");

    try {
      const result = await OrderAPI.getMyOrders({
        page: currentPage,
        limit: PAGE_SIZE,
        status: currentFilterStatus
      });

      if (requestId !== ordersRequestId) return;

      const orders = result.items || [];
      const pagination = result.pagination || {};

      countBadge.textContent = pagination.totalAll ?? pagination.totalItems ?? orders.length;

      if (!orders.length) {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align:center;padding:48px 16px;color:var(--muted)">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="margin:0 auto 10px;display:block;opacity:0.4">
                <circle cx="9" cy="21" r="1"></circle>
                <circle cx="20" cy="21" r="1"></circle>
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
              </svg>
              <p style="margin:0 0 6px;font-weight:700;color:var(--text);font-size:14px">Bạn chưa có đơn hàng nào tại mobi.</p>
              <span style="font-size:12.5px">Khám phá ngay các dòng iPhone, Galaxy, Xiaomi chính hãng với giá tốt nhất!</span>
              <div style="margin-top:14px">
                <a href="san-pham.html" class="button primary" style="display:inline-flex;padding:7px 16px;font-size:12.5px;text-decoration:none">
                  <span>Khám phá sản phẩm</span>
                  <span aria-hidden="true">&rarr;</span>
                </a>
              </div>
            </td>
          </tr>`;
        paginationEl.innerHTML = "";
        return;
      }

      tbody.innerHTML = orders.map(order => {
        const firstItem = order.items?.[0];
        const productName = escapeHTML(firstItem?.name || "Điện thoại mobi.");
        const extraCount = Math.max(0, (order.itemCount ?? order.items?.length ?? 1) - 1);
        const preview = extraCount
          ? `+${extraCount} sản phẩm khác`
          : (firstItem?.variant || "");
        const total = formatCurrencyVND(order.summary?.total ?? order.total);
        const methodLabel = order.payment?.method ?? order.method ?? "";

        return `
          <tr>
            <td>
              <span class="order-id-cell">#${escapeHTML(order.id)}</span>
              <span class="order-items-preview">${escapeHTML(methodLabel)}</span>
            </td>
            <td>${escapeHTML(order.date || "")}</td>
            <td>
              <div style="display:flex;align-items:center;gap:10px;">
                ${(firstItem?.imageUrl || firstItem?.image || firstItem?.thumbnail_url) ? `<img src="${firstItem.imageUrl || firstItem.image || firstItem.thumbnail_url}" alt="${productName}" style="width:38px;height:38px;object-fit:cover;border-radius:6px;background:var(--bg-subtle, #f5f5f7);border:1px solid rgba(0,0,0,0.08);flex-shrink:0;" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='./images/duy/iphone-16-pro.png'">` : ""}
                <div>
                  <strong>${productName}</strong>
                  <span class="order-items-preview">${escapeHTML(preview)}</span>
                </div>
              </div>
            </td>
            <td class="order-total-cell">${total}</td>
            <td>${renderOrderStatusBadge(order.status)}</td>
            <td>
              <a href="track-orders.html?id=${encodeURIComponent(order.id)}" class="table-action-link">
                <span>Xem chi tiết</span>
                <span aria-hidden="true">→</span>
              </a>
            </td>
          </tr>`;
      }).join("");

      renderPagination(pagination);
    } catch (error) {
      if (requestId !== ordersRequestId) return;
      tbody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align:center;padding:36px;color:var(--danger)">
            Không thể tải lịch sử đơn hàng. Vui lòng thử lại sau.
          </td>
        </tr>`;
      console.error("Lỗi tải lịch sử đơn hàng:", error);
    }
  }

  function renderPagination(pagination) {
    const container = $("orders-pagination");
    if (!container) return;

    const { page = 1, totalPages = 1, totalItems = 0 } = pagination;
    if (totalItems === 0) {
      container.innerHTML = "";
      return;
    }

    let pagesHtml = "";
    for (let p = 1; p <= totalPages; p++) {
      pagesHtml += `<button type="button" class="page-btn ${p === page ? "active" : ""}" data-page="${p}">${p}</button>`;
    }

    container.innerHTML = `
      <span>Hiển thị trang ${page}/${totalPages} (Tổng ${totalItems} đơn hàng)</span>
      <div class="pagination-btns">
        <button type="button" class="page-btn" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>Trước</button>
        ${pagesHtml}
        <button type="button" class="page-btn" data-page="${page + 1}" ${page >= totalPages ? "disabled" : ""}>Sau</button>
      </div>
    `;

    container.querySelectorAll("[data-page]").forEach(btn => {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        currentPage = Number(btn.dataset.page);
        renderOrdersHistory();
      });
    });
  }

  // ---------- Form Validation & Events ----------

  function triggerError(id) {
    const f = $(id);
    if (!f) return;
    f.classList.remove("shake");
    void f.offsetWidth;
    f.classList.add("is-error", "shake");
  }

  function bindEvents() {
    // Bộ lọc trạng thái đơn hàng
    document.querySelectorAll("#order-status-filters button").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#order-status-filters button").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        currentFilterStatus = btn.dataset.status;
        currentPage = 1;
        renderOrdersHistory();
      });
    });

    // Chuyển nhanh tài khoản Test (Buyer Normal / VIP / VVIP / Seller / Admin)
    document.querySelectorAll("[data-switch-account]").forEach(btn => {
      btn.addEventListener("click", () => {
        AuthAPI.switchTestAccount(btn.dataset.switchAccount);
        currentPage = 1;
        renderUserProfile();
    initBuyerSellerChatSection();
        renderOrdersHistory();
      });
    });

    // Menu cuộn mượt bên trái
    document.querySelectorAll(".profile-nav-item[data-section]").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".profile-nav-item[data-section]").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        const target = $(btn.dataset.section);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    // Đăng xuất với modal xác nhận
    $("logout-link")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof window.showLogoutConfirmation === "function") {
        window.showLogoutConfirmation();
      } else {
        localStorage.setItem("mobi_logged_out", "true");
        localStorage.removeItem("mobi_user");
        localStorage.removeItem("mobi_token");
        window.location.href = "login.html";
      }
    });

    // Xoá trạng thái lỗi khi nhập
    ["pf-name", "pf-phone", "pf-address"].forEach(id => {
      $(id)?.addEventListener("input", () => {
        $("field-" + id)?.classList.remove("is-error", "shake");
      });
    });

    // Submit lưu thông tin cá nhân
    $("profile-form")?.addEventListener("submit", e => {
      e.preventDefault();
      const name = $("pf-name").value.trim();
      const phone = $("pf-phone").value.replace(/\s+/g, "");
      const address = $("pf-address").value.trim();

      let ok = true;
      if (name.length < 2) { triggerError("field-pf-name"); ok = false; }
      if (!/^(0|\+84)[0-9]{9}$/.test(phone)) { triggerError("field-pf-phone"); ok = false; }
      if (address.length < 5) { triggerError("field-pf-address"); ok = false; }
      if (!ok) return;

      UserAPI.updateProfile({ name, phone, address });
      renderUserProfile();

      const toast = $("profile-toast");
      toast.classList.add("show");
      setTimeout(() => toast.classList.remove("show"), 2600);
    });

    // Ẩn/hiện mật khẩu
    document.querySelectorAll(".toggle-pw").forEach(btn => {
      btn.addEventListener("click", () => {
        const inp = $(btn.dataset.target);
        const isPw = inp.type === "password";
        inp.type = isPw ? "text" : "password";
        btn.textContent = isPw ? "Ẩn" : "Hiện";
      });
    });

    // Submit đổi mật khẩu
    $("pw-form")?.addEventListener("submit", e => {
      e.preventDefault();
      const oldPw = $("old-pw").value.trim();
      const newPw = $("new-pw").value.trim();
      let ok = true;
      if (!oldPw) { triggerError("field-old-pw"); ok = false; }
      if (newPw.length < 8) { triggerError("field-new-pw"); ok = false; }
      if (!ok) return;

      $("old-pw").value = "";
      $("new-pw").value = "";
      const toast = $("pw-toast");
      toast.classList.add("show");
      setTimeout(() => toast.classList.remove("show"), 2600);
    });
  }

  async function updateHeaderCart() {
    let count = 0;
    try {
      if (window.MobiAPI && window.MobiAPI.cart) {
        const serverCart = await window.MobiAPI.cart.get().catch(() => null);
        if (serverCart && Array.isArray(serverCart.items)) {
          count = serverCart.items.reduce((s, i) => s + (Number(i.quantity) || 1), 0);
        }
      }
      if (count === 0) {
        const local = JSON.parse(localStorage.getItem('mobi_cart') || '[]');
        count = local.reduce((s, i) => s + (Number(i.quantity || i.qty) || 1), 0);
      }
    } catch (e) {}
    const badge = $("header-cart-count");
    if (badge) {
      badge.textContent = count;
      badge.style.display = count > 0 ? "inline-flex" : "none";
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    renderUserProfile();
    initBuyerSellerChatSection();
    renderOrdersHistory();
    updateHeaderCart();
    if (window.location.hash === "#sec-chat" || new URLSearchParams(window.location.search).get("shop")) {
      document.querySelectorAll(".profile-nav-item[data-section]").forEach(b => b.classList.remove("active"));
      const chatNavBtn = document.querySelector('.profile-nav-item[data-section="sec-chat"]');
      if (chatNavBtn) chatNavBtn.classList.add("active");
      setTimeout(() => {
        document.getElementById("sec-chat")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    }
  });
})();