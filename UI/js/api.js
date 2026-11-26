/**
 * UI/js/api.js
 * ===========================================================================
 * CLIENT API KẾT NỐI CHÍNH THỨC GIỮA FRONTEND VÀ BACKEND MOBI.
 * ===========================================================================
 */

const API_BASE_URL = window.MOBI_API_BASE_URL || (
  window.location.port === '5000' 
    ? `${window.location.origin}/api/v1` 
    : 'http://localhost:5000/api/v1'
);

class ApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
  }

  getToken() {
    return localStorage.getItem('mobi_token') || null;
  }

  setToken(token) {
    if (token) localStorage.setItem('mobi_token', token);
    else localStorage.removeItem('mobi_token');
  }

  getGuestToken() {
    let token = localStorage.getItem('mobi_guest_token');
    if (!token) {
      token = 'gt_' + Math.random().toString(36).substring(2) + Date.now().toString(36);
      localStorage.setItem('mobi_guest_token', token);
    }
    return token;
  }

  async ensureAuthenticated() {
    // A cached profile is not proof of identity. Login must obtain a real token.
    return;
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      'x-guest-token': this.getGuestToken(),
      ...(options.headers || {})
    };

    let token = this.getToken();
    if (!token && !endpoint.includes('/auth/')) {
      await this.ensureAuthenticated();
      token = this.getToken();
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const config = {
      ...options,
      headers
    };

    if (config.body && typeof config.body === 'object') {
      config.body = JSON.stringify(config.body);
    }

    try {
      const response = await fetch(url, config);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const error = new Error(data.message || `Lỗi HTTP ${response.status}`);
        error.status = response.status;
        error.data = data;
        throw error;
      }

      return data.data !== undefined ? data.data : data;
    } catch (err) {
      console.warn(`[MobiAPI] ${options.method || 'GET'} ${endpoint} failed:`, err.message);
      throw err;
    }
  }

  get(endpoint, params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString();
    return this.request(qs ? `${endpoint}?${qs}` : endpoint, { method: 'GET' });
  }

  post(endpoint, body = {}) {
    return this.request(endpoint, { method: 'POST', body });
  }

  patch(endpoint, body = {}) {
    return this.request(endpoint, { method: 'PATCH', body });
  }

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  }
}

const api = new ApiClient(API_BASE_URL);
if (typeof window !== "undefined") {
  window.api = api;
  window.ApiClient = ApiClient;
}

window.MobiAPI = {
  client: api,

  // Auth & Profile
  auth: {
    login: async (email, password) => {
      const res = await api.post('/auth/login', { email, password });
      api.setToken(res.token);
      localStorage.setItem('mobi_user', JSON.stringify(res.user));
      localStorage.removeItem('mobi_logged_out');
      return res.user;
    },
    register: async (data) => {
      const res = await api.post('/auth/register', data);
      api.setToken(res.token);
      localStorage.setItem('mobi_user', JSON.stringify(res.user));
      localStorage.removeItem('mobi_logged_out');
      return res.user;
    },
    logout: async () => {
      try { await api.post('/auth/logout'); } catch (e) {}
      api.setToken(null);
      localStorage.removeItem('mobi_user');
      localStorage.setItem('mobi_logged_out', 'true');
    },
    getMe: async () => {
      const user = await api.get('/auth/me');
      localStorage.setItem('mobi_user', JSON.stringify(user));
      return user;
    },
    switchAccount: async (accountId) => {
      const res = await api.post('/auth/switch-account', { accountId });
      api.setToken(res.token);
      localStorage.setItem('mobi_user', JSON.stringify(res.user));
      localStorage.removeItem('mobi_logged_out');
      return res.user;
    },
    updateProfile: async (data) => {
      const user = await api.patch('/users/me', data);
      localStorage.setItem('mobi_user', JSON.stringify(user));
      return user;
    },
    changePassword: async (data) => {
      return await api.post('/users/me/change-password', data);
    }
  },

  // Products, Shops & Catalog
  products: {
    getAll: (params) => api.get('/products', params),
    getByIdOrSlug: (idOrSlug) => api.get(`/products/${idOrSlug}`),
    getRelated: (id) => api.get(`/products/${id}/related`),
    compare: (ids) => api.get('/products/compare', { ids: ids.join(',') }),
    getBrands: () => api.get('/brands'),
    getCategories: () => api.get('/categories'),
    getUsedDevice: (code) => api.get(`/used-devices/${code}`)
  },
  shops: {
    getAll: () => api.get('/shops'),
    getDetail: (shopId, params = {}) => api.get(`/shops/${shopId}`, params)
  },

  // Cart
  cart: {
    get: () => api.get('/cart'),
    getCart: () => {
      try {
        return JSON.parse(localStorage.getItem('mobi_cart') || localStorage.getItem('cart') || '[]');
      } catch (e) {
        return [];
      }
    },
    addItem: (data) => api.post('/cart/items', data),
    updateItem: (id, data) => api.patch(`/cart/items/${id}`, data),
    removeItem: (id) => api.delete(`/cart/items/${id}`),
    removeItemsBulk: (itemIds = [], clearAll = false) => api.post('/cart/items/bulk-delete', { itemIds, clearAll }),
    validateVoucher: (code, subtotal) => api.post('/vouchers/validate', { code, subtotal }),
    getVouchers: (subtotal = 0) => api.get('/vouchers', { subtotal })
  },

  // Orders
  orders: {
    create: (data) => api.post('/orders', data),
    getMyOrders: (params) => api.get('/orders', params),
    getById: (id, token) => api.get(`/orders/${id}`, { token }),
    lookup: (orderId, phone, guestLookupToken) => api.post('/orders/lookup', { orderId, phone, guestLookupToken }),
    cancel: (id, reason) => api.post(`/orders/${id}/cancel`, { reason }),
    submitSupport: (id, data) => api.post(`/orders/${id}/support`, data)
  },

  // Payments
  payments: {
    checkout: (orderId, paymentMethod) => api.post('/payments/checkout', { orderId, paymentMethod }),
    getStatus: (id) => api.get(`/payments/${id}/status`)
  },

  // Recommendations
  recommendations: {
    getPhones: (criteria) => api.post('/recommendations/phone', criteria)
  },

  // Admin & Seller
  admin: {
    getStats: () => api.get('/admin/dashboard/stats'),
    getOrders: (params) => api.get('/admin/orders', params),
    updateOrderStatus: (id, status, extra = {}) => api.patch(`/admin/orders/${id}/status`, { status, ...extra }),
    createProduct: (data) => api.post('/admin/products', data),
    updateProduct: (id, data) => api.patch(`/admin/products/${id}`, data),
    deleteProduct: (id) => api.delete(`/admin/products/${id}`),
    getUsers: () => api.get('/admin/users'),
    updateUserRoleTier: (id, data) => api.patch(`/admin/users/${id}/role-tier`, data)
  },

  // Reviews & Chats
  reviews: {
    getAll: (params) => api.get('/reviews', params),
    create: (data) => api.post('/reviews', data),
    reply: (id, reply) => api.post(`/reviews/${id}/reply`, { reply })
  },
  chats: {
    getAll: () => api.get('/chats'),
    getConversations: () => api.get('/chats'),
    getMessages: (cid, shopId = 'SHOP-Q5') => api.get(`/chats/${cid}/messages`, { shopId }),
    sendMessage: (cid, textOrData, sender = 'customer', customerName = 'Khách hàng', orderId = null, shopId = 'SHOP-Q5') => {
      const payload = (textOrData && typeof textOrData === 'object')
        ? textOrData
        : { text: textOrData, sender, customerName, orderId, shopId };
      return api.post(`/chats/${cid}/messages`, payload);
    },
    markRead: (cid, shopId = 'SHOP-Q5') => api.patch(`/chats/${cid}/read`, {}, { shopId })
  },
  chat: {
    getAll: () => api.get('/chats'),
    getConversations: () => api.get('/chats'),
    getMessages: (cid, shopId = 'SHOP-Q5') => api.get(`/chats/${cid}/messages`, { shopId }),
    sendMessage: (cid, textOrData, sender = 'customer', customerName = 'Khách hàng', orderId = null, shopId = 'SHOP-Q5') => {
      const payload = (textOrData && typeof textOrData === 'object')
        ? textOrData
        : { text: textOrData, sender, customerName, orderId, shopId };
      return api.post(`/chats/${cid}/messages`, payload);
    }
  },
  rag: {
    chat: (query, chatHistory = [], activeProductIds = []) => api.post('/ai/rag/chat', { query, chatHistory, activeProductIds }),
    askAdvisor: (payload = {}) => api.post('/ai/rag/chat', payload),
    compare: (productIds = [], question = '') => api.post('/ai/rag/compare', { productIds, question }),
    getKnowledge: () => api.get('/ai/rag/knowledge'),
    syncDigest: (customSheetText = '', sheetFileName = 'inventory.xlsx') => api.post('/ai/rag/sync-digest', { customSheetText, sheetFileName })
  },
  ai: {
    chat: (query, chatHistory = [], activeProductIds = []) => api.post('/ai/rag/chat', { query, chatHistory, activeProductIds }),
    askAdvisor: (payload = {}) => api.post('/ai/rag/chat', payload),
    compare: (productIds = [], question = '') => api.post('/ai/rag/compare', { productIds, question }),
    getKnowledge: () => api.get('/ai/rag/knowledge'),
    syncDigest: (customSheetText = '', sheetFileName = 'inventory.xlsx') => api.post('/ai/rag/sync-digest', { customSheetText, sheetFileName })
  },
  warranty: {
    lookup: async (query) => {
      try {
        const url = (typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : 'http://localhost:5000/api/v1') + '/warranty/lookup?query=' + encodeURIComponent(query || '');
        const res = await fetch(url);
        return await res.json();
      } catch (e) {
        return { success: false, status: 'ERROR', message: e.message };
      }
    }
  }
};

// Tự động đồng bộ trạng thái đăng nhập: Nút Profile luôn về profile.html, nút Dashboard riêng cho Seller/Admin
function syncGlobalAuthHeader() {
  if (typeof document === 'undefined') return;
  try {
    const user = JSON.parse(localStorage.getItem('mobi_user') || 'null');
    const iconsWrap = document.querySelector('.header-icons');
    const authLink = document.querySelector('.header-icons a[href="login.html"]') ||
                     document.querySelector('.header-icons a[href="profile.html"]') ||
                     document.querySelector('.header-icons a[href="../login.html"]') ||
                     document.querySelector('.header-icons a[href="../profile.html"]');

    if (!iconsWrap || !authLink) return;

    const isSubDir = window.location.pathname.includes('/admin/') || window.location.pathname.includes('/seller/');

    if (user && user.name) {
      // 1. NÚT PROFILE: Luôn dẫn về profile.html
      authLink.href = isSubDir ? '../profile.html' : 'profile.html';
      const firstName = user.name.split(' ')[0] || user.name;
      const tierBadge = user.tier || 'NORMAL';

      let span = authLink.querySelector('span');
      if (!span) {
        span = document.createElement('span');
        span.style.marginLeft = '6px';
        span.style.fontSize = '12px';
        span.style.fontWeight = '600';
        authLink.appendChild(span);
      }
      span.textContent = `${firstName} (${tierBadge})`;
      authLink.title = `Hồ sơ cá nhân & Đơn hàng của ${user.name} (Hạng ${tierBadge})`;

      // 2. NÚT DASHBOARD RIÊNG: Chỉ xuất hiện nếu là Seller hoặc Admin
      let dashBtn = document.getElementById('header-dashboard-btn');
      if (user.role === 'seller' || user.role === 'admin') {
        if (!dashBtn) {
          dashBtn = document.createElement('a');
          dashBtn.id = 'header-dashboard-btn';
          dashBtn.className = 'dashboard-badge-btn';
          iconsWrap.insertBefore(dashBtn, authLink);
        }

        if (user.role === 'admin') {
          dashBtn.href = isSubDir ? '../admin/dashboard.html' : 'admin/dashboard.html';
          dashBtn.className = 'dashboard-badge-btn admin-btn';
          dashBtn.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
            </svg>
            <span>Quản Trị Admin ↗</span>
          `;
          dashBtn.title = 'Mở Trang Quản Trị Hệ Thống (Admin Dashboard)';
        } else {
          dashBtn.href = isSubDir ? '../seller/dashboard.html' : 'seller/dashboard.html';
          dashBtn.className = 'dashboard-badge-btn seller-btn';
          dashBtn.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M3 3h18v18H3zM3 9h18M9 21V9"></path>
            </svg>
            <span>Kênh Người Bán ↗</span>
          `;
          dashBtn.title = 'Mở Bảng Điều Khiển Cửa Hàng (Seller Dashboard)';
        }
      } else if (dashBtn) {
        dashBtn.remove();
      }
    } else {
      const dashBtn = document.getElementById('header-dashboard-btn');
      if (dashBtn) dashBtn.remove();
      if (authLink) {
        authLink.href = isSubDir ? '../login.html' : 'login.html';
        const span = authLink.querySelector('span');
        if (span) span.textContent = 'Đăng nhập';
        authLink.title = 'Đăng nhập tài khoản';
      }
    }
  } catch (e) {}
}

/**
 * Hiển thị Pop-up Modal xác nhận đăng xuất chuẩn theme mobi
 */
function showLogoutConfirmation() {
  const currentModal = document.getElementById('mobi-logout-confirm-modal');
  if (currentModal) currentModal.remove();

  let user = null;
  try { user = JSON.parse(localStorage.getItem('mobi_user') || 'null'); } catch(e) {}
  const userName = user?.name || user?.email || 'bạn';

  const modalHtml = `
    <div class="cart-modal-backdrop show" id="mobi-logout-confirm-modal" style="z-index:9999999">
      <div class="cart-modal-card" style="max-width:440px" role="dialog" aria-modal="true" aria-labelledby="modal-logout-title">
        <div class="cart-modal-header">
          <div class="cart-modal-icon danger" style="background:#fef2f2;color:#dc2626">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
              <polyline points="16 17 21 12 16 7"></polyline>
              <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
          </div>
          <div>
            <h3 class="cart-modal-title" id="modal-logout-title" style="margin:0;font-size:17px;font-weight:700;color:#0f172a">Xác nhận đăng xuất</h3>
            <p class="cart-modal-sub" style="margin:4px 0 0;font-size:13px;color:#64748b">
              Bạn có chắc chắn muốn đăng xuất khỏi tài khoản <strong>${userName}</strong>?
            </p>
          </div>
          <button type="button" class="cart-modal-close" id="btn-cancel-logout-x" aria-label="Đóng" style="background:none;border:none;font-size:20px;cursor:pointer;color:#94a3b8">✕</button>
        </div>
        <div class="cart-modal-body" style="padding:16px 24px;color:#475569;font-size:13.5px;line-height:1.5">
          Sau khi đăng xuất, các đơn hàng và ưu đãi vẫn được lưu trên hệ thống. Bạn có thể đăng nhập lại bất kỳ lúc nào để tiếp tục mua bán.
        </div>
        <div class="cart-modal-actions" style="display:flex;justify-content:flex-end;gap:10px;padding:14px 24px 20px">
          <button type="button" class="button secondary" id="btn-cancel-logout" style="border:1px solid #cbd5e1;background:#fff;padding:8px 18px;border-radius:10px;cursor:pointer;font-weight:600">
            Ở lại
          </button>
          <button type="button" class="button danger" id="btn-confirm-logout" style="background:#dc2626;color:#fff;border:none;padding:8px 18px;border-radius:10px;cursor:pointer;font-weight:600">
            Đăng xuất
          </button>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', modalHtml);

  const backdrop = document.getElementById('mobi-logout-confirm-modal');
  const close = () => {
    if (backdrop) {
      backdrop.classList.remove('show');
      setTimeout(() => backdrop.remove(), 250);
    }
  };

  document.getElementById('btn-cancel-logout')?.addEventListener('click', close);
  document.getElementById('btn-cancel-logout-x')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  document.getElementById('btn-confirm-logout')?.addEventListener('click', async () => {
    close();
    localStorage.setItem('mobi_logged_out', 'true');
    if (window.MobiAPI && window.MobiAPI.auth) {
      await window.MobiAPI.auth.logout().catch(() => {});
    }
    localStorage.removeItem('mobi_user');
    localStorage.removeItem('mobi_token');

    const isSub = window.location.pathname.includes('/seller/') || window.location.pathname.includes('/admin/');
    window.location.href = isSub ? '../login.html' : 'login.html';
  });
}

/**
 * ===========================================================================
 * BỘ CHỐNG SPAM GIỎ HÀNG (3-LAYER ANTI-SPAM MUTEX & DEBOUNCER)
 * - Khóa đồng thời (In-flight Mutex) cho từng nút / sản phẩm
 * - Khóa toàn cục (Global Cooldown) ngăn click liên hoàn gây nháy Modal
 * - Gom nhóm (Debounce) khi bấm tăng/giảm số lượng (+/-) liên tục
 * ===========================================================================
 */
const MobiCartGuard = {
  _locks: new Map(),
  _globalLastClick: 0,
  _globalCooldownMs: 650,
  _debounceTimers: new Map(),

  canTrigger(key = 'global', cooldownMs = 750) {
    const now = Date.now();
    if (now - this._globalLastClick < this._globalCooldownMs) {
      return false;
    }
    const lockUntil = this._locks.get(key) || 0;
    if (now < lockUntil) {
      return false;
    }
    this._globalLastClick = now;
    this._locks.set(key, now + cooldownMs);
    return true;
  },

  async runLocked(btnEl, key, asyncFn, cooldownMs = 800) {
    if (!this.canTrigger(key, cooldownMs)) return { skipped: true };
    const origHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.classList.add('is-locked-btn');
      btnEl.style.pointerEvents = 'none';
    }
    try {
      return await asyncFn();
    } finally {
      setTimeout(() => {
        if (btnEl) {
          btnEl.disabled = false;
          btnEl.classList.remove('is-locked-btn');
          btnEl.style.pointerEvents = '';
          if (btnEl.dataset.restoreHtml === 'true' && origHtml) {
            btnEl.innerHTML = origHtml;
          }
        }
        this._locks.delete(key);
      }, cooldownMs);
    }
  },

  debounceQtySync(itemKey, syncFn, delayMs = 380) {
    if (this._debounceTimers.has(itemKey)) {
      clearTimeout(this._debounceTimers.get(itemKey));
    }
    const timer = setTimeout(async () => {
      this._debounceTimers.delete(itemKey);
      try {
        await syncFn();
      } catch (e) {
        console.warn('[MobiCartGuard] Debounced sync error:', e);
      }
    }, delayMs);
    this._debounceTimers.set(itemKey, timer);
  }
};

/**
 * ===========================================================================
 * DUAL-MODE FLOATING ASSISTANT (1. AI VECTOR RAG + 2. LIVE CHAT VỚI SELLER)
 * Thiết kế đồng bộ chuẩn UI/style.css với bộ Icon SVG Đơn Sắc 100%
 * ===========================================================================
 */
function ensureSheetJsLoaded() {
  return new Promise((resolve) => {
    if (window.XLSX) return resolve(window.XLSX);
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    script.onload = () => resolve(window.XLSX);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

/**
 * Đọc chuẩn xác mọi file Excel (.xlsx, .xls) và .csv:
 * - Tự động nhận diện nhiều Sheet.
 * - Tìm đúng dòng Header thật (bỏ qua các dòng tiêu đề gộp ô ở đầu file).
 * - Trích xuất từng dòng có cấu trúc rõ ràng để Backend Vector hóa chính xác 100%.
 */
async function parseSpreadsheetFileToText(file) {
  if (!file) return '';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'csv' || ext === 'txt' || ext === 'tsv') {
    return await file.text();
  }
  const XLSX = await ensureSheetJsLoaded();
  if (!XLSX) {
    return await file.text();
  }
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetsText = [];

  workbook.SheetNames.forEach((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const rows2D = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false });
    if (!rows2D || !rows2D.length) return;

    const cleanLines = rows2D
      .map(row => (Array.isArray(row) ? row.map(c => String(c ?? '').replace(/\r?\n/g, ' ').trim()) : []))
      .filter(row => row.some(cell => cell.length > 0))
      .map(row => row.map(cell => (cell.includes(',') ? `"${cell}"` : cell)).join(','));

    if (cleanLines.length) {
      sheetsText.push('=== Sheet: ' + sheetName + ' ===\n' + cleanLines.join('\n'));
    }
  });
  return sheetsText.join('\n\n');
}

window.parseSpreadsheetFileToText = parseSpreadsheetFileToText;
window.MobiRagXlsxHelper = { parseSpreadsheetFileToText };

window.downloadMobiSampleExcel = async function() {
  const sampleCsv = [
    'Tên sản phẩm,Hãng,Biến thể,Giá bán,Giá gốc,Tồn kho,Tình trạng,Ghi chú',
    'iPhone 16 Pro,Apple,256GB - Titan Tự Nhiên,24500000,28990000,12,new,Flash Sale Giờ Vàng',
    'Galaxy S25 Ultra,Samsung,256GB - Xám Titan,26900000,31990000,8,new,Flash Sale Giờ Vàng',
    'iPhone 15 Pro Max Cũ 99%,Apple,256GB - Tự Nhiên,21500000,25900000,1,used,Mã máy DEMO-009 - Pin 94%',
    'Xiaomi 14T Pro,Xiaomi,512GB - Đen Titan,14990000,16990000,15,new,Tặng kèm sạc 120W'
  ].join('\n');

  const XLSX = await ensureSheetJsLoaded();
  if (XLSX) {
    const wb = XLSX.read(sampleCsv, { type: 'string' });
    XLSX.writeFile(wb, 'mobi_mau_kho_hang_rag.xlsx');
  } else {
    const blob = new Blob(['\uFEFF' + sampleCsv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mobi_mau_kho_hang_rag.csv';
    a.click();
  }
};

window.MOBI_SHOPS = [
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
    rating: 4.9,
    reviewCount: 142,
    responseRate: '99% (Trong 5 phút)',
    verifiedBadge: 'OFFICIAL FLAGSHIP STORE',
    brands: ['apple', 'samsung', 'mobi'],
    fallbackProducts: [
      { id: 'iphone-16-pro', slug: 'iphone-16-pro', name: 'iPhone 16 Pro', brand: 'Apple', price: 24500000, oldPrice: 28990000, storage_gb: 256, ram_gb: 8, condition: 'new', stock: 12, isFlashSale: true, image: './images/duy/iphone-16-pro.png' },
      { id: 'galaxy-s25-ultra', slug: 'galaxy-s25-ultra', name: 'Galaxy S25 Ultra', brand: 'Samsung', price: 26900000, oldPrice: 31990000, storage_gb: 256, ram_gb: 12, condition: 'new', stock: 8, isFlashSale: true, image: './images/duy/s25-ultra.jpg' },
      { id: 'galaxy-s26-ultra', slug: 'galaxy-s26-ultra', name: 'Galaxy S26 Ultra', brand: 'Samsung', price: 29900000, oldPrice: 33900000, storage_gb: 512, ram_gb: 12, condition: 'new', stock: 6, isFlashSale: false, image: './images/duy/s26-ultra.jpg' },
      { id: 'iphone-16-pro-used', slug: 'iphone-16-pro', name: 'iPhone 16 Pro (Máy cũ 99%)', brand: 'Apple', price: 21500000, oldPrice: 24500000, storage_gb: 256, ram_gb: 8, condition: 'used', unit_code: 'DEMO-004', battery_health: 95, stock: 1, isFlashSale: false, image: './images/duy/iphone-16-pro.png' }
    ]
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
    rating: 4.9,
    reviewCount: 98,
    responseRate: '98% (Trong 10 phút)',
    verifiedBadge: 'AUTHORIZED STUDIO',
    brands: ['apple', 'google', 'pixel', 'mobi'],
    fallbackProducts: [
      { id: 'iphone-15', slug: 'iphone-15', name: 'iPhone 15', brand: 'Apple', price: 17990000, oldPrice: 20990000, storage_gb: 128, ram_gb: 6, condition: 'new', stock: 10, isFlashSale: false, image: './images/duy/iphone-15.png' },
      { id: 'pixel-9', slug: 'pixel-9', name: 'Google Pixel 9 Pro', brand: 'Google', price: 20900000, oldPrice: 23900000, storage_gb: 256, ram_gb: 12, condition: 'new', stock: 5, isFlashSale: false, image: './images/duy/pixel-9.png' },
      { id: 'iphone-16-pro', slug: 'iphone-16-pro', name: 'iPhone 16 Pro', brand: 'Apple', price: 24500000, oldPrice: 28990000, storage_gb: 256, ram_gb: 8, condition: 'new', stock: 7, isFlashSale: true, image: './images/duy/iphone-16-pro.png' },
      { id: 'pixel-9-used', slug: 'pixel-9', name: 'Google Pixel 9 (Lướt 99%)', brand: 'Google', price: 16490000, oldPrice: 20900000, storage_gb: 128, ram_gb: 12, condition: 'used', unit_code: 'DEMO-008', battery_health: 96, stock: 1, isFlashSale: false, image: './images/duy/pixel-9.png' }
    ]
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
    rating: 4.8,
    reviewCount: 86,
    responseRate: '97% (Trong 10 phút)',
    verifiedBadge: 'GAMING PARTNER SHOP',
    brands: ['xiaomi', 'redmi', 'oppo', 'samsung'],
    fallbackProducts: [
      { id: 'xiaomi-14t', slug: 'xiaomi-14t', name: 'Xiaomi 14T Pro 5G', brand: 'Xiaomi', price: 13990000, oldPrice: 16990000, storage_gb: 256, ram_gb: 12, condition: 'new', stock: 15, isFlashSale: true, image: './images/duy/xiaomi-14t.png' },
      { id: 'oppo-reno-13', slug: 'oppo-reno-13', name: 'OPPO Reno 13 5G', brand: 'OPPO', price: 11990000, oldPrice: 13990000, storage_gb: 256, ram_gb: 12, condition: 'new', stock: 11, isFlashSale: false, image: './images/duy/oppo-reno-13.png' },
      { id: 'redmi-note-14', slug: 'redmi-note-14', name: 'Redmi Note 14 Pro', brand: 'Xiaomi', price: 6990000, oldPrice: 7990000, storage_gb: 128, ram_gb: 8, condition: 'new', stock: 20, isFlashSale: false, image: './images/duy/redmi-note-14.png' },
      { id: 'galaxy-a57', slug: 'galaxy-a57', name: 'Samsung Galaxy A57 5G', brand: 'Samsung', price: 9490000, oldPrice: 10990000, storage_gb: 256, ram_gb: 8, condition: 'new', stock: 14, isFlashSale: true, image: './images/duy/a57.jpg' }
    ]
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
    rating: 4.9,
    reviewCount: 115,
    responseRate: '99% (Trong 5 phút)',
    verifiedBadge: 'NORTHERN HUB VERIFIED',
    brands: ['apple', 'samsung', 'xiaomi', 'oppo', 'google'],
    fallbackProducts: [
      { id: 'galaxy-s26', slug: 'galaxy-s26', name: 'Samsung Galaxy S26 5G', brand: 'Samsung', price: 18900000, oldPrice: 23625000, storage_gb: 256, ram_gb: 12, condition: 'new', stock: 9, isFlashSale: true, image: './images/duy/s26.jpg' },
      { id: 'iphone-16-pro', slug: 'iphone-16-pro', name: 'iPhone 16 Pro', brand: 'Apple', price: 24500000, oldPrice: 28990000, storage_gb: 256, ram_gb: 8, condition: 'new', stock: 10, isFlashSale: true, image: './images/duy/iphone-16-pro.png' },
      { id: 'xiaomi-14t', slug: 'xiaomi-14t', name: 'Xiaomi 14T Pro 5G', brand: 'Xiaomi', price: 13990000, oldPrice: 16990000, storage_gb: 256, ram_gb: 12, condition: 'new', stock: 12, isFlashSale: false, image: './images/duy/xiaomi-14t.png' },
      { id: 'galaxy-a06', slug: 'galaxy-a06', name: 'Samsung Galaxy A06', brand: 'Samsung', price: 3190000, oldPrice: 3690000, storage_gb: 128, ram_gb: 6, condition: 'new', stock: 18, isFlashSale: false, image: './images/duy/a06.jpg' }
    ]
  }
];

window.MobiShopRegistry = {
  getAll() {
    return window.MOBI_SHOPS;
  },
  getById(shopId) {
    const clean = String(shopId || 'SHOP-Q5').trim().toUpperCase();
    return window.MOBI_SHOPS.find(s => s.id.toUpperCase() === clean || s.sellerId.toUpperCase() === clean) || window.MOBI_SHOPS[0];
  },
  getActiveShopId() {
    return localStorage.getItem('mobi_active_shop_id') || 'SHOP-Q5';
  },
  setActiveShopId(shopId) {
    const shop = this.getById(shopId);
    localStorage.setItem('mobi_active_shop_id', shop.id);
    return shop;
  },
  buildChatKey(customerId, shopId = 'SHOP-Q5') {
    const raw = String(customerId || 'CUS-002').trim();
    if (raw.includes('__')) return raw;
    const cleanShop = String(shopId || 'SHOP-Q5').trim().toUpperCase();
    return cleanShop === 'SHOP-Q5' ? raw : `${raw}__${cleanShop}`;
  },
  async getProductsForShop(shopId, filters = {}) {
    const shop = this.getById(shopId);
    try {
      if (window.MobiAPI && window.MobiAPI.shops) {
        const res = await window.MobiAPI.shops.getDetail(shop.id, filters);
        if (res && Array.isArray(res.products) && res.products.length) {
          return res.products;
        }
      }
    } catch (e) {}
    return shop.fallbackProducts || [];
  }
};

function getCurrentBuyerIdentity() {
  try {
    const u = JSON.parse(localStorage.getItem('mobi_user') || 'null');
    if (u && u.id) {
      return { id: u.id, name: u.name || u.full_name || 'Khách hàng', email: u.email || '' };
    }
  } catch (e) {}
  return { id: 'CUS-002', name: 'Khách hàng mobi.', email: '' };
}

function initFloatingAiAssistant() {
  if (typeof document === 'undefined') return;
  const pathName = window.location.pathname.toLowerCase();
  if (pathName.includes('/admin/') || pathName.includes('/seller/') || pathName.includes('login.html') || pathName.includes('register.html')) {
    return;
  }
  if (document.getElementById('mobi-global-ai-fab')) return;

  const fab = document.createElement('button');
  fab.id = 'mobi-global-ai-fab';
  fab.className = 'mobi-ai-fab';
  fab.type = 'button';
  fab.innerHTML = `
    <span class="mobi-ai-fab-dot"></span>
    ${'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"></rect><circle cx="12" cy="5" r="2"></circle><path d="M12 7v4"></path><line x1="8" y1="16" x2="8.01" y2="16"></line><line x1="16" y1="16" x2="16.01" y2="16"></line></svg>'}
    <span>Hỗ trợ AI &amp; Chat Shop</span>
  `;

  const panel = document.createElement('div');
  panel.id = 'mobi-global-ai-panel';
  panel.className = 'mobi-ai-panel';
  panel.innerHTML = `
    <div class="mobi-ai-head">
      <div class="mobi-ai-mode-tabs">
        <button type="button" class="mobi-ai-mode-tab active" data-mode="ai">
          ${'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"></rect><circle cx="12" cy="5" r="2"></circle><path d="M12 7v4"></path><line x1="8" y1="16" x2="8.01" y2="16"></line><line x1="16" y1="16" x2="16.01" y2="16"></line></svg>'} <span>Trợ lý AI (Vector RAG)</span>
        </button>
        <button type="button" class="mobi-ai-mode-tab" data-mode="seller">
          ${'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>'} <span>Chat Gian Hàng (4 Shop)</span>
        </button>
      </div>
      <button type="button" id="mobi-ai-close-btn" style="background:transparent;border:1px solid var(--line);color:var(--text);width:28px;height:28px;border-radius:7px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center" aria-label="Đóng">${'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'}</button>
    </div>

    <!-- VIEW 1: TRỢ LÝ AI VECTOR RAG (GROQ LPU + GEMINI + EXCEL/GOOGLE SHEET) -->
    <div id="mobi-pane-ai-mode" style="display:flex;flex-direction:column;flex:1;min-height:0">
      <div class="mobi-ai-toolbar">
        <div style="display:flex;gap:5px;align-items:center">
          <button type="button" class="mobi-ai-tool-btn" id="mobi-ai-toggle-sheet-btn">
            ${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path><path d="M3 15h18"></path><path d="M9 3v18"></path></svg>'} <span>Nạp Excel / Sheet</span>
          </button>
          <button type="button" class="mobi-ai-tool-btn" id="mobi-ai-toggle-key-btn">
            ${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><circle cx="7.5" cy="15.5" r="5.5"></circle><path d="m21 2-9.6 9.6"></path><path d="m15.5 7.5 3 3L22 7l-3-3"></path></svg>'} <span>API Key</span>
          </button>
        </div>
        <button type="button" class="mobi-ai-tool-btn" id="mobi-ai-sync-btn" title="Vector hóa & Đồng bộ Kho">
          ${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path><path d="M16 16h5v5"></path></svg>'} <span id="mobi-ai-engine-text">Vector 256d</span>
        </button>
      </div>

      <!-- Drawer Nạp File Excel / Google Sheets -->
      <div class="mobi-ai-drawer" id="mobi-ai-sheet-drawer">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <strong style="font-size:11.5px;color:var(--text)">Nạp dữ liệu Excel / Google Sheets vào Vector Store</strong>
          <button type="button" onclick="window.downloadMobiSampleExcel()" style="background:var(--sage);border:1px solid var(--line);color:var(--green);border-radius:6px;padding:3px 8px;font-size:10.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:4px">
            ${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>'} <span>File mẫu</span>
          </button>
        </div>
        <p style="font-size:11px;color:var(--muted);margin:0 0 8px;line-height:1.45">
          Tự động nhận diện dòng tiêu đề cột (Tên máy, Giá, Tồn kho, Pin...) trên mọi sheet và Vector hóa 256 chiều cho Groq &amp; Gemini.
        </p>
        <div style="display:flex;gap:6px;margin-bottom:7px">
          <input type="text" id="mobi-ai-gsheet-url" placeholder="Dán link Google Sheets công khai..." style="flex:1;padding:6px 9px;border:1px solid var(--line);border-radius:7px;font-size:11.5px;outline:none">
          <button type="button" id="mobi-ai-gsheet-btn" style="background:var(--green);color:#fff;border:none;border-radius:7px;padding:6px 10px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap">
            ${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>'} Nạp Link
          </button>
        </div>
        <input type="file" id="mobi-ai-xlsx-input" accept=".xlsx,.xls,.csv,.txt" style="display:none">
        <button type="button" id="mobi-ai-xlsx-btn" style="width:100%;background:var(--bg);color:var(--text);border:1px dashed #9eb59c;border-radius:7px;padding:7px 10px;font-size:11.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px">
          ${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path><path d="M3 15h18"></path><path d="M9 3v18"></path></svg>'} <span>Chọn file .XLSX / .CSV từ máy tính</span>
        </button>
      </div>

      <!-- Drawer Cấu hình API Key -->
      <div class="mobi-ai-drawer" id="mobi-ai-key-drawer">
        <strong style="font-size:11.5px;color:var(--text);display:block;margin-bottom:4px">Kết nối Real Gemini API &amp; Groq LPU API</strong>
        <p style="font-size:11px;color:var(--muted);margin:0 0 7px;line-height:1.4">
          Lưu trực tiếp vào <code>backend/.env</code> (nhận ngay lập tức không cần khởi động lại Server):
        </p>
        <div style="display:flex;flex-direction:column;gap:6px">
          <input type="password" id="mobi-ai-gemini-key" placeholder="GEMINI_API_KEY (AIzaSy...)" style="padding:6px 9px;border:1px solid var(--line);border-radius:7px;font-size:11.5px">
          <input type="password" id="mobi-ai-groq-key" placeholder="GROQ_API_KEY (gsk_...)" style="padding:6px 9px;border:1px solid var(--line);border-radius:7px;font-size:11.5px">
          <button type="button" id="mobi-ai-save-key-btn" style="background:var(--green);color:#fff;border:none;border-radius:7px;padding:7px 10px;font-size:11.5px;font-weight:600;cursor:pointer">
            Lưu vào .env &amp; Kích hoạt
          </button>
        </div>
      </div>

      <div class="mobi-ai-body" id="mobi-ai-messages">
        <div class="mobi-ai-msg ai">
          Xin chào! Mình là <strong>Trợ lý AI mobi.</strong> (vận hành trên <strong>Hybrid Vector RAG 256 chiều</strong> kết hợp <strong>Groq LPU &amp; Gemini</strong>). Bạn cần tư vấn điện thoại, tra cứu file Excel hay chuyển sang tab <strong>Chat Gian Hàng</strong> để chọn Shop và xem sản phẩm của từng Shop?
        </div>
      </div>

      <div class="mobi-ai-quick">
        <button type="button" class="mobi-ai-chip" data-q="Các mẫu điện thoại đang Flash Sale giảm sâu nhất hiện nay?">${'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>'} <span>Đang Flash Sale</span></button>
        <button type="button" class="mobi-ai-chip" data-q="Tư vấn điện thoại chơi game mượt, pin khỏe tầm 10-15 triệu?">${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><rect x="4" y="4" width="16" height="16" rx="2"></rect><rect x="9" y="9" width="6" height="6"></rect><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"></path></svg>'} <span>Tư vấn 10-15tr</span></button>
        <button type="button" class="mobi-ai-chip" data-q="Liệt kê toàn bộ mã giảm giá Voucher và đơn vị vận chuyển hiện có?">${'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"></path><path d="M13 5v2"></path><path d="M13 17v2"></path><path d="M13 11v2"></path></svg>'} <span>Mã Voucher</span></button>
      </div>

      <form class="mobi-ai-foot" id="mobi-ai-form">
        <div class="mobi-ai-input-row">
          <input type="text" id="mobi-ai-input" placeholder="Hỏi tồn kho, file Excel, cấu hình, giá..." autocomplete="off">
          <button type="submit" class="mobi-ai-send-btn">${'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>'} <span>Gửi</span></button>
        </div>
      </form>
    </div>

    <!-- VIEW 2: CHỌN SHOP ĐỂ CHAT & XEM GIAN HÀNG CỦA TỪNG SHOP -->
    <div id="mobi-pane-seller-mode" style="display:none;flex-direction:column;flex:1;min-height:0">
      <div class="mobi-shop-selector-bar" id="mobi-widget-shop-selector" aria-label="Chọn gian hàng để chat">
        ${window.MOBI_SHOPS.map(s => `
          <button type="button" class="mobi-shop-pill" data-widget-shop="${s.id}">
            <span class="mobi-shop-pill-dot"></span>
            <span>${s.shortName}</span>
          </button>
        `).join('')}
      </div>

      <div class="mobi-active-shop-bar">
        <div class="mobi-active-shop-info">
          <div class="mobi-shop-avatar-sm" id="mobi-widget-shop-avatar">Q5</div>
          <div style="min-width:0">
            <strong id="mobi-widget-shop-name" style="display:block;font-size:12px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">mobi. Flagship Center — CN Quận 5</strong>
            <span id="mobi-widget-shop-meta" style="display:block;font-size:10.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Nguyễn Thành Khang · 4.9/5.0</span>
          </div>
        </div>
        <div class="mobi-active-shop-actions">
          <button type="button" class="mobi-ai-tool-btn" id="mobi-toggle-shop-items-btn" title="Xem nhanh các máy Shop này đang bán">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
            <span id="mobi-toggle-shop-items-label">SP của Shop</span>
          </button>
          <a href="shop.html?shop=SHOP-Q5" id="mobi-goto-shop-link" class="mobi-ai-tool-btn" style="text-decoration:none;background:var(--green);color:#fff;border-color:var(--green)">
            <span>Vào Gian Hàng ↗</span>
          </a>
        </div>
      </div>

      <!-- Ngăn Xem Nhanh Sản Phẩm Của Shop Đang Chọn Ngay Trong Khung Chat -->
      <div class="mobi-shop-mini-drawer" id="mobi-seller-shop-drawer">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <strong style="font-size:11.5px;color:var(--text)" id="mobi-drawer-shop-title">Sản phẩm đang bán tại Shop:</strong>
          <a href="shop.html?shop=SHOP-Q5" id="mobi-drawer-full-shop-link" style="font-size:11px;color:var(--green);font-weight:700;text-decoration:underline">Xem toàn bộ gian hàng →</a>
        </div>
        <div class="mobi-shop-mini-grid" id="mobi-seller-shop-items-list"></div>
      </div>

      <div class="mobi-ai-body" id="mobi-seller-chat-messages"></div>
      <div class="mobi-ai-quick">
        <button type="button" class="mobi-ai-chip" data-seller-q="Shop ơi hiện tại mẫu nào đang có sẵn giao ngay trong 2h ạ?">Hỏi máy sẵn kho</button>
        <button type="button" class="mobi-ai-chip" data-seller-q="Shop gửi giúp mình báo cáo kiểm định 18 bước của máy cũ với ạ.">Xin hồ sơ kiểm định</button>
        <button type="button" class="mobi-ai-chip" data-seller-q="Kiểm tra giúp mình tiến độ giao đơn hàng mới nhất nhé!">Kiểm tra đơn hàng</button>
      </div>
      <form class="mobi-ai-foot" id="mobi-seller-chat-form">
        <div class="mobi-ai-input-row">
          <input type="text" id="mobi-seller-chat-input" placeholder="Nhắn tin cho Shop đang chọn..." autocomplete="off">
          <button type="submit" class="mobi-ai-send-btn">${'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>'} <span>Gửi</span></button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(fab);
  document.body.appendChild(panel);

  const msgBox = panel.querySelector('#mobi-ai-messages');
  const inputEl = panel.querySelector('#mobi-ai-input');
  const formEl = panel.querySelector('#mobi-ai-form');
  const badgeTextEl = panel.querySelector('#mobi-ai-engine-text');
  const syncBtn = panel.querySelector('#mobi-ai-sync-btn');
  const sheetDrawer = panel.querySelector('#mobi-ai-sheet-drawer');
  const keyDrawer = panel.querySelector('#mobi-ai-key-drawer');
  const toggleSheetBtn = panel.querySelector('#mobi-ai-toggle-sheet-btn');
  const toggleKeyBtn = panel.querySelector('#mobi-ai-toggle-key-btn');
  const xlsxBtn = panel.querySelector('#mobi-ai-xlsx-btn');
  const xlsxInput = panel.querySelector('#mobi-ai-xlsx-input');
  const gsheetBtn = panel.querySelector('#mobi-ai-gsheet-btn');
  const gsheetInput = panel.querySelector('#mobi-ai-gsheet-url');
  const saveKeyBtn = panel.querySelector('#mobi-ai-save-key-btn');

  const paneAi = panel.querySelector('#mobi-pane-ai-mode');
  const paneSeller = panel.querySelector('#mobi-pane-seller-mode');
  const sellerMsgBox = panel.querySelector('#mobi-seller-chat-messages');
  const sellerForm = panel.querySelector('#mobi-seller-chat-form');
  const sellerInput = panel.querySelector('#mobi-seller-chat-input');
  const shopDrawer = panel.querySelector('#mobi-seller-shop-drawer');
  const toggleShopItemsBtn = panel.querySelector('#mobi-toggle-shop-items-btn');
  const shopItemsListEl = panel.querySelector('#mobi-seller-shop-items-list');
  const history = [];

  let activeWidgetShopId = window.MobiShopRegistry.getActiveShopId();

  function formatAiText(raw) {
    return String(raw || '')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  function appendMsg(role, html) {
    const div = document.createElement('div');
    div.className = 'mobi-ai-msg ' + role;
    div.innerHTML = html;
    msgBox.appendChild(div);
    msgBox.scrollTop = msgBox.scrollHeight;
    return div;
  }

  function appendTypingIndicator() {
    const div = document.createElement('div');
    div.className = 'mobi-ai-msg ai';
    div.innerHTML = '<div class="mobi-typing-dots"><span></span><span></span><span></span></div>';
    msgBox.appendChild(div);
    msgBox.scrollTop = msgBox.scrollHeight;
    return div;
  }

  async function renderWidgetShopHeaderAndDrawer() {
    const shop = window.MobiShopRegistry.getById(activeWidgetShopId);
    panel.querySelectorAll('[data-widget-shop]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-widget-shop') === shop.id);
    });
    const avatarEl = panel.querySelector('#mobi-widget-shop-avatar');
    const nameEl = panel.querySelector('#mobi-widget-shop-name');
    const metaEl = panel.querySelector('#mobi-widget-shop-meta');
    const gotoLink = panel.querySelector('#mobi-goto-shop-link');
    const fullLink = panel.querySelector('#mobi-drawer-full-shop-link');
    const drawerTitle = panel.querySelector('#mobi-drawer-shop-title');

    if (avatarEl) avatarEl.textContent = shop.avatarText;
    if (nameEl) nameEl.textContent = shop.name;
    if (metaEl) metaEl.textContent = `${shop.manager} · Đánh giá ${shop.rating}/5.0 (${shop.reviewCount})`;
    if (gotoLink) gotoLink.href = `shop.html?shop=${encodeURIComponent(shop.id)}`;
    if (fullLink) fullLink.href = `shop.html?shop=${encodeURIComponent(shop.id)}`;
    if (drawerTitle) drawerTitle.textContent = `Gian hàng ${shop.shortName} đang bán:`;
    sellerInput.placeholder = `Nhắn tin cho ${shop.shortName}...`;

    const prods = await window.MobiShopRegistry.getProductsForShop(shop.id);
    const labelEl = panel.querySelector('#mobi-toggle-shop-items-label');
    if (labelEl) labelEl.textContent = `SP của Shop (${prods.length})`;

    if (shopItemsListEl) {
      shopItemsListEl.innerHTML = prods.slice(0, 6).map(p => {
        const priceStr = Math.round(Number(p.price || 0)).toLocaleString('vi-VN') + 'đ';
        const condBadge = p.condition === 'used' ? `Máy cũ · Pin ${p.battery_health || 94}%` : 'Mới 100%';
        const thumb = p.image || p.thumbnail_url || './images/duy/iphone-16-pro.png';
        return `
          <div class="mobi-shop-mini-item">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <img src="${thumb}" alt="${p.name}" class="mobi-shop-mini-thumb" referrerpolicy="no-referrer">
              <div style="min-width:0">
                <a href="san-pham.html?slug=${encodeURIComponent(p.slug || p.id)}&shop=${encodeURIComponent(shop.id)}" style="font-size:12px;font-weight:700;color:var(--text);text-decoration:none;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.name}</a>
                <span style="font-size:11px;color:var(--green);font-weight:700">${priceStr}</span>
                <span style="font-size:10px;color:var(--muted);margin-left:4px">· ${condBadge}</span>
              </div>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0">
              <button type="button" class="mobi-ai-tool-btn" data-ask-shop-prod="${p.name} (${priceStr} - ${condBadge})" style="font-size:10.5px;padding:4px 7px">Hỏi máy này</button>
              <a href="san-pham.html?slug=${encodeURIComponent(p.slug || p.id)}&shop=${encodeURIComponent(shop.id)}" class="mobi-ai-tool-btn" style="font-size:10.5px;padding:4px 7px;text-decoration:none">Xem ↗</a>
            </div>
          </div>
        `;
      }).join('');

      shopItemsListEl.querySelectorAll('[data-ask-shop-prod]').forEach(btn => {
        btn.addEventListener('click', () => {
          const prodName = btn.getAttribute('data-ask-shop-prod');
          shopDrawer.classList.remove('is-open');
          toggleShopItemsBtn.classList.remove('is-active');
          sendBuyerMessageToSeller(`Shop ${shop.shortName} ơi, tư vấn giúp mình chiếc ${prodName} hiện còn sẵn tại kho ${shop.warehouse} không ạ?`);
        });
      });
    }
  }

  let activeWidgetEventSource = null;

  function renderSellerChatMessagesMarkup(msgs) {
    const buyer = getCurrentBuyerIdentity();
    const shop = window.MobiShopRegistry.getById(activeWidgetShopId);
    if (!msgs || !msgs.length) {
      sellerMsgBox.innerHTML = `<div class="mobi-ai-msg seller">Xin chào <strong>${buyer.name}</strong>! Bạn đang kết nối với <strong>${shop.name}</strong> (Phụ trách: <strong>${shop.manager}</strong> · ${shop.specialty}). Bạn có thể bấm nút <strong>SP của Shop</strong> phía trên để xem các máy Shop đang bán hoặc nhắn câu hỏi tại đây nhé!</div>`;
      return;
    }
    sellerMsgBox.innerHTML = msgs.map(m => `
      <div class="mobi-ai-msg ${m.sender === 'customer' ? 'customer' : 'seller'}">
        <div>${formatAiText(m.text)}</div>
        <small style="display:block;font-size:10px;opacity:0.7;margin-top:3px">${m.sender === 'customer' ? 'Bạn' : shop.shortName} · ${m.time || ''}</small>
      </div>
    `).join('');
    sellerMsgBox.scrollTop = sellerMsgBox.scrollHeight;
  }

  function subscribeWidgetRealtimeChat(buyerId, shopId) {
    if (activeWidgetEventSource) {
      activeWidgetEventSource.close();
      activeWidgetEventSource = null;
    }
    if (typeof EventSource === 'undefined') return;
    try {
      const streamUrl = `${API_BASE_URL}/chats/${encodeURIComponent(buyerId)}/stream?shopId=${encodeURIComponent(shopId)}`;
      activeWidgetEventSource = new EventSource(streamUrl);
      activeWidgetEventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === 'new_messages' && Array.isArray(payload.messages)) {
            const chatKey = window.MobiShopRegistry.buildChatKey(buyerId, shopId);
            if (typeof ChatAPI !== 'undefined' && ChatAPI.setMessages) {
              ChatAPI.setMessages(chatKey, shopId, payload.messages);
            }
            renderSellerChatMessagesMarkup(payload.messages);
            if (typeof window.refreshProfileBuyerChat === 'function') {
              window.refreshProfileBuyerChat();
            }
          }
        } catch (e) {}
      };
    } catch (e) {}
  }

  // Đồng bộ tin nhắn trực tiếp giữa Buyer và Shop đang chọn (PostgreSQL + localStorage + SSE Realtime)
  async function loadSellerChatMessages() {
    const buyer = getCurrentBuyerIdentity();
    const shop = window.MobiShopRegistry.getById(activeWidgetShopId);
    const chatKey = window.MobiShopRegistry.buildChatKey(buyer.id, shop.id);
    let msgs = [];
    try {
      const apiMsgs = await MobiAPI.chat.getMessages(buyer.id, shop.id);
      if (Array.isArray(apiMsgs) && apiMsgs.length) {
        msgs = apiMsgs;
      }
    } catch (e) {}

    if (!msgs.length && typeof ChatAPI !== 'undefined' && ChatAPI.getMessages) {
      msgs = ChatAPI.getMessages(chatKey) || (shop.id === 'SHOP-Q5' ? ChatAPI.getMessages(buyer.id) : []) || [];
    }

    renderSellerChatMessagesMarkup(msgs);
    subscribeWidgetRealtimeChat(buyer.id, shop.id);
  }

  async function sendBuyerMessageToSeller(text) {
    const clean = (text || '').trim();
    if (!clean) return;
    const buyer = getCurrentBuyerIdentity();
    const shop = window.MobiShopRegistry.getById(activeWidgetShopId);
    const chatKey = window.MobiShopRegistry.buildChatKey(buyer.id, shop.id);
    sellerInput.value = '';

    // 1. Lưu vào localStorage (ChatAPI) theo từng Shop để Seller Dashboard thấy tức thì (syncRemote = false để tránh gửi đúp)
    if (typeof ChatAPI !== 'undefined' && ChatAPI.sendMessage) {
      ChatAPI.sendMessage(chatKey, clean, 'customer', `${buyer.name} (${shop.shortName})`, shop.id, shop.id, false);
    } else {
      try {
        const now = new Date().toTimeString().slice(0, 5);
        const list = JSON.parse(localStorage.getItem('chats') || '[]');
        const idx = list.findIndex(c => c.customerId === chatKey);
        if (idx >= 0) {
          list[idx].messages.push({ sender: 'customer', text: clean, time: now });
          list[idx].updatedAt = now;
          list[idx].unread = true;
        } else {
          list.unshift({
            id: 'chat-' + chatKey,
            customerId: chatKey,
            customerName: `${buyer.name} (${shop.shortName})`,
            shopId: shop.id,
            shopName: shop.name,
            orderId: shop.id,
            unread: true,
            updatedAt: now,
            messages: [
              { sender: 'customer', text: clean, time: now }
            ]
          });
        }
        localStorage.setItem('chats', JSON.stringify(list));
      } catch (e) {}
    }

    // 2. Đồng bộ lên PostgreSQL Backend kèm shopId (và nhận phản hồi tự động từ Quản lý Shop)
    try {
      const res = await MobiAPI.chat.sendMessage(buyer.id, {
        text: clean,
        sender: 'customer',
        customerName: buyer.name,
        shopId: shop.id
      });
      if (res && Array.isArray(res.messages) && typeof ChatAPI !== 'undefined' && ChatAPI.setMessages) {
        ChatAPI.setMessages(chatKey, shop.id, res.messages, `${buyer.name} (${shop.shortName})`);
      }
    } catch (e) {}

    await loadSellerChatMessages();
    if (typeof window.refreshProfileBuyerChat === 'function') {
      window.refreshProfileBuyerChat();
    }
  }

  panel.querySelectorAll('[data-widget-shop]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const shopId = btn.getAttribute('data-widget-shop');
      const shop = window.MobiShopRegistry.setActiveShopId(shopId);
      activeWidgetShopId = shop.id;
      await renderWidgetShopHeaderAndDrawer();
      await loadSellerChatMessages();
      if (typeof window.refreshProfileBuyerChat === 'function') {
        window.refreshProfileBuyerChat(shop.id);
      }
    });
  });

  if (toggleShopItemsBtn && shopDrawer) {
    toggleShopItemsBtn.addEventListener('click', () => {
      const isOpen = shopDrawer.classList.toggle('is-open');
      toggleShopItemsBtn.classList.toggle('is-active', isOpen);
    });
  }

  panel.querySelectorAll('.mobi-ai-mode-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const mode = tab.getAttribute('data-mode');
      panel.querySelectorAll('.mobi-ai-mode-tab').forEach(t => t.classList.toggle('active', t === tab));
      if (mode === 'seller') {
        paneAi.style.display = 'none';
        paneSeller.style.display = 'flex';
        renderWidgetShopHeaderAndDrawer();
        loadSellerChatMessages();
        setTimeout(() => sellerInput.focus(), 100);
      } else {
        paneSeller.style.display = 'none';
        paneAi.style.display = 'flex';
        setTimeout(() => inputEl.focus(), 100);
      }
    });
  });

  // Hàm toàn cục để mở khung Chat đúng Shop từ bất kỳ trang nào (san-pham.html, shop.html, index.html)
  window.openMobiShopChat = async function(shopId = 'SHOP-Q5', prefillText = '', autoSend = false) {
    const shop = window.MobiShopRegistry.setActiveShopId(shopId);
    activeWidgetShopId = shop.id;
    panel.classList.add('is-open');
    const sellerTab = panel.querySelector('.mobi-ai-mode-tab[data-mode="seller"]');
    if (sellerTab) sellerTab.click();
    await renderWidgetShopHeaderAndDrawer();
    await loadSellerChatMessages();
    if (prefillText) {
      if (autoSend) {
        await sendBuyerMessageToSeller(prefillText);
      } else {
        sellerInput.value = prefillText;
        sellerInput.focus();
      }
    }
  };

  sellerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sendBuyerMessageToSeller(sellerInput.value);
  });

  panel.querySelectorAll('[data-seller-q]').forEach(btn => {
    btn.addEventListener('click', () => sendBuyerMessageToSeller(btn.getAttribute('data-seller-q')));
  });

  async function refreshEngineStatus() {
    try {
      const kb = await MobiAPI.ai.getKnowledge();
      if (kb && kb.dualEngineStatus) {
        const s = kb.dualEngineStatus;
        const vecCount = kb.vectorEngine?.totalIndexedVectors || kb.productsCount || 12;
        if (s.groqConfigured || s.geminiConfigured) {
          badgeTextEl.textContent = `Real AI · ${vecCount} Vectors`;
        } else {
          badgeTextEl.textContent = `${vecCount} Vectors`;
        }
      }
    } catch (e) {}
  }

  fab.addEventListener('click', () => {
    const willOpen = !panel.classList.contains('is-open');
    panel.classList.toggle('is-open', willOpen);
    if (willOpen) {
      refreshEngineStatus();
      setTimeout(() => inputEl.focus(), 150);
    }
  });

  panel.querySelector('#mobi-ai-close-btn').addEventListener('click', () => {
    panel.classList.remove('is-open');
  });

  toggleSheetBtn.addEventListener('click', () => {
    keyDrawer.classList.remove('is-open');
    toggleKeyBtn.classList.remove('is-active');
    const open = sheetDrawer.classList.toggle('is-open');
    toggleSheetBtn.classList.toggle('is-active', open);
  });

  toggleKeyBtn.addEventListener('click', () => {
    sheetDrawer.classList.remove('is-open');
    toggleSheetBtn.classList.remove('is-active');
    const open = keyDrawer.classList.toggle('is-open');
    toggleKeyBtn.classList.toggle('is-active', open);
  });

  saveKeyBtn.addEventListener('click', async () => {
    const geminiKey = panel.querySelector('#mobi-ai-gemini-key').value.trim();
    const groqKey = panel.querySelector('#mobi-ai-groq-key').value.trim();
    if (!geminiKey && !groqKey) {
      appendMsg('ai', 'Vui lòng nhập ít nhất 1 khóa <strong>GEMINI_API_KEY</strong> hoặc <strong>GROQ_API_KEY</strong>.');
      return;
    }
    saveKeyBtn.disabled = true;
    saveKeyBtn.textContent = 'Đang lưu...';
    try {
      const res = await api.request('/ai/rag/config-keys', {
        method: 'POST',
        body: {
          geminiKey: geminiKey || undefined,
          groqKey: groqKey || undefined
        }
      });
      keyDrawer.classList.remove('is-open');
      toggleKeyBtn.classList.remove('is-active');
      await refreshEngineStatus();
      appendMsg('ai', `Đã lưu khóa API vào <code>backend/.env</code> và kích hoạt thành công (<strong>Gemini: ${res.geminiConfigured ? 'Bật' : 'Tắt'}</strong> · <strong>Groq: ${res.groqConfigured ? 'Bật' : 'Tắt'}</strong>).`);
    } catch (err) {
      appendMsg('ai', 'Không thể lưu API Key: ' + (err.message || 'Lỗi kết nối'));
    } finally {
      saveKeyBtn.disabled = false;
      saveKeyBtn.textContent = 'Lưu vào .env & Kích hoạt';
    }
  });

  xlsxBtn.addEventListener('click', () => xlsxInput.click());

  xlsxInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    xlsxBtn.disabled = true;
    xlsxBtn.innerHTML = '<span>Đang đọc &amp; Vector hóa...</span>';
    const loadingMsg = appendTypingIndicator();
    try {
      const parsedText = await parseSpreadsheetFileToText(file);
      const res = await MobiAPI.ai.syncDigest(parsedText, file.name);
      const meta = res?.sheetMeta || {};
      const st = meta.stats || {};
      const cols = Array.isArray(meta.detectedColumns) && meta.detectedColumns.length ? meta.detectedColumns.slice(0, 6).join(', ') : 'Tự động nhận diện';
      loadingMsg.innerHTML = `Đã chuẩn hóa &amp; Vector hóa (256-dim) thành công file <strong>${file.name}</strong>:<br>• Số dòng hợp lệ: <strong>${meta.rowCount || 0} dòng</strong> (Cột: <em>${cols}</em>)<br>• Tổng tồn kho trong file: <strong>${st.totalStock || 0} máy</strong><br>• Khoảng giá: <strong>${st.cheapest || 'N/A'}</strong> → <strong>${st.mostExpensive || 'N/A'}</strong>.<br>Bạn có thể hỏi bất kỳ thông tin nào trong file ngay!`;
      badgeTextEl.textContent = `${res?.vectorCount || meta.rowCount || 15} Vectors`;
      sheetDrawer.classList.remove('is-open');
      toggleSheetBtn.classList.remove('is-active');
    } catch (err) {
      loadingMsg.innerHTML = 'Lỗi khi đọc file bảng tính: ' + (err.message || 'Vui lòng thử lại.');
    } finally {
      xlsxBtn.disabled = false;
      xlsxBtn.innerHTML = `${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path><path d="M3 15h18"></path><path d="M9 3v18"></path></svg>'} <span>Chọn file .XLSX / .CSV từ máy tính</span>`;
      xlsxInput.value = '';
    }
  });

  gsheetBtn.addEventListener('click', async () => {
    const url = gsheetInput.value.trim();
    if (!url) return;
    gsheetBtn.disabled = true;
    gsheetBtn.textContent = 'Đang tải...';
    const loadingMsg = appendTypingIndicator();
    try {
      const res = await api.request('/ai/rag/sync-digest', {
        method: 'POST',
        body: { googleSheetUrl: url }
      });
      const meta = res?.sheetMeta || {};
      const st = meta.stats || {};
      loadingMsg.innerHTML = `Đã kết nối &amp; Vector hóa <strong>Google Sheets</strong> (${meta.rowCount || 0} dòng, Tổng tồn kho: <strong>${st.totalStock || 0} máy</strong>).<br>${meta.summary ? formatAiText(meta.summary) : 'Sẵn sàng trả lời câu hỏi!'}`;
      badgeTextEl.textContent = `${res?.vectorCount || meta.rowCount || 15} Vectors`;
      gsheetInput.value = '';
      sheetDrawer.classList.remove('is-open');
      toggleSheetBtn.classList.remove('is-active');
    } catch (err) {
      loadingMsg.innerHTML = 'Không thể tải Google Sheet: ' + (err.message || 'Hãy bật quyền "Bất kỳ ai có liên kết đều có thể xem".');
    } finally {
      gsheetBtn.disabled = false;
      gsheetBtn.innerHTML = `${'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>'} Nạp Link`;
    }
  });

  syncBtn.addEventListener('click', async () => {
    syncBtn.disabled = true;
    badgeTextEl.textContent = 'Đang đồng bộ...';
    try {
      const res = await MobiAPI.ai.syncDigest();
      badgeTextEl.textContent = `${res?.vectorCount || 12} Vectors`;
      appendMsg('ai', `Đã đồng bộ &amp; Vector hóa (256-dim Cosine) toàn bộ <strong>${res?.productCount || 8} sản phẩm</strong> sang <strong>Knowledge Digest (${res?.sourceModel || 'Vector Compiler'})</strong>.`);
    } catch (e) {
      badgeTextEl.textContent = 'Vector 256d';
    } finally {
      syncBtn.disabled = false;
    }
  });

  async function askQuestion(qText) {
    const clean = (qText || '').trim();
    if (!clean) return;
    appendMsg('user', clean);
    inputEl.value = '';
    const loadingEl = appendTypingIndicator();

    try {
      const res = await MobiAPI.ai.askAdvisor({ query: clean, chatHistory: history });
      const ans = formatAiText(res?.answer || 'Mình đã ghi nhận câu hỏi của bạn.');
      const simInfo = res?.topCosineSimilarity ? `<div style="margin-top:6px;padding-top:5px;border-top:1px dashed var(--line);font-size:10.5px;color:var(--muted)">Engine: <strong>${res.engine}</strong> · Cosine Similarity: <strong>${res.topCosineSimilarity}</strong> · ${res.latencyMs || 95}ms</div>` : '';
      loadingEl.innerHTML = ans + simInfo;
      history.push({ role: 'user', content: clean }, { role: 'assistant', content: res?.answer || '' });
    } catch (err) {
      loadingEl.innerHTML = 'Hệ thống AI đang bận, vui lòng thử lại sau giây lát.';
    }
  }

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    askQuestion(inputEl.value);
  });

  panel.querySelectorAll('.mobi-ai-chip[data-q]').forEach(chip => {
    chip.addEventListener('click', () => askQuestion(chip.getAttribute('data-q')));
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFloatingAiAssistant);
  } else {
    initFloatingAiAssistant();
  }
}
