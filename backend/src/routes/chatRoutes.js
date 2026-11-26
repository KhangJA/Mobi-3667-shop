import { Router } from 'express';
import { query } from '../database/db.js';
import { optionalAuth } from '../middleware/auth.js';
import { sendSuccess } from '../utils/response.js';
import * as ragService from '../services/ragService.js';
import { MOBI_SHOPS, getShopDetailWithProducts } from '../services/productService.js';

const router = Router();

router.use(optionalAuth);

const sseClients = new Map();
const staffClients = new Set();

function broadcastToStaff(data) {
  if (!staffClients || !staffClients.size) return;
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  for (const client of staffClients) {
    try {
      client.write(payload);
    } catch (e) {
      staffClients.delete(client);
    }
  }
}

function broadcastToChat(chatKey, data) {
  const clients = sseClients.get(chatKey);
  if (!clients || !clients.size) return;
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    try {
      client.write(payload);
    } catch (e) {
      clients.delete(client);
    }
  }
}

function resolveShopMeta(shopId = 'SHOP-Q5') {
  const clean = String(shopId || 'SHOP-Q5').trim().toUpperCase();
  return MOBI_SHOPS.find(s => s.id.toUpperCase() === clean) || MOBI_SHOPS[0];
}

function parseCustomerKey(rawKey = '') {
  const str = String(rawKey || '');
  if (str.includes('__')) {
    const [baseCustomerId, shopId] = str.split('__');
    const shop = resolveShopMeta(shopId);
    return {
      storageKey: str,
      customerId: baseCustomerId,
      shopId: shop.id,
      shopName: shop.name,
      shopShortName: shop.shortName,
      shopManager: shop.manager
    };
  }
  const shop = MOBI_SHOPS[0];
  return {
    storageKey: str,
    customerId: str,
    shopId: shop.id,
    shopName: shop.name,
    shopShortName: shop.shortName,
    shopManager: shop.manager
  };
}

function buildCustomerShopKey(customerId, shopId = 'SHOP-Q5') {
  const raw = String(customerId || 'CUS-002').trim();
  if (raw.includes('__')) return raw;
  const cleanShop = String(shopId || 'SHOP-Q5').trim().toUpperCase();
  if (!cleanShop || cleanShop === 'SHOP-Q5') {
    return raw;
  }
  return `${raw}__${cleanShop}`;
}

function formatVnd(amount) {
  return Math.round(Number(amount || 0)).toLocaleString('vi-VN') + 'đ';
}

async function generateShopSmartReply(shopMeta, customerText, customerName = 'bạn') {
  const q = String(customerText || '').toLowerCase();
  let shopProducts = [];
  try {
    const detail = await getShopDetailWithProducts(shopMeta.id);
    shopProducts = detail?.products || [];
  } catch (e) {}

  // 1. Tìm xem khách có đang hỏi đích danh sản phẩm nào của Shop không
  const matchedProd = shopProducts.find(p => {
    const pName = String(p.name || '').toLowerCase();
    return pName && (q.includes(pName) || pName.split(/\s+/).filter(w => w.length >= 3).every(w => q.includes(w)));
  }) || shopProducts.find(p => {
    const slugWords = String(p.slug || p.name || '').toLowerCase().split(/[-_\s]+/).filter(w => w.length >= 3);
    return slugWords.length >= 2 && slugWords.slice(0, 2).every(w => q.includes(w));
  });

  if (matchedProd) {
    const priceStr = formatVnd(matchedProd.price);
    const condStr = matchedProd.condition === 'used'
      ? `Máy cũ Likenew đã qua kiểm định 18 bước (Pin thực tế ${matchedProd.battery_health || 95}%, bảo hành 6 tháng)`
      : 'Máy mới 100% nguyên seal chính hãng (Bảo hành 12 tháng)';
    const flashNote = matchedProd.isFlashSale ? ' Mẫu này đang nằm trong khung giờ vàng Flash Sale của Shop!' : '';
    return `Dạ chào ${customerName}, [${shopMeta.shortName}] xác nhận mẫu ${matchedProd.name} hiện đang CÓ SẴN tại kho (${shopMeta.warehouse}) với giá ưu đãi ${priceStr} (${condStr}, tồn kho còn ${matchedProd.stock || 6} máy).${flashNote} Bạn đặt giao hỏa tốc 2h hay ghé trực tiếp Shop xem máy ạ?`;
  }

  // 2. Hỏi về tiến độ đơn hàng / giao hàng
  if (q.includes('đơn hàng') || q.includes('giao') || q.includes('ship') || q.includes('vận chuyển') || q.includes('mobi-')) {
    return `Dạ chào ${customerName}, bộ phận điều phối tại ${shopMeta.name} (${shopMeta.warehouse}) đang kiểm tra đơn hàng của bạn. Đơn nội thành hỗ trợ giao hỏa tốc 2h và toàn quốc qua GHTK / Viettel Post có đồng kiểm khi nhận. Bạn có thể gửi mã đơn (#MOBI-...) để mình ưu tiên xuất kho ngay nhé!`;
  }

  // 3. Hỏi về máy cũ / kiểm định 18 bước / pin
  if (q.includes('kiểm định') || q.includes('18 bước') || q.includes('máy cũ') || q.includes('pin') || q.includes('likenew')) {
    const usedProds = shopProducts.filter(p => p.condition === 'used').slice(0, 2);
    const sampleUsed = usedProds.length
      ? ` Hiện Shop đang sẵn: ${usedProds.map(p => `${p.name} (${formatVnd(p.price)} - Pin ${p.battery_health || 94}%)`).join(', ')}.`
      : '';
    return `Dạ tại ${shopMeta.name}, 100% máy cũ đều có hồ sơ Kiểm định 18 bước kỹ thuật độc lập (main zin, màn zin, đo dung lượng pin thực tế từ 90-98%, bao test 1 đổi 1 trong 30 ngày).${sampleUsed} Bạn đang quan tâm dòng máy nào để kỹ thuật viên ${shopMeta.manager} chụp ảnh thực tế gửi bạn xem ạ?`;
  }

  // 4. Hỏi về giảm giá / voucher / flash sale
  if (q.includes('giảm giá') || q.includes('voucher') || q.includes('flash') || q.includes('khuyến mãi') || q.includes('rẻ') || q.includes('tư vấn')) {
    const topDeals = shopProducts.slice(0, 3);
    const dealText = topDeals.map(p => `${p.name} (${formatVnd(p.price)})`).join(', ');
    return `Dạ chào ${customerName}! Tại ${shopMeta.shortName} (Phụ trách: ${shopMeta.manager}) hiện đang có các mẫu nổi bật sẵn kho: ${dealText || 'iPhone 16 Pro, Galaxy S25 Ultra, Xiaomi 14T Pro'}. Đặc biệt bạn có thể áp mã FLASH300K (giảm 300K cho đơn từ 10tr) hoặc MOBI50K tại giỏ hàng nhé!`;
  }

  // 5. Câu trả lời tự nhiên mặc định của Quản lý Shop kèm danh sách máy của Shop
  const topProds = shopProducts.slice(0, 3);
  const prodSummary = topProds.length
    ? `Hiện kho ${shopMeta.shortName} đang sẵn ${shopProducts.length} dòng máy nổi bật như: ${topProds.map(p => `${p.name} (${formatVnd(p.price)})`).join(', ')}.`
    : `Shop chuyên ${shopMeta.specialty}.`;

  return `Dạ ${shopMeta.name} (${shopMeta.manager}) đã nhận được tin nhắn của ${customerName}! ${prodSummary} Bạn có thể bấm nút "SP của Shop" ngay phía trên để chọn máy cần hỏi hoặc nhắn tầm giá để Shop tư vấn chi tiết nhé!`;
}

router.get('/', async (req, res, next) => {
  try {
    const user = req.user;
    if (!user) {
      return sendSuccess(res, [], 'Chưa đăng nhập');
    }

    let convsRes;
    const reqRole = req.query.role || req.headers['x-user-role'] || user?.role || 'buyer';
    const reqCustomerId = req.query.customerId || req.headers['x-customer-id'] || user?.id;

    if (reqRole === 'admin' || user?.role === 'admin') {
      convsRes = await query('SELECT * FROM chats ORDER BY updated_at DESC');
    } else if (reqRole === 'seller' || user?.role === 'seller') {
      const sellerShopId = req.query.shopId || user?.shop_id || user?.shopId || 'SHOP-Q5';
      convsRes = await query(
        `SELECT * FROM chats 
         WHERE customer_id LIKE '%' || $1 
            OR order_id = $1 
            OR customer_id NOT LIKE '%__%'
         ORDER BY updated_at DESC`,
        [sellerShopId]
      );
    } else if (reqCustomerId) {
      convsRes = await query(
        `SELECT * FROM chats 
         WHERE customer_id = $1 
            OR customer_id LIKE $1 || '__%'
         ORDER BY updated_at DESC`,
        [reqCustomerId]
      );
    } else {
      convsRes = await query('SELECT * FROM chats ORDER BY updated_at DESC LIMIT 5');
    }
    const conversations = [];

    for (const c of convsRes.rows) {
      const msgRes = await query('SELECT sender, text, created_at FROM chat_messages WHERE chat_id = $1 ORDER BY created_at ASC', [c.id]);
      const parsed = parseCustomerKey(c.customer_id);
      conversations.push({
        id: c.id,
        customerId: c.customer_id,
        baseCustomerId: parsed.customerId,
        customerName: c.customer_name,
        shopId: parsed.shopId,
        shopName: parsed.shopName,
        shopShortName: parsed.shopShortName,
        shopManager: parsed.shopManager,
        orderId: c.order_id,
        unread: c.unread,
        updatedAt: new Date(c.updated_at).toTimeString().slice(0, 5),
        messages: msgRes.rows.map(m => ({
          sender: m.sender,
          text: m.text,
          time: new Date(m.created_at).toTimeString().slice(0, 5)
        }))
      });
    }

    return sendSuccess(res, conversations, 'Lấy danh sách hội thoại thành công');
  } catch (err) {
    next(err);
  }
});

router.get('/stream/staff', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  staffClients.add(res);
  res.write(`data: ${JSON.stringify({ type: 'connected', role: 'staff' })}\n\n`);

  req.on('close', () => {
    staffClients.delete(res);
  });
});

router.get('/:customerId/stream', (req, res) => {
  const { customerId } = req.params;
  const shopId = req.query.shopId || 'SHOP-Q5';
  const key = buildCustomerShopKey(customerId, shopId);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  if (!sseClients.has(key)) {
    sseClients.set(key, new Set());
  }
  sseClients.get(key).add(res);

  res.write(`data: ${JSON.stringify({ type: 'connected', chatKey: key, shopId })}\n\n`);

  req.on('close', () => {
    const clients = sseClients.get(key);
    if (clients) {
      clients.delete(res);
      if (clients.size === 0) sseClients.delete(key);
    }
  });
});

router.patch('/:customerId/read', async (req, res, next) => {
  try {
    const { customerId } = req.params;
    const shopId = req.query.shopId || 'SHOP-Q5';
    const key = buildCustomerShopKey(customerId, shopId);
    await query('UPDATE chats SET unread = false WHERE customer_id = $1 OR customer_id = $2', [key, customerId]);
    return sendSuccess(res, { read: true }, 'Đã đánh dấu đã đọc');
  } catch (e) {
    next(e);
  }
});

router.get('/:customerId/messages', async (req, res, next) => {
  try {
    const { customerId } = req.params;
    const user = req.user;
    const shopId = req.query.shopId || 'SHOP-Q5';

    // BẢO MẬT: Khách hàng chỉ được xem tin nhắn của chính mình!
    if (user && user.role === 'buyer') {
      const isSelf = customerId === user.id || customerId.startsWith(user.id + '__');
      if (!isSelf) {
        return res.status(403).json({ success: false, message: 'Bạn không có quyền xem tin nhắn của người khác.' });
      }
    }
    const key = buildCustomerShopKey(customerId, shopId);

    let convRes = await query('SELECT * FROM chats WHERE customer_id = $1', [key]);
    if (!convRes.rows.length && key !== customerId && String(shopId).toUpperCase() === 'SHOP-Q5') {
      convRes = await query('SELECT * FROM chats WHERE customer_id = $1', [customerId]);
    }
    if (!convRes.rows.length) {
      return sendSuccess(res, [], 'Chưa có tin nhắn');
    }
    const chatId = convRes.rows[0].id;
    const msgRes = await query('SELECT sender, text, created_at FROM chat_messages WHERE chat_id = $1 ORDER BY created_at ASC', [chatId]);
    const messages = msgRes.rows.map(m => ({
      sender: m.sender,
      text: m.text,
      time: new Date(m.created_at).toTimeString().slice(0, 5)
    }));
    return sendSuccess(res, messages, 'Lấy tin nhắn thành công');
  } catch (err) {
    next(err);
  }
});

router.post('/:customerId/messages', async (req, res, next) => {
  try {
    const { customerId } = req.params;
    const {
      text,
      sender = 'seller',
      customerName = 'Khách hàng',
      orderId = null,
      shopId = 'SHOP-Q5',
      autoReply = true
    } = req.body || {};

    const cleanText = String(text || '').trim();
    if (!cleanText) {
      return sendSuccess(res, null, 'Nội dung trống', 200);
    }

    const key = buildCustomerShopKey(customerId, shopId);
    const shopMeta = resolveShopMeta(key.includes('__') ? key.split('__')[1] : shopId);

    let convRes = await query('SELECT * FROM chats WHERE customer_id = $1', [key]);
    let chatId;
    if (!convRes.rows.length) {
      chatId = `chat-${key}`;
      const displayTitle = key.includes('__')
        ? `${customerName} (${shopMeta.shortName})`
        : customerName;
      await query(
        'INSERT INTO chats (id, customer_id, customer_name, order_id, unread) VALUES ($1, $2, $3, $4, $5)',
        [chatId, key, displayTitle, orderId || shopMeta.id, sender === 'customer']
      );
    } else {
      chatId = convRes.rows[0].id;
      await query('UPDATE chats SET updated_at = NOW(), unread = $2 WHERE id = $1', [chatId, sender === 'customer']);
    }

    // Chống gửi trùng lặp (deduplicate) nếu 2 request giống hệt nhau tới trong vòng 4 giây
    const lastMsgRes = await query(
      'SELECT sender, text, created_at FROM chat_messages WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 1',
      [chatId]
    );
    const lastMsg = lastMsgRes.rows[0];
    const isDuplicate = lastMsg &&
      lastMsg.sender === sender &&
      lastMsg.text === cleanText &&
      (Date.now() - new Date(lastMsg.created_at).getTime() < 4000);

    if (!isDuplicate) {
      const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await query(
        'INSERT INTO chat_messages (id, chat_id, sender, text) VALUES ($1, $2, $3, $4)',
        [msgId, chatId, sender, cleanText]
      );

      // Chế độ Chat Người với Người thực thụ: KHÔNG tự động gửi tin nhắn bot!
    }

    const allMsgsRes = await query(
      'SELECT sender, text, created_at FROM chat_messages WHERE chat_id = $1 ORDER BY created_at ASC',
      [chatId]
    );
    const messages = allMsgsRes.rows.map(m => ({
      sender: m.sender,
      text: m.text,
      time: new Date(m.created_at).toTimeString().slice(0, 5)
    }));

    broadcastToChat(key, {
      type: 'new_messages',
      chatKey: key,
      shopId: shopMeta.id,
      messages
    });

    // Phát sự kiện Realtime tức thì cho Seller & Admin CSKH
    broadcastToStaff({
      type: 'incoming_chat',
      chatKey: key,
      customerId: key,
      shopId: shopMeta.id,
      shopName: shopMeta.name,
      customerName: convRes.rows[0]?.customer_name || customerName,
      sender,
      text: cleanText,
      time: new Date().toTimeString().slice(0, 5),
      messages
    });

    return sendSuccess(res, {
      sender,
      text: cleanText,
      shopId: shopMeta.id,
      shopName: shopMeta.name,
      time: new Date().toTimeString().slice(0, 5),
      messages
    }, 'Đã gửi tin nhắn', 201);
  } catch (err) {
    next(err);
  }
});

// AI Gợi ý trả lời & Tự động trả lời cho Seller/CSKH dựa trên RAG (Groq LPU + Gemini Digest)
router.post('/:customerId/ai-suggest', async (req, res, next) => {
  try {
    const { customerId } = req.params;
    const { customPrompt = '', autoSend = false, shopId = 'SHOP-Q5' } = req.body || {};
    const key = buildCustomerShopKey(customerId, shopId);

    const convRes = await query('SELECT * FROM chats WHERE customer_id = $1', [key]);
    let history = [];
    let lastCustomerMsg = customPrompt;
    let chatId = null;

    if (convRes.rows.length) {
      chatId = convRes.rows[0].id;
      const msgRes = await query('SELECT sender, text FROM chat_messages WHERE chat_id = $1 ORDER BY created_at ASC', [chatId]);
      history = msgRes.rows.map(m => ({
        role: m.sender === 'customer' ? 'user' : 'assistant',
        content: m.text
      }));
      if (!lastCustomerMsg) {
        const custMsgs = msgRes.rows.filter(m => m.sender === 'customer');
        lastCustomerMsg = custMsgs.length ? custMsgs[custMsgs.length - 1].text : 'Tư vấn sản phẩm và ưu đãi hiện có';
      }
    }

    const ragResult = await ragService.chatWithRAG({
      query: lastCustomerMsg || 'Tư vấn sản phẩm và mã giảm giá',
      chatHistory: history
    });

    if (autoSend && chatId && ragResult.answer) {
      const msgId = `msg-ai-${Date.now()}`;
      await query(
        'INSERT INTO chat_messages (id, chat_id, sender, text) VALUES ($1, $2, $3, $4)',
        [msgId, chatId, 'seller', ragResult.answer]
      );
      await query('UPDATE chats SET updated_at = NOW(), unread = FALSE WHERE id = $1', [chatId]);
    }

    return sendSuccess(res, {
      suggestion: ragResult.answer,
      engine: ragResult.engine,
      aiConfigured: ragResult.aiConfigured,
      latencyMs: ragResult.latencyMs,
      autoSent: Boolean(autoSend && chatId)
    }, 'Đã tạo gợi ý trả lời từ AI RAG');
  } catch (err) {
    next(err);
  }
});

export default router;
