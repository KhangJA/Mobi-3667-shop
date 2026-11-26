/**
 * js/pages/track-order.js
 * Xử lý giao diện và sự kiện trang Theo dõi đơn hàng.
 * Tương thích 100% với DTO chuẩn hoá từ OrderService / OrderAPI.
 */

(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const STATUS_CONFIG = {
    PENDING: { label: "Chờ duyệt", step: 1, badgeClass: "status-pending" },
    APPROVED: { label: "Đã duyệt", step: 2, badgeClass: "status-approved" },
    SHIPPING: { label: "Đang giao", step: 3, badgeClass: "status-shipping" },
    DELIVERED: { label: "Đã giao", step: 4, badgeClass: "status-delivered" },
    CANCELLED: { label: "Đã huỷ", step: 0, badgeClass: "status-cancelled" },
    UNKNOWN: { label: "Chưa xác định", step: 0, badgeClass: "status-unknown" }
  };

  const TIMELINE_STEPS = [
    { index: 1, label: "Đã đặt đơn", desc: "Hệ thống đã ghi nhận đơn hàng" },
    { index: 2, label: "Shop đã duyệt", desc: "Kiểm định ngoại hình & pin" },
    { index: 3, label: "Đang giao hàng", desc: "Đơn hàng đang được vận chuyển" },
    { index: 4, label: "Hoàn thành", desc: "Kích hoạt bảo hành điện tử" }
  ];

  // ---------- DOM helpers ----------

  function setText(id, value) {
    const element = $(id);
    if (element) {
      element.textContent = value == null ? "" : String(value);
    }
  }

  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = String(text);
    return element;
  }

  function createPhoneSvgIcon() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.6");

    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", "7");
    rect.setAttribute("y", "2");
    rect.setAttribute("width", "10");
    rect.setAttribute("height", "20");
    rect.setAttribute("rx", "2.5");

    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", "10.5");
    line.setAttribute("y1", "19");
    line.setAttribute("x2", "13.5");
    line.setAttribute("y2", "19");

    svg.append(rect, line);
    return svg;
  }

  function formatMoney(value) {
    return Math.round(Number(value) || 0).toLocaleString("vi-VN") + "đ";
  }

  function formatDate(value) {
    if (!value) return "Chưa cập nhật";
    const raw = String(value).trim();

    if (/^\d{2}\/\d{2}\/\d{4}(\s*·?\s*\d{2}:\d{2})?$/.test(raw)) {
      return raw;
    }

    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      return raw;
    }

    return new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "short",
      timeStyle: "short"
    }).format(date);
  }

  // ---------- UI states ----------

  function showMessage(message, type = "info") {
    let element = $("track-page-message");
    if (!element) {
      element = createElement("div", "track-page-message");
      element.id = "track-page-message";
      element.setAttribute("role", "status");
      const main = document.querySelector("main");
      if (main) main.prepend(element);
    }
    element.className = `track-page-message ${type}`;
    element.textContent = message;
    element.hidden = false;
  }

  function hideMessage() {
    const element = $("track-page-message");
    if (element) {
      element.hidden = true;
      element.textContent = "";
    }
  }

  function setLoading(isLoading) {
    let loader = document.getElementById("mobi-top-loader");
    if (!loader) {
      loader = document.createElement("div");
      loader.id = "mobi-top-loader";
      loader.className = "mobi-top-loader";
      document.body.prepend(loader);
    }
    if (isLoading) {
      loader.classList.remove("done");
      loader.classList.add("active");
    } else {
      loader.classList.add("done");
      setTimeout(() => loader.classList.remove("active", "done"), 350);
    }

    const form = $("lookup-form");
    if (!form) return;
    const button = form.querySelector('button[type="submit"]');
    if (button) {
      button.disabled = isLoading;
      if (isLoading) {
        button.classList.add("is-loading");
        button.innerHTML = '<span class="mobi-spinner"></span> Đang tải...';
      } else {
        button.classList.remove("is-loading");
        button.textContent = "Tra cứu";
      }
    }
  }

  // ---------- Toast Notification ----------

  function showToast(message) {
    let toast = $("track-toast");
    if (!toast) {
      toast = createElement("div", "track-toast");
      toast.id = "track-toast";
      document.body.appendChild(toast);
    }
    toast.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4ADE80" stroke-width="2.5">
        <path d="M20 6L9 17l-5-5"></path>
      </svg>
      <span>${message}</span>
    `;
    toast.classList.add("show");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      toast.classList.remove("show");
    }, 3200);
  }

  function syncCartBadge() {
    const badge = $("header-cart-count");
    if (!badge) return;
    try {
      const cart = JSON.parse(localStorage.getItem("mobi_cart") || "[]");
      const totalQty = Array.isArray(cart) ? cart.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0) : 0;
      badge.textContent = String(totalQty);
    } catch {
      badge.textContent = "0";
    }
  }

  // ---------- Render Sections ----------

  function renderHeader(order) {
    setText("breadcrumb-order-id", `Đơn hàng #${order.id}`);
    setText("order-id-heading", `#${order.id}`);
    setText("order-date", formatDate(order.createdAt));
    setText("order-method", order.payment.method);
    setText("order-tracking-code", order.shipping.trackingCode);

    const badge = $("order-status-badge");
    if (badge) {
      const config = STATUS_CONFIG[order.status] ?? STATUS_CONFIG.UNKNOWN;
      badge.replaceChildren(
        createElement("span", `status-badge ${config.badgeClass}`, config.label)
      );
    }

    // Highlight nút chip đơn hàng đang xem
    document.querySelectorAll("[data-order-id]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.orderId === order.id);
    });
  }

  function getTimelineTime(order, index) {
    const timestamps = order.timestamps ?? {};
    const timestampKeys = {
      1: ["placed", order.createdAt],
      2: ["approved"],
      3: ["shipping"],
      4: ["completed"]
    };

    const [key, fallback] = timestampKeys[index];
    if (timestamps[key]) {
      return formatDate(timestamps[key]);
    }

    const statusStep = STATUS_CONFIG[order.status]?.step ?? 0;
    if (index === 1 && fallback) {
      return formatDate(fallback);
    }

    if (index <= statusStep) {
      const historyItem = order.history.find(
        item => STATUS_CONFIG[item.status]?.step === index
      );
      return historyItem ? formatDate(historyItem.occurredAt) : formatDate(order.date);
    }

    return "Đang chờ xử lý";
  }

  function renderTimeline(order) {
    const container = $("track-timeline");
    if (!container) return;

    container.replaceChildren();

    const config = STATUS_CONFIG[order.status] ?? STATUS_CONFIG.UNKNOWN;

    // Tính phần trăm tiến trình chạy trên thanh ray giữa 4 mốc (0% -> 33.3% -> 66.6% -> 100%)
    let targetPercent = 0;
    if (order.status === "CANCELLED") {
      targetPercent = 100;
    } else if (config.step === 1) {
      targetPercent = 0;
    } else if (config.step === 2) {
      targetPercent = 33.33;
    } else if (config.step === 3) {
      targetPercent = 66.66;
    } else if (config.step === 4) {
      targetPercent = 100;
    }

    // 1. Tạo thanh ray tiến trình nền & vạch màu chạy animation từ đầu (0% -> targetPercent)
    const trackBar = createElement("div", `timeline-track-bar ${order.status === "CANCELLED" ? "cancelled" : ""}`);
    const trackFill = createElement("div", "timeline-track-fill");
    trackFill.style.width = "0%";
    trackBar.append(trackFill);
    container.append(trackBar);

    // Kích hoạt animation chạy mượt mà sau khi DOM render
    requestAnimationFrame(() => {
      setTimeout(() => {
        trackFill.style.width = `${targetPercent}%`;
      }, 70);
    });

    // 2. Render 4 mốc hành trình
    for (const step of TIMELINE_STEPS) {
      const reached = config.step > 0 && step.index <= config.step;
      const current = step.index === config.step;

      const classes = [
        "timeline-step",
        reached ? "reached" : "",
        current ? "current" : ""
      ].filter(Boolean).join(" ");

      const wrapper = createElement("div", classes);
      const dot = createElement("div", "timeline-dot", reached ? "✓" : String(step.index));

      const content = createElement("div");
      const label = createElement("div", "timeline-label", step.label);
      const time = createElement("div", "timeline-time", getTimelineTime(order, step.index));
      const desc = createElement(
        "div",
        "timeline-desc",
        step.index === 3 ? (order.shipping.carrier || "GHTK Express") : step.desc
      );

      content.append(label, time, desc);
      wrapper.append(dot, content);
      container.append(wrapper);
    }

    if (order.status === "CANCELLED") {
      container.append(createElement("div", "timeline-cancelled", "Đơn hàng này đã bị huỷ."));
    } else if (order.status === "UNKNOWN") {
      container.append(createElement("div", "timeline-warning", "Trạng thái đơn hàng chưa được nhận diện."));
    }
  }

  // ---------- Seller Action Panel & Inventory Check ----------

  function renderSellerPanel(order) {
    const panel = $("seller-action-panel");
    if (!panel) return;

    // Kiểm tra quyền hạn: Chỉ hiển thị cho Seller và Admin
    const currentUser = (typeof UserAPI !== "undefined" && UserAPI.getCurrent)
      ? UserAPI.getCurrent()
      : (JSON.parse(localStorage.getItem("mobi_user") || "null"));

    const isSellerOrAdmin = currentUser && (currentUser.role === "seller" || currentUser.role === "admin");
    if (!isSellerOrAdmin) {
      panel.style.display = "none";
      panel.innerHTML = "";
      return;
    }

    panel.style.display = "block";

    const roleName = currentUser.role === "admin" ? "Quản trị viên (Admin)" : "Người bán (Seller)";
    const carrierList = [
      "GHTK Express",
      "Giao Hàng Nhanh (GHN)",
      "Viettel Post",
      "Shopee Xpress (SPX)",
      "GrabExpress Siêu Tốc",
      "mobi. Express"
    ];

    const currentCarrier = order.shipping?.carrier || "GHTK Express";
    const currentTracking = order.shipping?.trackingCode || "";

    // Sinh HTML kiểm tra kho hàng cho từng sản phẩm trong đơn
    const itemsHtml = (order.items && order.items.length > 0)
      ? order.items.map(item => {
          const reqQty = item.quantity || 1;
          const currentStock = (item.currentStock != null)
            ? Number(item.currentStock)
            : (item.stock != null ? Number(item.stock) : 45);

          let badgeHtml = "";
          const isUsed = item.usedGrade || (item.variant && String(item.variant).includes("Máy cũ"));

          if (isUsed) {
            badgeHtml = `<span class="inventory-badge in-stock">✓ Sẵn sàng xuất kho (Máy đã kiểm định)</span>`;
          } else if (currentStock >= reqQty) {
            badgeHtml = `<span class="inventory-badge in-stock">✓ Đủ hàng xuất kho (${currentStock} có sẵn)</span>`;
          } else if (currentStock > 0) {
            badgeHtml = `<span class="inventory-badge low-stock">⚡ Sắp hết hàng (${currentStock} còn lại)</span>`;
          } else {
            badgeHtml = `<span class="inventory-badge out-stock">⚠️ Hết hàng trong kho (${currentStock})</span>`;
          }

          return `
            <div class="seller-inventory-item">
              <div>
                <strong>${item.name}</strong>
                <span style="color:#64748B; margin-left:8px">${item.variant || ""} · SL: ${reqQty}</span>
              </div>
              <div>${badgeHtml}</div>
            </div>
          `;
        }).join("")
      : `<div style="font-size:13px; color:#64748B;">Không có sản phẩm nào trong đơn hàng.</div>`;

    panel.innerHTML = `
      <div class="seller-panel-header">
        <div class="seller-panel-title">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2E7D32" stroke-width="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
          </svg>
          <h3>Bảng Quản Lý & Duyệt Đơn Hàng #${order.id}</h3>
        </div>
        <div>
          <span class="seller-role-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="7" r="4"></circle>
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
            </svg>
            ${currentUser.name || "Khang"} · ${roleName}
          </span>
        </div>
      </div>

      <!-- Quick Action Buttons -->
      <div class="seller-quick-actions">
        <span style="font-size:13px; font-weight:700; color:#1B4D2E">Duyệt & Chuyển trạng thái nhanh:</span>
        <button type="button" class="seller-action-btn approve-btn" id="btn-quick-approve" title="Duyệt đơn hàng ngay lập tức">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
          Duyệt đơn
        </button>
        <button type="button" class="seller-action-btn ship-btn" id="btn-quick-ship" title="Chuyển đơn sang trạng thái Đang giao hàng">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
          Xuất kho & Bàn giao
        </button>
        <button type="button" class="seller-action-btn deliver-btn" id="btn-quick-deliver" title="Đánh dấu đơn hàng đã giao thành công">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
          Đã giao thành công
        </button>
        <button type="button" class="seller-action-btn cancel-btn" id="btn-quick-cancel" title="Huỷ đơn hàng này">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          Huỷ đơn
        </button>
      </div>

      <!-- Live Inventory Check Box -->
      <div class="seller-inventory-box">
        <div class="seller-inventory-header">
          <strong style="color:#1E293B; font-size:13.5px">📦 Kiểm tra tồn kho & khả năng xuất hàng</strong>
          <span style="font-size:12px; color:#64748B">Dữ liệu thời gian thực từ cơ sở dữ liệu</span>
        </div>
        <div class="seller-inventory-list">
          ${itemsHtml}
        </div>
      </div>

      <!-- Form chi tiết vận chuyển & Cập nhật trạng thái -->
      <form id="seller-update-form">
        <div class="seller-panel-grid">
          <div class="seller-field-group">
            <label for="seller-status-select">Trạng thái đơn hàng</label>
            <select id="seller-status-select" class="seller-select">
              <option value="PENDING" ${order.status === "PENDING" ? "selected" : ""}>⏳ Chờ duyệt (PENDING)</option>
              <option value="APPROVED" ${order.status === "APPROVED" ? "selected" : ""}>✓ Đã duyệt (APPROVED)</option>
              <option value="SHIPPING" ${order.status === "SHIPPING" ? "selected" : ""}>🚚 Đang giao hàng (SHIPPING)</option>
              <option value="DELIVERED" ${order.status === "DELIVERED" ? "selected" : ""}>🎉 Hoàn thành / Đã giao (DELIVERED)</option>
              <option value="CANCELLED" ${order.status === "CANCELLED" ? "selected" : ""}>❌ Đã huỷ (CANCELLED)</option>
            </select>
          </div>

          <div class="seller-field-group">
            <label for="seller-carrier-select">Đơn vị vận chuyển</label>
            <select id="seller-carrier-select" class="seller-select">
              ${carrierList.map(c => `<option value="${c}" ${c === currentCarrier ? "selected" : ""}>${c}</option>`).join("")}
            </select>
          </div>

          <div class="seller-field-group">
            <label for="seller-tracking-input">Mã vận đơn thực tế</label>
            <input type="text" id="seller-tracking-input" class="seller-input" value="${currentTracking}" placeholder="Nhập mã vận đơn từ nhà xe/hãng vận chuyển...">
          </div>
        </div>

        <div class="seller-field-group" style="margin-bottom:18px">
          <label for="seller-note-input">Ghi chú hành trình / Cập nhật người mua</label>
          <input type="text" id="seller-note-input" class="seller-input" placeholder="VD: Kỹ thuật viên đã kiểm tra ngoại hình 99%, pin 94%, bàn giao cho shipper." value="">
        </div>

        <div style="display:flex; justify-content:flex-end; gap:12px">
          <button type="submit" class="seller-action-btn approve-btn" id="btn-save-order-changes" style="padding:10px 24px; font-size:14px">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
            Lưu cập nhật đơn hàng
          </button>
        </div>
      </form>
    `;

    bindSellerPanelEvents(order);
  }

  function bindSellerPanelEvents(order) {
    const form = $("seller-update-form");
    const statusSelect = $("seller-status-select");
    const carrierSelect = $("seller-carrier-select");
    const trackingInput = $("seller-tracking-input");
    const noteInput = $("seller-note-input");

    async function handleExecuteUpdate(newStatus, customNote = null) {
      // Ngăn chặn bấm lặp lại cùng một trạng thái gây sinh trùng lịch sử
      if (newStatus === order.status && !customNote) {
        showToast(`Đơn hàng #${order.id} hiện đã ở trạng thái "${STATUS_CONFIG[newStatus]?.label || newStatus}"`);
        return;
      }

      const carrier = carrierSelect ? carrierSelect.value : order.shipping.carrier;
      const trackingCode = trackingInput ? trackingInput.value.trim() : order.shipping.trackingCode;
      const note = customNote || (noteInput ? noteInput.value.trim() : null);

      const submitBtn = $("btn-save-order-changes");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Đang lưu...";
      }

      try {
        if (typeof OrderAPI !== "undefined" && OrderAPI.updateStatus) {
          OrderAPI.updateStatus(order.id, newStatus, { carrier, trackingCode, note });
        }
        if (window.MobiAPI && window.MobiAPI.admin && window.MobiAPI.admin.updateOrderStatus) {
          await window.MobiAPI.admin.updateOrderStatus(order.id, newStatus, { carrier, trackingCode, note });
        }

        const statusLabel = STATUS_CONFIG[newStatus]?.label || newStatus;
        showToast(`✓ Đã cập nhật đơn #${order.id} sang trạng thái: "${statusLabel}"`);

        // Tải lại đơn hàng để cập nhật toàn bộ giao diện & animation timeline
        await loadOrder(order.id);
      } catch (err) {
        console.error("Error updating order:", err);
        showToast("⚠️ Có lỗi khi cập nhật đơn hàng: " + err.message);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Lưu cập nhật đơn hàng";
        }
      }
    }

    // Quick buttons
    const btnApprove = $("btn-quick-approve");
    if (btnApprove) {
      btnApprove.addEventListener("click", () => {
        handleExecuteUpdate("APPROVED", "Shop đã duyệt & hoàn tất kiểm định máy.");
      });
    }

    const btnShip = $("btn-quick-ship");
    if (btnShip) {
      btnShip.addEventListener("click", () => {
        handleExecuteUpdate("SHIPPING", "Đã xuất kho và bàn giao cho đơn vị vận chuyển.");
      });
    }

    const btnDeliver = $("btn-quick-deliver");
    if (btnDeliver) {
      btnDeliver.addEventListener("click", () => {
        handleExecuteUpdate("DELIVERED", "Đơn hàng đã được giao thành công tới khách hàng.");
      });
    }

    const btnCancel = $("btn-quick-cancel");
    if (btnCancel) {
      btnCancel.addEventListener("click", () => {
        if (confirm(`Bạn có chắc chắn muốn huỷ đơn hàng #${order.id} không?`)) {
          handleExecuteUpdate("CANCELLED", "Đơn hàng đã bị huỷ bởi người bán/quản trị viên.");
        }
      });
    }

    // Form submit
    if (form) {
      form.addEventListener("submit", event => {
        event.preventDefault();
        const nextStatus = statusSelect ? statusSelect.value : order.status;
        handleExecuteUpdate(nextStatus);
      });
    }
  }

  function renderShipping(order) {
    setText("ship-customer", order.shipping.customer);
    setText("ship-phone", order.shipping.phone);
    setText("ship-address", order.shipping.address);
    setText("ship-carrier", order.shipping.carrier);
    setText("ship-note", order.shipping.note);
  }

  function renderHistory(order) {
    const container = $("activity-log-list");
    if (!container) return;

    const fragment = document.createDocumentFragment();
    if (!order.history || order.history.length === 0) {
      fragment.append(createElement("div", "muted small", "Chưa có lịch sử hành trình."));
    } else {
      // Lọc bỏ các dòng trùng lặp (deduplicate) để nhật ký luôn sạch đẹp
      const cleanHistory = [];
      const seen = new Set();
      for (const log of order.history) {
        const timeKey = formatDate(log.occurredAt);
        const descSnippet = (log.description || "").trim().slice(0, 40);
        const dedupeKey = `${log.status || ""}|${log.title || ""}|${timeKey}|${descSnippet}`;
        if (!seen.has(dedupeKey)) {
          seen.add(dedupeKey);
          cleanHistory.push(log);
        }
      }

      cleanHistory.forEach((log, index) => {
        const item = createElement("div", `activity-log-item ${index > 0 ? "muted-log" : ""}`);
        const dot = createElement("span", "activity-log-dot");
        const content = createElement("div");
        const title = createElement("strong", "", log.title);
        const detail = createElement(
          "span",
          "",
          [formatDate(log.occurredAt), log.description].filter(Boolean).join(" — ")
        );
        content.append(title, detail);
        item.append(dot, content);
        fragment.append(item);
      });
    }

    container.replaceChildren(fragment);
  }

  function renderItems(order) {
    const container = $("track-items-list");
    if (!container) return;

    const fragment = document.createDocumentFragment();

    if (!order.items || order.items.length === 0) {
      fragment.append(createElement("div", "muted small", "Đơn hàng chưa có thông tin sản phẩm."));
    } else {
      for (const item of order.items) {
        const wrapper = createElement("div", "order-mini-item");
        const thumb = createElement("div", `item-thumb ${item.theme || ""}`.trim());

        const photoUrl = item.imageUrl || item.image || item.thumbnail_url;
        let hasValidImg = false;
        if (photoUrl) {
          const image = createElement("img");
          image.src = photoUrl;
          image.alt = item.name;
          image.loading = "lazy";
          image.referrerPolicy = "no-referrer";
          image.style.width = "100%";
          image.style.height = "100%";
          image.style.objectFit = "contain";
          image.addEventListener("error", () => {
            image.replaceWith(createPhoneSvgIcon());
          }, { once: true });
          thumb.append(image);
          hasValidImg = true;
        }
        if (!hasValidImg) {
          thumb.append(createPhoneSvgIcon());
        }

        const info = createElement("div", "mini-info");
        const name = createElement("strong", "", item.name);
        const variant = createElement("span", "", `${item.variant} × ${item.quantity}`);
        const price = createElement("div", "mini-price", formatMoney(item.price * item.quantity));

        info.append(name, variant);
        wrapper.append(thumb, info, price);
        fragment.append(wrapper);
      }
    }

    container.replaceChildren(fragment);

    setText("track-subtotal", formatMoney(order.summary.subtotal));
    setText("track-discount", `-${formatMoney(order.summary.discount)}`);
    setText(
      "track-shipping-fee",
      order.summary.shippingFee === 0 ? "Miễn phí" : formatMoney(order.summary.shippingFee)
    );
    setText("track-total", formatMoney(order.summary.total));
  }

  function renderTrackPage(rawOrder) {
    const order = typeof normalizeOrder === "function" ? normalizeOrder(rawOrder) : rawOrder;
    if (!order) {
      showMessage("Không tìm thấy đơn hàng.", "error");
      return;
    }

    hideMessage();
    renderHeader(order);
    renderTimeline(order);
    renderSellerPanel(order);
    renderShipping(order);
    renderHistory(order);
    renderItems(order);
  }

  // ---------- Load & Bind Events ----------

  async function loadOrder(id) {
    setLoading(true);
    try {
      let order = null;
      if (id) {
        order = await window.OrderService.getById(id);
      } else {
        order = await window.OrderService.getLatest();
      }

      const trackCard = document.querySelector(".track-header-card");
      const lowerGrid = document.querySelector(".track-lower-grid");

      // Nếu không có mã đơn hoặc không tìm thấy
      if (!order) {
        const user = typeof UserAPI !== 'undefined' ? UserAPI.getCurrent() : null;
        if (id) {
          showMessage(`Không tìm thấy mã đơn "${id}". Vui lòng kiểm tra lại mã đơn hàng chính xác.`, "error");
        } else if (user && user.role === 'buyer') {
          showMessage(`Xin chào ${user.name}! Bạn chưa có đơn hàng nào tại mobi. Hãy đặt mua điện thoại để theo dõi hành trình đơn tại đây.`, "info");
        } else {
          showMessage("Vui lòng nhập mã đơn hàng của bạn vào ô tra cứu bên trên để kiểm tra hành trình vận chuyển.", "info");
        }

        if (trackCard && !id) trackCard.style.display = "none";
        if (lowerGrid && !id) lowerGrid.style.display = "none";
        return;
      }

      // Đơn hợp lệ: hiển thị lại khung chi tiết
      if (trackCard) trackCard.style.display = "";
      if (lowerGrid) lowerGrid.style.display = "";

      // Làm sạch các bản ghi lịch sử trùng lặp trong cache cục bộ
      if (order && Array.isArray(order.history)) {
        const seen = new Set();
        order.history = order.history.filter(h => {
          const k = `${h.status}_${h.title}_${h.description}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });

        try {
          const rawOrders = JSON.parse(localStorage.getItem("orders") || "[]");
          const idx = rawOrders.findIndex(o => o.id === order.id);
          if (idx !== -1) {
            rawOrders[idx].history = order.history;
            localStorage.setItem("orders", JSON.stringify(rawOrders));
          }
        } catch {}
      }

      renderTrackPage(order);
    } catch (error) {
      console.error("Unable to load order:", error);
      const isForbidden = error.status === 403 || error.code === 'FORBIDDEN' || (error.message && error.message.includes('quyền'));
      const isUnauthorized = error.status === 401 || error.code === 'UNAUTHORIZED' || (error.message && error.message.includes('đăng nhập'));

      const trackCard = document.querySelector(".track-header-card");
      const lowerGrid = document.querySelector(".track-lower-grid");
      if (trackCard) trackCard.style.display = "none";
      if (lowerGrid) lowerGrid.style.display = "none";

      if (isForbidden) {
        showMessage(`🔒 BẢO MẬT ĐƠN HÀNG: Bạn không có quyền xem đơn hàng này vì đơn thuộc về tài khoản khách hàng khác. Vui lòng đăng nhập đúng tài khoản mua hàng hoặc tra cứu đơn của bạn tại <a href="profile.html" style="font-weight:700;text-decoration:underline">Hồ sơ cá nhân</a>.`, "error");
      } else if (isUnauthorized) {
        showMessage(`🔒 BẢO MẬT ĐƠN HÀNG: Đơn hàng này thuộc về tài khoản thành viên. Vui lòng <a href="login.html" style="font-weight:700;text-decoration:underline">Đăng nhập tài khoản</a> để theo dõi đơn hàng.`, "error");
      } else {
        showMessage(error.message || "Không thể tải đơn hàng. Vui lòng thử lại.", "error");
      }
    } finally {
      setLoading(false);
    }
  }

  function bindEvents() {
    const form = $("lookup-form");
    const input = $("lookup-input");

    if (form && input) {
      form.addEventListener("submit", async event => {
        event.preventDefault();
        const id = input.value.trim();
        if (!id) {
          showMessage("Vui lòng nhập mã đơn hàng cần tra cứu.", "error");
          input.focus();
          return;
        }
        const url = new URL(window.location.href);
        url.searchParams.set("id", id);
        window.history.pushState({}, "", url);
        await loadOrder(id);
      });
    }

    // Nút bấm thử nhanh các mã đơn mẫu
    document.querySelectorAll("[data-order-id]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.orderId;
        if (input) input.value = id;
        const url = new URL(window.location.href);
        url.searchParams.set("id", id);
        window.history.pushState({}, "", url);
        await loadOrder(id);
      });
    });

    window.addEventListener("popstate", () => {
      const params = new URLSearchParams(window.location.search);
      loadOrder(params.get("id"));
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (typeof syncGlobalAuthHeader === "function") {
      syncGlobalAuthHeader();
    }
    syncCartBadge();

    if (typeof UserAPI !== "undefined") {
      const u = UserAPI.getCurrent();
      if (u && u.name) {
        setText("header-user-name", u.name.split(" ").slice(-2).join(" "));
      }
    }

    bindEvents();
    const params = new URLSearchParams(window.location.search);
    loadOrder(params.get("id"));
  });
})();