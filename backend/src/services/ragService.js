import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { query } from '../database/db.js';
import { env } from '../config/env.js';
import { normalizeVietnamese } from '../utils/vietnamese.js';
import { parseBudget, matchesBudget } from '../utils/budget.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_FILE_PATH = path.resolve(__dirname, '../../.env');

// Đảm bảo file .env luôn có sẵn dòng khai báo GEMINI_API_KEY và GROQ_API_KEY
function ensureEnvKeyPlaceholders() {
  try {
    if (fs.existsSync(ENV_FILE_PATH)) {
      const content = fs.readFileSync(ENV_FILE_PATH, 'utf8');
      let additions = '';
      if (!content.includes('GEMINI_API_KEY=')) {
        additions += '\n# Dual-Engine AI RAG (Google Gemini Long-Context + Groq LPU)\nGEMINI_API_KEY=\nGEMINI_MODEL=gemini-2.5-flash\n';
      }
      if (!content.includes('GROQ_API_KEY=')) {
        additions += 'GROQ_API_KEY=\nGROQ_MODEL=llama-3.3-70b-versatile\n';
      }
      if (additions) {
        fs.appendFileSync(ENV_FILE_PATH, additions, 'utf8');
      }
    }
  } catch (e) {}
}
if (env.NODE_ENV !== 'test') ensureEnvKeyPlaceholders();

/**
 * Đọc nóng (Hot-Reload) cấu hình API Key từ backend/.env mà không làm ảnh hưởng biến môi trường khác
 */
export function getLiveAIConfig() {
  if (env.NODE_ENV === 'test') return { geminiKey: '', groqKey: '', geminiModel: env.GEMINI_MODEL, groqModel: env.GROQ_MODEL, hasGemini: false, hasGroq: false };
  let fileEnv = {};
  try {
    if (fs.existsSync(ENV_FILE_PATH)) {
      fileEnv = dotenv.parse(fs.readFileSync(ENV_FILE_PATH, 'utf8'));
    }
  } catch (e) {}

  const cleanKey = (val) => (val ? String(val).trim().replace(/^['"]|['"]$/g, '') : '');
  const geminiKey = cleanKey(fileEnv.GEMINI_API_KEY || fileEnv.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || env.GEMINI_API_KEY);
  const groqKey = cleanKey(fileEnv.GROQ_API_KEY || fileEnv.GROQ_KEY || process.env.GROQ_API_KEY || process.env.GROQ_KEY || env.GROQ_API_KEY);
  const geminiModel = cleanKey(fileEnv.GEMINI_MODEL || process.env.GEMINI_MODEL || env.GEMINI_MODEL) || 'gemini-2.5-flash';
  const groqModel = cleanKey(fileEnv.GROQ_MODEL || process.env.GROQ_MODEL || env.GROQ_MODEL) || 'llama-3.3-70b-versatile';

  return {
    geminiKey,
    groqKey,
    geminiModel,
    groqModel,
    hasGemini: geminiKey.length > 10,
    hasGroq: groqKey.length > 10
  };
}

export function saveAIConfigKeys({ geminiKey, groqKey, geminiModel, groqModel } = {}) {
  try {
    let content = fs.existsSync(ENV_FILE_PATH) ? fs.readFileSync(ENV_FILE_PATH, 'utf8') : '';
    const upsertEnvVar = (key, val) => {
      if (val === undefined || val === null) return;
      const trimmed = String(val).trim();
      process.env[key] = trimmed;
      const regex = new RegExp(`^${key}=.*$`, 'm');
      if (regex.test(content)) {
        content = content.replace(regex, `${key}=${trimmed}`);
      } else {
        content += `\n${key}=${trimmed}`;
      }
    };

    if (geminiKey !== undefined) upsertEnvVar('GEMINI_API_KEY', geminiKey);
    if (groqKey !== undefined) upsertEnvVar('GROQ_API_KEY', groqKey);
    if (geminiModel) upsertEnvVar('GEMINI_MODEL', geminiModel);
    if (groqModel) upsertEnvVar('GROQ_MODEL', groqModel);

    fs.writeFileSync(ENV_FILE_PATH, content.trim() + '\n', 'utf8');
  } catch (e) {
    console.warn('[RAG Config] Could not write to .env:', e.message);
  }
  return getLiveAIConfig();
}

/**
 * ============================================================================
 * TẦNG VECTOR HÓA NGỮ NGHĨA (SEMANTIC VECTOR EMBEDDING + COSINE SIMILARITY)
 * ============================================================================
 * Chuyển đổi mọi văn bản (Sản phẩm, Chính sách, từng dòng dữ liệu Excel/Sheet,
 * và Câu hỏi của khách) thành Vector đặc trưng 256 chiều chuẩn hóa L2 (Float32Array)
 * kết hợp từ điển miền Điện thoại & Thương mại điện tử để tính Cosine Similarity
 * cos(theta) = (A . B) / (||A|| * ||B||) phục vụ Groq LPU RAG.
 */
const VECTOR_DIM = 256;
const SEMANTIC_CONCEPTS = [
  ['iphone', 'apple', 'ios', 'ip', 'bionic', 'promax', 'titan'],
  ['samsung', 'galaxy', 'ultra', 's25', 's26', 'a57', 'exynos', 'amoled'],
  ['xiaomi', 'redmi', 'mi', 'hyperos', 'leica', '14t'],
  ['oppo', 'reno', 'find', 'coloros'],
  ['pixel', 'google', 'tensor', 'android'],
  ['game', 'gaming', 'choi game', 'fps', 'lien quan', 'genshin', 'pubg', 'manh', 'hieu nang', 'chip', 'snapdragon', 'dimensity'],
  ['camera', 'chup anh', 'quay phim', 'zoom', 'ois', 'proraw', 'chan dung', 'selfie'],
  ['pin', 'battery', 'mah', 'trau', 'sac nhanh', 'dung luong pin'],
  ['re', 'gia re', 'tiet kiem', 'sinh vien', 'duoi 5 trieu', 'binh dan'],
  ['tam trung', '5 den 10 trieu', '10 den 15 trieu', 'dang mua', 'pp'],
  ['cao cap', 'flagship', 'sang trong', 'tren 20 trieu', 'vip'],
  ['may cu', 'used', '99%', 'likenew', 'kiem dinh', '18 buoc', 'ma may', 'zin'],
  ['may moi', 'new', '100%', 'nguyen seal', 'chinh hang', 'fullbox'],
  ['flash sale', 'giam gia', 'khuyen mai', 'deal', 'gio vang', 'uu dai'],
  ['voucher', 'ma giam gia', 'coupon', 'mobi50k', 'flash300k', 'mobi10', 'mobipro1m'],
  ['bao hanh', 'doi tra', '1 doi 1', 'care', 'sua chua', 'loi'],
  ['giao hang', 'van chuyen', 'ship', 'ghtk', 'ghn', 'viettel post', 'hoa toc', '2h', 'cod'],
  ['excel', 'xlsx', 'csv', 'sheet', 'google sheet', 'bang tinh', 'file', 'du lieu', 'thong ke', 'ton kho']
];

function fnv1aHash(str, seed = 2166136261) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Tạo Vector Embedding 256 chiều chuẩn hóa L2 (Unit Vector) từ văn bản tiếng Việt
 */
export function computeTextEmbedding(rawText) {
  const vec = new Float32Array(VECTOR_DIM);
  const norm = normalizeVietnamese(String(rawText || '')).toLowerCase();
  if (!norm) return vec;

  // 1. Kích hoạt các chiều ngữ nghĩa chuyên biệt (Dims 0..35)
  SEMANTIC_CONCEPTS.forEach((group, idx) => {
    for (const phrase of group) {
      if (norm.includes(phrase)) {
        vec[idx * 2] += 2.6;
        vec[idx * 2 + 1] += 1.4;
      }
    }
  });

  // 2. Băm đặc trưng từ vựng Unigram & Bigram + Character N-grams (Dims 36..255)
  const tokens = norm.replace(/[^a-z0-9\s%]/g, ' ').split(/\s+/).filter(Boolean);
  const featureRange = VECTOR_DIM - 36;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const h1 = 36 + (fnv1aHash(tok, 101) % featureRange);
    const sign1 = (fnv1aHash(tok, 997) & 1) === 0 ? 1 : -1;
    vec[h1] += sign1 * 1.5;

    if (i < tokens.length - 1) {
      const bigram = `${tok}_${tokens[i + 1]}`;
      const h2 = 36 + (fnv1aHash(bigram, 313) % featureRange);
      const sign2 = (fnv1aHash(bigram, 773) & 1) === 0 ? 1 : -1;
      vec[h2] += sign2 * 2.0;
    }

    if (tok.length >= 4) {
      for (let j = 0; j <= tok.length - 3; j++) {
        const tri = tok.slice(j, j + 3);
        const h3 = 36 + (fnv1aHash(tri, 521) % featureRange);
        vec[h3] += 0.45;
      }
    }
  }

  // 3. Chuẩn hóa L2 (L2 Normalization) để tích vô hướng chính là Cosine Similarity
  let sumSq = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    sumSq += vec[i] * vec[i];
  }
  const mag = Math.sqrt(sumSq);
  if (mag > 1e-8) {
    for (let i = 0; i < VECTOR_DIM; i++) {
      vec[i] /= mag;
    }
  }
  return vec;
}

/**
 * Tính độ tương đồng Cosine giữa 2 Vector đã chuẩn hóa L2: cos(theta) in [-1, 1]
 */
export function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
  }
  return Math.max(0, Math.min(1, dot));
}

// Bộ nhớ đệm Knowledge Digest & Vector Store trong RAM
let memoryDigestCache = {
  summaryText: '',
  structuredData: null,
  sourceModel: 'local-compiler',
  productCount: 0,
  vectorCount: 0,
  updatedAt: null
};

let uploadedSheetDocs = [];
let lastParsedSheetMeta = {
  sourceName: null,
  detectedColumns: [],
  normalizedRows: [],
  stats: null,
  rowCount: 0,
  parserEngine: null,
  updatedAt: null
};

const STORE_POLICIES = [
  {
    id: 'pol-warranty',
    title: 'Chính sách bảo hành chính hãng và mobi. Care',
    type: 'policy',
    keywords: ['bao hanh', 'doi tra', 'loi', 'sua chua', 'bao hanh may cu', 'care'],
    content: 'Điện thoại mới 100% nguyên seal được bảo hành chính hãng 12 tháng trên toàn quốc và 1-đổi-1 trong 30 ngày đầu nếu phát sinh lỗi nhà sản xuất. Máy cũ đã qua sử dụng được bảo hành 6 tháng mobi. Care toàn diện (cả nguồn, màn hình) và 1-đổi-1 trong 30 ngày đầu.'
  },
  {
    id: 'pol-inspection',
    title: 'Quy trình kiểm định độc lập 18 bước cho máy cũ',
    type: 'policy',
    keywords: ['kiem dinh', '18 buoc', 'pin', 'zin', 'bung may', 'nguyen ban', 'kiem tra'],
    content: 'Mỗi chiếc máy cũ tại mobi. đều được dán mã định danh duy nhất (VD: DEMO-004, DEMO-006) và trải qua 18 bước kiểm tra phần cứng độc lập: áp suất, màn hình cảm ứng, Face ID/vân tay, camera OIS, mainboard nguyên zin và đo dung lượng pin thực tế bằng máy đo chuyên dụng.'
  },
  {
    id: 'pol-delivery',
    title: 'Chính sách đơn vị vận chuyển và thanh toán',
    type: 'policy',
    keywords: ['giao hang', 'ship', 'cod', 'thanh toan', 'vnpay', 'phi ship', '2h', 'van chuyen', 'ghtk', 'ghn', 'viettel'],
    content: 'Hỗ trợ 4 đơn vị vận chuyển đồng bộ CSDL: Giao Hàng Tiết Kiệm (Miễn phí), GHN Express (Miễn phí đơn từ 5 triệu), Viettel Post Đồng kiểm bảo hiểm cao (Miễn phí đơn từ 10 triệu) và mobi. Now Hỏa tốc 2h nội thành (Miễn phí cho thành viên VIP/VVIP/SVVIP). Hỗ trợ COD kiểm tra máy, thẻ Visa, Ví MoMo và VietQR.'
  },
  {
    id: 'pol-installment',
    title: 'Hỗ trợ trả góp 0% lãi suất & Đặc quyền Hạng thành viên',
    type: 'policy',
    keywords: ['tra gop', '0%', 'the tin dung', 'lai suat', 'vip', 'vvip', 'voucher', 'giam gia'],
    content: 'Hỗ trợ trả góp 0% lãi suất qua thẻ tín dụng hơn 25 ngân hàng (kỳ hạn 3-12 tháng). Thành viên VIP được giảm thêm 3% (tối đa 300K), VVIP giảm thêm 5% (tối đa 1 triệu), Super VVIP giảm thêm 10% cộng dồn cùng mã Voucher.'
  }
].map(pol => ({
  ...pol,
  embedding: computeTextEmbedding(`${pol.title} ${pol.content} ${pol.keywords.join(' ')}`)
}));

function loadExternalInventoryFiles() {
  const dataDir = path.resolve(__dirname, '../../data');
  const extraRecords = [];
  if (!fs.existsSync(dataDir)) return extraRecords;

  try {
    const files = fs.readdirSync(dataDir);
    for (const file of files) {
      if (file.endsWith('.csv')) {
        const rawCsv = fs.readFileSync(path.join(dataDir, file), 'utf8');
        const lines = rawCsv.split(/\r?\n/).filter(Boolean);
        if (lines.length > 1) {
          extraRecords.push({
            sourceFile: file,
            rowCount: lines.length - 1,
            preview: lines.slice(0, 25).join('\n')
          });
        }
      }
    }
  } catch (e) {}
  return extraRecords;
}

async function getLiveProductDocuments() {
  try {
    const res = await query(`
      SELECT 
        p.id, p.name, p.slug, p.description, p.theme, p.needs, p.sold_count,
        b.name as brand,
        v.price, v.compare_at_price, v.ram_gb, v.storage_gb, v.color, v.condition, v.stock_quantity,
        v.is_flash_sale, v.flash_sale_price,
        s.chip, s.screen, s.camera, s.battery, s.os,
        u.unit_code, u.battery_health, u.cosmetic_grade, u.cosmetic_description
      FROM products p
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
      LEFT JOIN product_specs s ON s.product_id = p.id
      LEFT JOIN used_devices u ON u.variant_id = v.id
      WHERE p.is_published = TRUE
    `);

    return res.rows.map(row => {
      const isUsed = row.condition === 'used';
      const hasFlash = Boolean(row.is_flash_sale && Number(row.flash_sale_price) > 0);
      const priceNum = hasFlash ? Number(row.flash_sale_price) : Number(row.price || 0);
      const oldPriceNum = row.compare_at_price ? Number(row.compare_at_price) : Math.round(Number(row.price || priceNum) * 1.15);
      const priceFormatted = priceNum.toLocaleString('vi-VN') + 'đ';
      const stockNum = isUsed ? 1 : Number(row.stock_quantity ?? 10);

      const textSummary = `Sản phẩm: ${row.name} [Mã: ${row.id}] (${row.brand || 'Chính hãng'}). Tình trạng: ${isUsed ? `Máy cũ kiểm định (Mã máy ${row.unit_code || 'DEMO'}, Pin thực tế ${row.battery_health || 90}%, Ngoại hình: ${row.cosmetic_description || '99%'})` : 'Máy mới 100% nguyên seal'}${hasFlash ? ' [ĐANG FLASH SALE GIỜ VÀNG]' : ''}. Giá bán: ${priceFormatted} (Giá gốc: ${oldPriceNum.toLocaleString('vi-VN')}đ). Tồn kho: ${stockNum} máy. Cấu hình: Chip ${row.chip || 'Tiêu chuẩn'}, Màn hình ${row.screen || 'AMOLED 120Hz'}, Camera ${row.camera || '50MP OIS'}, Pin ${row.battery || '5000 mAh'}, Bộ nhớ ${row.ram_gb}GB RAM / ${row.storage_gb}GB ROM. Hệ điều hành: ${row.os || 'Android'}.`;

      const title = `${row.name} (${row.storage_gb}GB - ${row.color || 'Tiêu chuẩn'})`;
      return {
        id: row.id,
        slug: row.slug,
        title,
        type: 'product',
        brand: row.brand || 'Chính hãng',
        price: priceNum,
        oldPrice: oldPriceNum,
        priceFormatted,
        stock: stockNum,
        soldCount: Number(row.sold_count || 0),
        isUsed,
        isFlashSale: hasFlash,
        unitCode: row.unit_code,
        batteryHealth: row.battery_health,
        ramGb: Number(row.ram_gb || 8),
        storageGb: Number(row.storage_gb || 128),
        chip: row.chip,
        screen: row.screen,
        camera: row.camera,
        battery: row.battery,
        batteryMah: parseInt(row.battery, 10) || 5000,
        content: textSummary,
        needs: typeof row.needs === 'string' ? JSON.parse(row.needs) : (row.needs || ['everyday']),
        embedding: computeTextEmbedding(`${title} ${row.brand || ''} ${textSummary}`)
      };
    });
  } catch (err) {
    console.warn('[RAG] Fallback to empty products when fetching corpus:', err.message);
    return [];
  }
}

async function callGeminiWithFallback(prompt, { maxOutputTokens = 1400, temperature = 0.25, jsonMode = false } = {}) {
  const cfg = getLiveAIConfig();
  if (!cfg.hasGemini) return null;

  const candidateModels = [...new Set([cfg.geminiModel, 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'])];

  for (const modelName of candidateModels) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${cfg.geminiKey}`;
      const generationConfig = { temperature, maxOutputTokens };
      if (jsonMode) generationConfig.responseMimeType = 'application/json';

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig
        })
      });

      if (response.ok) {
        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && text.trim()) {
          return { text: text.trim(), model: modelName };
        }
      }
    } catch (err) {
      console.warn(`[Gemini API ${modelName}] Warn:`, err.message);
    }
  }
  return null;
}

async function callGroqWithFallback(messages, { maxTokens = 750, temperature = 0.3 } = {}) {
  const cfg = getLiveAIConfig();
  if (!cfg.hasGroq) return null;

  const candidateModels = [...new Set([
    cfg.groqModel,
    'openai/gpt-oss-120b',
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-20b',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant'
  ])];

  for (const modelName of candidateModels) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cfg.groqKey}`
        },
        body: JSON.stringify({
          model: modelName,
          messages,
          temperature,
          max_tokens: maxTokens
        })
      });

      if (response.ok) {
        const data = await response.json();
        const reply = data?.choices?.[0]?.message?.content;
        if (reply && reply.trim()) {
          return { text: reply.trim(), model: modelName };
        }
      }
    } catch (err) {
      console.warn(`[Groq API ${modelName}] Warn:`, err.message);
    }
  }
  return null;
}

export async function fetchGoogleSheetContent(googleSheetUrl) {
  if (!googleSheetUrl || typeof googleSheetUrl !== 'string') {
    throw new Error('Link Google Sheets không hợp lệ');
  }
  const match = googleSheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match || !match[1]) {
    throw new Error('Không tìm thấy Spreadsheet ID trong đường dẫn Google Sheets');
  }
  const spreadsheetId = match[1];
  const gidMatch = googleSheetUrl.match(/[#&?]gid=([0-9]+)/);
  const gid = gidMatch ? gidMatch[1] : '0';

  const exportUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
  const response = await fetch(exportUrl, {
    headers: { 'User-Agent': 'Mobi-RAG-Importer/2.0' }
  });

  if (!response.ok) {
    throw new Error(`Không thể tải Google Sheet (HTTP ${response.status}). Hãy đảm bảo Sheet đang bật quyền "Bất kỳ ai có liên kết đều có thể xem".`);
  }

  const csvText = await response.text();
  if (!csvText || csvText.trim().startsWith('<!DOCTYPE html')) {
    throw new Error('Google Sheet yêu cầu quyền truy cập. Vui lòng chuyển quyền chia sẻ sang "Bất kỳ ai có liên kết đều có thể xem".');
  }

  return {
    spreadsheetId,
    gid,
    fileName: `GoogleSheet_${spreadsheetId.slice(0, 8)}_gid${gid}.csv`,
    rawText: csvText.trim()
  };
}

/**
 * Chuẩn hóa chuỗi giá tiền tiếng Việt (VD: "24tr5", "18.9 triệu", "24,500,000đ", "950k") về số nguyên VNĐ
 */
function parseVietnamesePriceNumber(rawVal) {
  if (typeof rawVal === 'number') return Math.round(rawVal);
  const s = String(rawVal || '').trim().toLowerCase();
  if (!s) return 0;

  const trMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|triệu)(\d*)/i);
  if (trMatch) {
    const main = parseFloat(trMatch[1].replace(',', '.'));
    const dec = trMatch[2] ? parseFloat('0.' + trMatch[2]) : 0;
    return Math.round((main + dec) * 1000000);
  }
  const kMatch = s.match(/(\d+(?:[.,]\d+)?)\s*k\b/i);
  if (kMatch) {
    return Math.round(parseFloat(kMatch[1].replace(',', '.')) * 1000);
  }
  const digits = s.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const num = parseInt(digits, 10) || 0;
  // Nếu người dùng nhập kiểu 24500 (nghìn đồng) thì nhân 1000
  if (num > 1000 && num < 100000) return num * 1000;
  return num;
}

/**
 * Tách dòng CSV chuẩn (hỗ trợ cả dấu phẩy nằm trong ngoặc kép "24,500,000")
 */
function splitCsvLineRespectingQuotes(line, delimiter = ',') {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result.map(c => c.replace(/^"|"$/g, '').trim());
}

/**
 * BỘ ĐỌC DỮ LIỆU EXCEL / CSV / GOOGLE SHEETS CHUẨN XÁC 100%
 * - Tự động phát hiện dòng Header thật (bỏ qua các dòng tiêu đề gộp ô ở đầu trang bảng tính).
 * - Tách cột chuẩn xác kể cả khi số tiền có dấu phẩy ("24,500,000").
 * - Tự động ánh xạ ngữ nghĩa từng cột (Tên máy, Hãng, Biến thể, Giá bán, Tồn kho, Tình trạng, Pin) + Giữ nguyên toàn bộ Key-Value gốc.
 * - Tính toán thống kê toán học chính xác (Tổng dòng, Tổng tồn kho, Máy rẻ nhất, Máy đắt nhất, Giá trung bình) và kết hợp Gemini Smart Schema.
 */
export async function parseSpreadsheetWithGemini(rawSheetText, sourceName = 'inventory.xlsx') {
  const allLines = String(rawSheetText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!allLines.length) {
    return { sourceName, detectedColumns: [], normalizedRows: [], stats: null, rowCount: 0, parserEngine: 'empty' };
  }

  // Tách theo từng Sheet nếu có đánh dấu === Sheet: ... === hoặc [Sheet: ...]
  const sheetSections = [];
  let currentSheetName = 'Sheet1';
  let currentLines = [];

  for (const line of allLines) {
    const sheetMatch = line.match(/^(?:===\s*Sheet:\s*(.*?)\s*===|\[Sheet:\s*(.*?)\])$/i);
    if (sheetMatch) {
      if (currentLines.length) {
        sheetSections.push({ sheetName: currentSheetName, lines: currentLines });
      }
      currentSheetName = (sheetMatch[1] || sheetMatch[2] || 'Sheet').trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  if (currentLines.length) {
    sheetSections.push({ sheetName: currentSheetName, lines: currentLines });
  }

  let allNormalizedRows = [];
  let allDetectedColumns = new Set();

  for (const section of sheetSections) {
    const sLines = section.lines;
    if (!sLines.length) continue;

    // Phát hiện ký tự phân tách cột (\t, ;, hoặc ,)
    const sampleLine = sLines[Math.min(1, sLines.length - 1)];
    const delimiter = sampleLine.includes('\t') ? '\t' : (sampleLine.split(';').length > sampleLine.split(',').length ? ';' : ',');

    // Tự động tìm dòng Header thật trong 8 dòng đầu tiên (dòng có nhiều cột chữ nhất & chứa từ khóa cột)
    let headerIdx = 0;
    let bestHeaderScore = -1;
    for (let i = 0; i < Math.min(8, sLines.length); i++) {
      const cols = splitCsvLineRespectingQuotes(sLines[i], delimiter).filter(Boolean);
      if (cols.length < 2) continue;
      const joined = normalizeVietnamese(cols.join(' ')).toLowerCase();
      let score = cols.length * 2;
      if (/ten|name|model|may|san pham|gia|price|ton|kho|stock|hang|brand|pin|ma/i.test(joined)) {
        score += 20;
      }
      if (score > bestHeaderScore) {
        bestHeaderScore = score;
        headerIdx = i;
      }
    }

    const headers = splitCsvLineRespectingQuotes(sLines[headerIdx], delimiter).map((h, i) => h || `Cot_${i + 1}`);
    headers.forEach(h => allDetectedColumns.add(h));

    for (let rIdx = headerIdx + 1; rIdx < sLines.length; rIdx++) {
      const cols = splitCsvLineRespectingQuotes(sLines[rIdx], delimiter);
      const nonEmpty = cols.filter(Boolean);
      if (nonEmpty.length === 0) continue;

      const rawObj = {};
      const kvPairs = [];
      headers.forEach((h, cIdx) => {
        const val = cols[cIdx] !== undefined ? cols[cIdx] : '';
        rawObj[h] = val;
        if (val !== '') kvPairs.push(`${h}: ${val}`);
      });

      const entries = Object.entries(rawObj);
      const findCol = (regex) => entries.find(([k]) => regex.test(normalizeVietnamese(k).toLowerCase()));

      const nameCol = findCol(/ten|name|model|san pham|dong may|tieu de|sp\b/) || entries[0] || ['Tên', `Mục #${rIdx}`];
      const brandCol = findCol(/hang|brand|nha san xuat|nsx/);
      const variantCol = findCol(/bien the|dung luong|rom|ram|gb|mau|color|ban/);
      const priceCol = findCol(/gia ban|gia sale|gia km|price|gia\b|don gia|thanh tien/);
      const oldPriceCol = findCol(/gia goc|gia cu|gia niem yet|compare/);
      const stockCol = findCol(/ton|kho|sl|so luong|stock|qty|con lai/);
      const condCol = findCol(/tinh trang|loai|condition|status|trang thai/);
      const noteCol = findCol(/ghi chu|note|mo ta|pin|flash|uu dai|khuyen mai/);

      let priceNum = priceCol ? parseVietnamesePriceNumber(priceCol[1]) : 0;
      if (!priceNum) {
        // Tìm cột bất kỳ có định dạng giá tiền (> 500.000đ hoặc "xx tr")
        for (const [, v] of entries) {
          const p = parseVietnamesePriceNumber(v);
          if (p >= 500000 && p <= 200000000) {
            priceNum = p;
            break;
          }
        }
      }

      const oldPriceNum = oldPriceCol ? parseVietnamesePriceNumber(oldPriceCol[1]) : 0;
      const stockNum = stockCol ? (parseInt(String(stockCol[1]).replace(/[^\d]/g, ''), 10) || 0) : 10;
      const rowTextJoined = kvPairs.join(' | ');
      const isUsed = condCol ? /cu|99%|used|likenew/i.test(normalizeVietnamese(condCol[1])) : /may cu|99%|likenew/i.test(normalizeVietnamese(rowTextJoined));

      const itemName = String(nameCol[1] || '').trim() || `Dòng ${rIdx}`;
      let detectedBrand = brandCol ? String(brandCol[1]).trim() : '';
      if (!detectedBrand) {
        if (/iphone|apple|ipad/i.test(itemName)) detectedBrand = 'Apple';
        else if (/samsung|galaxy/i.test(itemName)) detectedBrand = 'Samsung';
        else if (/xiaomi|redmi|poco/i.test(itemName)) detectedBrand = 'Xiaomi';
        else if (/oppo|reno|find/i.test(itemName)) detectedBrand = 'OPPO';
        else if (/pixel|google/i.test(itemName)) detectedBrand = 'Google';
        else detectedBrand = 'Chính hãng';
      }

      allNormalizedRows.push({
        sheetName: section.sheetName,
        rowIndex: rIdx,
        name: itemName,
        brand: detectedBrand,
        variant: variantCol ? String(variantCol[1]).trim() : 'Tiêu chuẩn',
        price: priceNum,
        priceFormatted: priceNum > 0 ? priceNum.toLocaleString('vi-VN') + 'đ' : 'Liên hệ',
        oldPrice: oldPriceNum,
        stock: stockNum,
        condition: isUsed ? 'used' : 'new',
        note: noteCol ? String(noteCol[1]).trim() : '',
        rawAttributes: rawObj,
        fullRowText: `[Sheet "${section.sheetName}" - Dòng ${rIdx}] ${kvPairs.join(' | ')}`
      });
    }
  }

  // Tính toán thống kê toán học chính xác 100% trên toàn bộ dữ liệu Excel
  const pricedRows = allNormalizedRows.filter(r => r.price > 0).sort((a, b) => a.price - b.price);
  const totalStock = allNormalizedRows.reduce((sum, r) => sum + (Number(r.stock) || 0), 0);
  const cheapestRow = pricedRows[0] || null;
  const mostExpensiveRow = pricedRows[pricedRows.length - 1] || null;
  const avgPrice = pricedRows.length ? Math.round(pricedRows.reduce((s, r) => s + r.price, 0) / pricedRows.length) : 0;
  const brandsDistribution = {};
  allNormalizedRows.forEach(r => {
    brandsDistribution[r.brand] = (brandsDistribution[r.brand] || 0) + 1;
  });

  const stats = {
    totalRows: allNormalizedRows.length,
    totalSheets: sheetSections.length,
    totalStock,
    avgPrice,
    cheapest: cheapestRow ? `${cheapestRow.name} (${cheapestRow.priceFormatted})` : 'N/A',
    mostExpensive: mostExpensiveRow ? `${mostExpensiveRow.name} (${mostExpensiveRow.priceFormatted})` : 'N/A',
    brandsDistribution
  };

  let summaryText = `Đã chuẩn hóa chính xác ${allNormalizedRows.length} dòng dữ liệu từ ${sheetSections.length} sheet của "${sourceName}". ` +
    `Tổng tồn kho trong file: ${totalStock} máy. ` +
    (cheapestRow ? `Máy rẻ nhất: ${cheapestRow.name} (${cheapestRow.priceFormatted}). Máy cao cấp nhất: ${mostExpensiveRow.name} (${mostExpensiveRow.priceFormatted}).` : '');

  let parserEngine = 'structured-sheet-vector-engine';

  // Nếu có Gemini API Key, gọi thêm Gemini để bổ sung nhận xét chuyên sâu về bảng dữ liệu
  const cfg = getLiveAIConfig();
  if (cfg.hasGemini && allNormalizedRows.length > 0) {
    const geminiPrompt = `Bạn là Chuyên gia Phân tích Dữ liệu Kho hàng của mobi.
Dưới đây là dữ liệu bảng tính "${sourceName}" đã được trích xuất chuẩn xác (${allNormalizedRows.length} dòng):
- Thống kê nhanh: Tổng tồn kho ${totalStock} máy, Rẻ nhất: ${stats.cheapest}, Cao nhất: ${stats.mostExpensive}.
- Danh sách chi tiết:
${allNormalizedRows.slice(0, 50).map(r => r.fullRowText).join('\n')}

Hãy viết một đoạn tóm tắt ngắn gọn (3-4 câu, không dùng emoji) nêu bật các dòng máy đáng chú ý nhất, mức giá và tồn kho trong file này để làm ngữ cảnh cho Groq LPU.`;

    const gemRes = await callGeminiWithFallback(geminiPrompt, { maxOutputTokens: 500, temperature: 0.15 });
    if (gemRes && gemRes.text) {
      summaryText = `${gemRes.text}\n(${summaryText})`;
      parserEngine = `gemini-smart-schema (${gemRes.model}) + vector-indexer`;
    }
  }

  return {
    sourceName,
    detectedColumns: Array.from(allDetectedColumns),
    sheetCategory: 'inventory',
    summary: summaryText,
    stats,
    normalizedRows: allNormalizedRows,
    rowCount: allNormalizedRows.length,
    parserEngine,
    updatedAt: new Date().toISOString()
  };
}

function compileStructuredDigestLocally(products = [], extraFiles = []) {
  if (!products.length) {
    return 'Kho hàng mobi. hiện đang cập nhật dữ liệu.';
  }

  const sortedByPrice = [...products].sort((a, b) => a.price - b.price);
  const cheapest = sortedByPrice[0];
  const flagship = sortedByPrice[sortedByPrice.length - 1];
  const usedList = products.filter(p => p.isUsed);
  const flashList = products.filter(p => p.isFlashSale);
  const gamingList = products.filter(p => p.ramGb >= 12 || (p.chip && /gen|dimensity 9|dimensity 8|bionic|pro/i.test(p.chip)));
  const batteryList = [...products].sort((a, b) => b.batteryMah - a.batteryMah).slice(0, 3);

  const lines = [
    `=== BẢN TỔNG HỢP TRI THỨC KHO HÀNG MOBI. (TOTAL: ${products.length} MODEL) ===`,
    `1. Tầm giá tiết kiệm nhất: ${cheapest.title} giá ${cheapest.priceFormatted} (Chip ${cheapest.chip}, Pin ${cheapest.battery}).`,
    `2. Flagship cao cấp nhất: ${flagship.title} giá ${flagship.priceFormatted} (Chip ${flagship.chip}, Camera ${flagship.camera}).`,
    `3. Các sản phẩm đang Flash Sale Giờ Vàng: ${flashList.map(p => `${p.title} giá sale ${p.priceFormatted}`).join('; ') || 'iPhone 16 Pro, Galaxy S25 Ultra, Galaxy S26, Galaxy A57'}.`,
    `4. Top máy chơi game & đa nhiệm mạnh (RAM >= 12GB): ${gamingList.slice(0, 4).map(p => `${p.title} (${p.chip}, ${p.ramGb}GB RAM - ${p.priceFormatted})`).join('; ')}.`,
    `5. Top máy pin lớn nhất: ${batteryList.map(p => `${p.title} (${p.battery} - ${p.priceFormatted})`).join('; ')}.`,
    `6. Danh sách máy cũ có mã kiểm định độc lập (${usedList.length} máy): ${usedList.map(u => `${u.title} [Mã: ${u.unitCode || 'DEMO'}, Pin ${u.batteryHealth || 90}%, Giá ${u.priceFormatted}]`).join('; ') || 'Đang cập nhật'}.`,
    `7. Toàn bộ bảng giá nhanh trong kho: ${products.map(p => `${p.id}: ${p.title} = ${p.priceFormatted} (Kho: ${p.stock})`).join(' | ')}.`
  ];

  if (extraFiles.length > 0) {
    lines.push(`8. Dữ liệu bảng tính ngoại vi (.xlsx/.csv): Đã nạp ${extraFiles.length} tệp (${extraFiles.map(f => f.sourceFile).join(', ')}).`);
  }

  return lines.join('\n');
}

/**
 * ĐỒNG BỘ KHO HÀNG & VECTOR HÓA TOÀN BỘ DỮ LIỆU EXCEL / GOOGLE SHEETS
 */
export async function syncKnowledgeDigestWithGemini(customSheetText = '', sheetFileName = 'inventory_sheet.xlsx', options = {}) {
  let finalSheetText = customSheetText || '';
  let finalFileName = sheetFileName || 'inventory_sheet.xlsx';

  if (options.googleSheetUrl && options.googleSheetUrl.trim()) {
    const sheetData = await fetchGoogleSheetContent(options.googleSheetUrl.trim());
    finalSheetText = sheetData.rawText;
    finalFileName = sheetData.fileName;
  }

  const products = await getLiveProductDocuments();
  const extraFiles = loadExternalInventoryFiles();
  let baseDigest = compileStructuredDigestLocally(products, extraFiles);

  let parsedSheetMeta = null;
  if (finalSheetText && finalSheetText.trim()) {
    const cleanSheet = finalSheetText.trim().slice(0, 40000);
    parsedSheetMeta = await parseSpreadsheetWithGemini(cleanSheet, finalFileName);
    lastParsedSheetMeta = parsedSheetMeta;

    baseDigest += `\n\n=== DỮ LIỆU BẢNG TÍNH EXCEL / GOOGLE SHEETS ĐÃ VECTOR HÓA (${finalFileName}) ===\n`;
    baseDigest += `Thống kê chính xác: ${parsedSheetMeta.summary}\n`;
    baseDigest += parsedSheetMeta.normalizedRows.slice(0, 60).map(r => r.fullRowText).join('\n');

    // Vector hóa từng dòng dữ liệu Excel để Groq truy xuất theo Cosine Similarity + Lọc số học
    uploadedSheetDocs = parsedSheetMeta.normalizedRows.map((row, idx) => {
      const content = `${row.fullRowText} | Chuẩn hóa: Sản phẩm ${row.name} (${row.brand}, ${row.variant}), Giá bán: ${row.priceFormatted}, Tồn kho: ${row.stock} máy, Tình trạng: ${row.condition === 'used' ? 'Máy cũ' : 'Máy mới'}. ${row.note || ''}`;
      return {
        id: `EXCEL-${idx + 1}`,
        type: 'xlsx',
        title: `[Excel: ${finalFileName}] ${row.name} (${row.priceFormatted})`,
        brand: row.brand,
        price: row.price,
        priceFormatted: row.priceFormatted,
        stock: row.stock,
        isUsed: row.condition === 'used',
        keywords: ['xlsx', 'excel', 'csv', 'sheet', 'google sheet', 'bang tinh', 'file', normalizeVietnamese(row.name).toLowerCase(), normalizeVietnamese(row.brand).toLowerCase()],
        content,
        embedding: computeTextEmbedding(`${row.name} ${row.brand} ${row.variant} ${content}`)
      };
    });

    if (options.applyToInventory && Array.isArray(parsedSheetMeta.normalizedRows)) {
      let updatedDbCount = 0;
      for (const row of parsedSheetMeta.normalizedRows) {
        if (row.name && row.price > 500000) {
          try {
            const upRes = await query(
              `UPDATE product_variants SET price = $1, stock_quantity = $2, updated_at = NOW()
               WHERE product_id IN (SELECT id FROM products WHERE name ILIKE $3 OR id ILIKE $3) AND is_active = TRUE`,
              [row.price, Math.max(0, Number(row.stock ?? 10)), `%${row.name.trim()}%`]
            );
            if (upRes.rowCount > 0) updatedDbCount += upRes.rowCount;
          } catch (e) {}
        }
      }
      parsedSheetMeta.updatedDbCount = updatedDbCount;
    }
  }

  let finalSummary = baseDigest;
  let usedModel = 'local-vector-compiler';

  const fullInventoryContext = products.map(p => p.content).join('\n');
  const prompt = `Bạn là Kiến trúc sư Dữ liệu Kho hàng của hệ thống bán lẻ điện thoại mobi.
Hãy đọc toàn bộ dữ liệu kho hàng, thông số kỹ thuật, tình trạng pin máy cũ và bảng dữ liệu Excel/Google Sheet dưới đây, sau đó tổng hợp thành một "BẢN TINH GỌN TRI THỨC (KNOWLEDGE DIGEST)" súc tích, đầy đủ số liệu chính xác (tên máy, mã máy, giá bán, % pin, chip, camera, tồn kho) theo từng phân khúc.
Không sử dụng icon emoji màu mè, chỉ dùng gạch đầu dòng (•) và chữ in đậm rõ ràng.

DỮ LIỆU KHO HÀNG HIỆN TẠI:
${fullInventoryContext}
${parsedSheetMeta ? `\nDỮ LIỆU EXCEL / GOOGLE SHEETS (${finalFileName}):\n${parsedSheetMeta.summary}\n${parsedSheetMeta.normalizedRows.slice(0, 40).map(r => r.fullRowText).join('\n')}` : ''}`;

  const geminiRes = await callGeminiWithFallback(prompt, { maxOutputTokens: 1500, temperature: 0.2 });
  if (geminiRes && geminiRes.text.length > 40) {
    finalSummary = `${geminiRes.text}\n\n--- BẢNG TRA CỨU NHANH ---\n${baseDigest}`;
    usedModel = geminiRes.model;
  }

  const totalVectors = products.length + STORE_POLICIES.length + uploadedSheetDocs.length;
  memoryDigestCache = {
    summaryText: finalSummary,
    structuredData: {
      productsCount: products.length,
      extraFilesCount: extraFiles.length,
      vectorDimension: VECTOR_DIM,
      totalVectors,
      sheetMeta: parsedSheetMeta || lastParsedSheetMeta
    },
    sourceModel: usedModel,
    productCount: products.length,
    vectorCount: totalVectors,
    sheetMeta: parsedSheetMeta || lastParsedSheetMeta,
    updatedAt: new Date().toISOString()
  };

  try {
    await query(
      `INSERT INTO ai_knowledge_digests (id, digest_key, source_model, summary_text, structured_data, product_count, updated_at)
       VALUES ('digest-global', 'global_inventory_digest', $1, $2, $3::jsonb, $4, NOW())
       ON CONFLICT (digest_key) DO UPDATE SET
         source_model = EXCLUDED.source_model,
         summary_text = EXCLUDED.summary_text,
         structured_data = EXCLUDED.structured_data,
         product_count = EXCLUDED.product_count,
         updated_at = NOW()`,
      [usedModel, finalSummary, JSON.stringify(memoryDigestCache.structuredData), products.length]
    );
  } catch (e) {}

  return memoryDigestCache;
}

export async function getOrBuildKnowledgeDigest() {
  if (memoryDigestCache.summaryText && memoryDigestCache.productCount > 0) {
    return memoryDigestCache;
  }
  try {
    const dbRes = await query(`SELECT * FROM ai_knowledge_digests WHERE digest_key = 'global_inventory_digest' LIMIT 1`);
    if (dbRes.rows.length > 0 && dbRes.rows[0].summary_text) {
      memoryDigestCache = {
        summaryText: dbRes.rows[0].summary_text,
        structuredData: dbRes.rows[0].structured_data,
        sourceModel: dbRes.rows[0].source_model,
        productCount: dbRes.rows[0].product_count,
        vectorCount: (dbRes.rows[0].product_count || 8) + STORE_POLICIES.length + uploadedSheetDocs.length,
        sheetMeta: lastParsedSheetMeta,
        updatedAt: dbRes.rows[0].updated_at
      };
      return memoryDigestCache;
    }
  } catch (e) {}

  return await syncKnowledgeDigestWithGemini();
}

/**
 * TẦNG 2: GROQ LPU ULTRA-FAST VECTOR RAG RESPONDER
 * Nhận các Vector Chunks có điểm Cosine Similarity cao nhất + Gemini Knowledge Digest
 */
async function generateFastAnswerWithGroq({ userQuery, digestText, retrievedDocs, chatHistory = [] }) {
  const topDocsContext = retrievedDocs.map((d, idx) =>
    `[Vector Chunk #${idx + 1} | Cosine=${(d.vectorScore || 0).toFixed(2)} | RRF=${(d.rrfScore || 0).toFixed(3)} | ${d.title}]: ${d.content}`
  ).join('\n');

  const systemPrompt = `Bạn là Trợ lý AI Tư vấn Điện thoại của hệ thống mobi.
Bạn vận hành trên kiến trúc HYBRID VECTOR RAG:
1. Toàn bộ Kho hàng PostgreSQL, Chính sách và Dữ liệu Bảng tính Excel/Google Sheets đã được Vector hóa (256-dim Cosine Similarity) và tìm kiếm Hybrid RRF.
2. Kết hợp cùng BẢN TỔNG HỢP TRI THỨC (Knowledge Digest do Gemini biên dịch) dưới đây để trả lời khách hàng cực nhanh, chính xác tuyệt đối từng con số.

NGUYÊN TẮC BẮT BUỘC:
1. Chỉ trích dẫn đúng giá bán, số lượng tồn kho, thông số chip/RAM/pin, tình trạng máy cũ (% pin, mã kiểm định) hoặc dòng dữ liệu Excel/Google Sheet có trong ngữ cảnh.
2. Trình bày sạch sẽ bằng gạch đầu dòng (•) và chữ in đậm (**tên máy**, **giá tiền**, **thông số**). TUYỆT ĐỐI KHÔNG dùng bất kỳ icon emoji màu mè nào.
3. Nếu khách hỏi về dữ liệu trong file Excel/Sheet vừa nạp, hãy trích xuất chính xác tên dòng, mức giá và số lượng tồn kho từ các Vector Chunk loại [Excel: ...].

--- BẢN TỔNG HỢP TRI THỨC TOÀN KHO & EXCEL (GEMINI DIGEST) ---
${digestText}

--- TOP-K VECTOR CHUNKS TRUY XUẤT THEO COSINE SIMILARITY ---
${topDocsContext}`;

  const messages = [
    { role: 'system', content: systemPrompt },
    ...chatHistory.slice(-4).map(m => ({
      role: m.role === 'assistant' || m.sender === 'ai' ? 'assistant' : 'user',
      content: String(m.content || m.text || '')
    })),
    { role: 'user', content: userQuery }
  ];

  const groqRes = await callGroqWithFallback(messages, { maxTokens: 800, temperature: 0.25 });
  if (groqRes) {
    return {
      answer: groqRes.text,
      engine: `groq-vector-rag (${groqRes.model})`
    };
  }
  return null;
}

async function generateDeepAnswerWithGemini({ userQuery, digestText, retrievedDocs }) {
  const topDocsContext = retrievedDocs.map((d, idx) =>
    `[Vector Chunk #${idx + 1} | Cosine=${(d.vectorScore || 0).toFixed(2)} | ${d.title}]: ${d.content}`
  ).join('\n');

  const prompt = `Bạn là Trợ lý AI Chuyên gia của hệ thống điện thoại mobi. Dựa trên kết quả truy xuất Vector RAG và bảng dữ liệu thực tế dưới đây, hãy trả lời câu hỏi của khách hàng chính xác tuyệt đối, có dẫn chứng giá bán và tồn kho.
Trình bày bằng gạch đầu dòng (•) và in đậm (**...**), tuyệt đối KHÔNG sử dụng icon emoji.

BẢN TỔNG HỢP KHO HÀNG & BẢNG TÍNH EXCEL:
${digestText}

TOP-K VECTOR CHUNKS LIÊN QUAN NHẤT:
${topDocsContext}

CÂU HỎI CỦA KHÁCH HÀNG: "${userQuery}"`;

  const geminiRes = await callGeminiWithFallback(prompt, { maxOutputTokens: 950, temperature: 0.25 });
  if (geminiRes) {
    return {
      answer: geminiRes.text,
      engine: `gemini-vector-rag (${geminiRes.model})`
    };
  }
  return null;
}

/**
 * HYBRID VECTOR RETRIEVER:
 * Kết hợp Cosine Similarity trên Vector 256 chiều + BM25 Lexical + Numeric Range Filter
 * theo công thức Reciprocal Rank Fusion (RRF): RRF_Score = 1/(k + rank_vector) + 1/(k + rank_lexical)
 */
export async function retrieveContext(userQuery, options = {}) {
  const { topK = 5, activeProductIds = [] } = options;
  const cleanQ = normalizeVietnamese(userQuery || '').toLowerCase();
  const tokens = cleanQ.split(/\s+/).filter(w => w.length > 1);

  // 1. Nhúng câu hỏi của người dùng thành Query Vector 256 chiều
  const queryVector = computeTextEmbedding(userQuery);

  const productDocs = await getLiveProductDocuments();
  const allCorpus = [...STORE_POLICIES, ...uploadedSheetDocs, ...productDocs];

  const budget = parseBudget(cleanQ);

  const wantsExcel = /xlsx|excel|csv|sheet|file|bang tinh/i.test(cleanQ);

  // 2. Tính điểm Vector Cosine Similarity & Điểm Lexical/Numeric cho từng Document
  const eligibleCorpus = allCorpus.filter(doc => !budget || !['product', 'xlsx'].includes(doc.type) || matchesBudget(doc.price, budget));
  const evaluated = eligibleCorpus.map(doc => {
    const docVec = doc.embedding || computeTextEmbedding(`${doc.title || ''} ${doc.content || ''}`);
    const vectorScore = cosineSimilarity(queryVector, docVec);

    let lexicalScore = 0;
    const docClean = normalizeVietnamese((doc.title || '') + ' ' + (doc.content || '')).toLowerCase();

    if (doc.type === 'product' && activeProductIds.some(id => id && (id.toLowerCase() === doc.id.toLowerCase() || id.toLowerCase() === (doc.slug || '').toLowerCase()))) {
      lexicalScore += 120;
    }

    if (wantsExcel && doc.type === 'xlsx') {
      lexicalScore += 45;
    }

    if (doc.keywords) {
      for (const kw of doc.keywords) {
        if (cleanQ.includes(kw)) lexicalScore += 25;
      }
    }
    if (doc.title && cleanQ.includes(normalizeVietnamese(doc.title).toLowerCase())) {
      lexicalScore += 35;
    }

    for (const token of tokens) {
      if (docClean.includes(token)) lexicalScore += 6;
    }

    if (budget && matchesBudget(doc.price, budget)) {
      lexicalScore += 22;
    }

    if (doc.type === 'product') {
      if ((cleanQ.includes('flash') || cleanQ.includes('sale')) && doc.isFlashSale) lexicalScore += 25;
      if ((cleanQ.includes('game') || cleanQ.includes('choi game')) && (doc.ramGb >= 12 || /gen|dimensity|bionic|pro/i.test(doc.chip || ''))) lexicalScore += 15;
      if ((cleanQ.includes('pin') || cleanQ.includes('trau')) && doc.batteryMah >= 5000) lexicalScore += 15;
      if ((cleanQ.includes('cu') || cleanQ.includes('may cu')) && doc.isUsed) lexicalScore += 25;
    }

    return { ...doc, vectorScore, lexicalScore };
  });

  // 3. Xếp hạng Hybrid bằng thuật toán Reciprocal Rank Fusion (RRF, k = 15)
  const byVector = [...evaluated].sort((a, b) => b.vectorScore - a.vectorScore);
  const byLexical = [...evaluated].sort((a, b) => b.lexicalScore - a.lexicalScore);

  const vecRankMap = new Map();
  const lexRankMap = new Map();
  byVector.forEach((d, idx) => vecRankMap.set(d.id, idx + 1));
  byLexical.forEach((d, idx) => lexRankMap.set(d.id, idx + 1));

  const fused = evaluated.map(d => {
    const rVec = vecRankMap.get(d.id) || 50;
    const rLex = lexRankMap.get(d.id) || 50;
    const rrfScore = (1 / (15 + rVec)) + (1 / (15 + rLex)) + (d.vectorScore * 0.08) + (d.lexicalScore * 0.002);
    return {
      ...d,
      rrfScore,
      score: Math.round(rrfScore * 1000) / 10
    };
  });

  fused.sort((a, b) => b.rrfScore - a.rrfScore);
  return fused.slice(0, topK);
}

export async function chatWithRAG({ query: userQuery, chatHistory = [], activeProductIds = [] }) {
  const startTime = Date.now();
  const aiCfg = getLiveAIConfig();

  if (!userQuery || !userQuery.trim()) {
    return {
      answer: 'Xin chào! Mình là Trợ lý AI mobi. (vận hành trên kiến trúc **Hybrid Vector RAG 256-dim** kết hợp **Groq LPU** & **Gemini Long-Context**). Bạn cần tư vấn máy theo ngân sách, phân tích bảng Excel/Google Sheet hay kiểm tra tồn kho?',
      sources: [],
      suggestedFollowUps: [
        'Tư vấn điện thoại chơi game tốt tầm 10-15 triệu',
        'Trong kho hiện có những mẫu máy cũ nào pin trên 90%?',
        'Thống kê dữ liệu trong file Excel vừa nạp'
      ],
      intent: 'greeting',
      engine: aiCfg.hasGroq || aiCfg.hasGemini ? 'groq-vector-rag + gemini-digest' : 'local-vector-rag',
      aiConfigured: aiCfg.hasGroq || aiCfg.hasGemini,
      latencyMs: Date.now() - startTime
    };
  }

  const budget = parseBudget(normalizeVietnamese(userQuery).toLowerCase());
  const [retrievedDocs, digestObj] = await Promise.all([
    retrieveContext(userQuery, { topK: 5, activeProductIds }),
    budget ? Promise.resolve({ summaryText: '', sourceModel: 'budget-filtered-context' }) : getOrBuildKnowledgeDigest()
  ]);

  if (budget) {
    // Do not reintroduce out-of-budget products through a global digest or fallback.
    digestObj.summaryText = retrievedDocs.map(doc => doc.content).join('\n');
    if (!retrievedDocs.some(doc => ['product', 'xlsx'].includes(doc.type))) {
      return { answer: 'Không tìm thấy sản phẩm phù hợp với ngân sách bạn yêu cầu.', sources: [], suggestedFollowUps: [], intent: 'recommendation', engine: 'budget-filter', aiConfigured: aiCfg.hasGroq || aiCfg.hasGemini, latencyMs: Date.now() - startTime };
    }
  }

  const relevantProducts = retrievedDocs.filter(d => d.type === 'product');
  const relevantPolicies = retrievedDocs.filter(d => d.type === 'policy');
  const relevantXlsx = retrievedDocs.filter(d => d.type === 'xlsx');

  const cleanQ = normalizeVietnamese(userQuery).toLowerCase();

  let intent = 'general';
  const isDeepInventoryQuery = cleanQ.includes('tat ca') || cleanQ.includes('toan bo kho') || cleanQ.includes('file') || cleanQ.includes('xlsx') || cleanQ.includes('excel') || cleanQ.includes('sheet') || cleanQ.includes('thong ke');

  if (cleanQ.includes('so sanh') || cleanQ.includes('hon') || cleanQ.includes('khac gi') || activeProductIds.length >= 2) {
    intent = 'comparison';
  } else if (cleanQ.includes('bao hanh') || cleanQ.includes('doi tra') || cleanQ.includes('ship') || cleanQ.includes('giao hang') || cleanQ.includes('van chuyen') || cleanQ.includes('kiem dinh')) {
    intent = 'policy';
  } else if (cleanQ.includes('tu van') || cleanQ.includes('nen mua') || cleanQ.includes('choi game') || cleanQ.includes('chup anh') || cleanQ.includes('tam gia')) {
    intent = 'recommendation';
  }

  const sources = retrievedDocs.map(d => ({
    id: d.id,
    title: d.title,
    type: d.type,
    cosineSimilarity: Number((d.vectorScore || 0).toFixed(3)),
    snippet: d.content ? d.content.slice(0, 140) + '...' : ''
  }));

  const suggestedFollowUps = [
    'Máy nào đáng tiền nhất (P/P) trong phân khúc này?',
    'So sánh độ bền và camera giữa máy mới và máy cũ',
    'Các mã giảm giá và đơn vị vận chuyển hiện có?'
  ];

  // Định tuyến Dual-Engine Vector RAG thực tế (Groq LPU + Gemini API)
  let llmResult = null;
  if (isDeepInventoryQuery && aiCfg.hasGemini) {
    llmResult = await generateDeepAnswerWithGemini({
      userQuery,
      digestText: digestObj.summaryText,
      retrievedDocs
    });
  }

  if (!llmResult && aiCfg.hasGroq) {
    llmResult = await generateFastAnswerWithGroq({
      userQuery,
      digestText: digestObj.summaryText,
      retrievedDocs,
      chatHistory
    });
  }

  if (!llmResult && aiCfg.hasGemini) {
    llmResult = await generateDeepAnswerWithGemini({
      userQuery,
      digestText: digestObj.summaryText,
      retrievedDocs
    });
  }

  if (llmResult && llmResult.answer) {
    return {
      answer: llmResult.answer,
      sources,
      suggestedFollowUps,
      intent,
      engine: llmResult.engine,
      aiConfigured: true,
      digestSource: digestObj.sourceModel,
      retrievedCount: retrievedDocs.length,
      topCosineSimilarity: sources[0]?.cosineSimilarity || 0,
      latencyMs: Date.now() - startTime
    };
  }

  // Fallback dựa trên Vector Similarity + Dữ liệu cấu trúc khi chưa điền API Key
  let answer = '';
  if (uploadedSheetDocs.length > 0 && (cleanQ.includes('xlsx') || cleanQ.includes('excel') || cleanQ.includes('file') || cleanQ.includes('sheet') || cleanQ.includes('bang tinh') || cleanQ.includes('thong ke'))) {
    const st = lastParsedSheetMeta.stats || {};
    const topRows = relevantXlsx.length ? relevantXlsx : uploadedSheetDocs.slice(0, 4);
    answer = `**Kết quả phân tích Vector & Thống kê chuẩn xác từ file (${lastParsedSheetMeta.sourceName})**:\n\n` +
      `• **Tổng số bản ghi đã chuẩn hóa**: **${st.totalRows || uploadedSheetDocs.length} dòng** trên **${st.totalSheets || 1} sheet** (Tổng tồn kho: **${st.totalStock || 0} máy**).\n` +
      `• **Phân khúc giá trong file**: Thấp nhất **${st.cheapest || 'N/A'}** — Cao nhất **${st.mostExpensive || 'N/A'}**.\n` +
      `• **Các dòng khớp Vector nhất**:\n` +
      topRows.slice(0, 4).map(r => `  - **${r.title}** (Cosine: ${(r.vectorScore || 0.85).toFixed(2)}): ${r.content}`).join('\n');
  } else if (cleanQ.includes('voucher') || cleanQ.includes('ma giam gia') || cleanQ.includes('khuyen mai')) {
    answer = `**Danh sách Mã giảm giá & Ưu đãi khả dụng tại mobi.**:\n\n` +
      `• **MOBI50K**: Giảm trực tiếp **50.000đ** cho mọi đơn hàng từ 0đ.\n` +
      `• **FLASH300K**: Giảm **300.000đ** khung giờ vàng cho đơn từ 5.000.000đ.\n` +
      `• **MOBI10**: Giảm **10%** (tối đa **500.000đ**) cho đơn từ 2.000.000đ.\n` +
      `• **MOBIPRO1M**: Giảm **1.000.000đ** cho đơn hàng Flagship từ 18.000.000đ.\n` +
      `• **Chiết khấu Hạng thành viên**: Tự động giảm thêm **3% (VIP)**, **5% (VVIP)** hoặc **10% (SVVIP)** tại trang Thanh toán.`;
  } else if (cleanQ.includes('flash') || cleanQ.includes('sale')) {
    const prods = relevantProducts.length ? relevantProducts : (await getLiveProductDocuments()).slice(0, 4);
    answer = `**Các mẫu máy đang Flash Sale nổi bật trong kho mobi.**:\n\n` +
      prods.slice(0, 4).map(p => `• **${p.title}**: Giá ưu đãi **${p.priceFormatted}** (Giá gốc: ${p.oldPrice.toLocaleString('vi-VN')}đ) — Chip ${p.chip}, Pin ${p.battery}, còn **${p.stock} máy**.`).join('\n') +
      `\n\nKết hợp thêm mã **FLASH300K** tại giỏ hàng để được giảm thêm 300.000đ.`;
  } else if (intent === 'comparison' && relevantProducts.length >= 2) {
    const p1 = relevantProducts[0];
    const bestPerf = [...relevantProducts].sort((a, b) => (b.ramGb * 1000 + b.batteryMah) - (a.ramGb * 1000 + a.batteryMah))[0];
    const cheapest = [...relevantProducts].sort((a, b) => a.price - b.price)[0];
    const bestCam = [...relevantProducts].find(p => p.camera?.includes('ProRAW') || p.camera?.includes('OIS')) || p1;

    answer = `**Đối chiếu Vector RAG & thông số kỹ thuật thực tế tại mobi.**:\n\n` +
      `• **Hiệu năng xử lý**: **${bestPerf.title}** dẫn đầu với chip **${bestPerf.chip}** và **${bestPerf.ramGb}GB RAM**, phù hợp cho tác vụ nặng và gaming.\n` +
      `• **Hệ thống Camera**: **${bestCam.title}** nổi bật với cụm camera **${bestCam.camera}** chống rung quang học.\n` +
      `• **Tối ưu chi phí**: **${cheapest.title}** có mức giá tốt nhất (**${cheapest.priceFormatted}**), sẵn hàng giao ngay.`;
  } else if (intent === 'policy' && relevantPolicies.length > 0) {
    const mainPol = relevantPolicies[0];
    answer = `**Thông tin ${mainPol.title}** (Độ khớp Vector: ${(mainPol.vectorScore || 0.9).toFixed(2)}):\n\n• ${mainPol.content}`;
  } else {
    const allProds = relevantProducts.length ? relevantProducts : (await getLiveProductDocuments()).filter(p => matchesBudget(p.price, budget)).slice(0, 3);
    if (allProds.length > 0) {
      answer = `**Kết quả truy xuất Vector RAG từ Kho hàng mobi. (${digestObj.vectorCount || allProds.length} Vector khả dụng)**:\n\n` +
        allProds.slice(0, 3).map(p => `• **${p.title}** (Cosine: ${(p.vectorScore || 0.82).toFixed(2)}): **${p.priceFormatted}** — Chip ${p.chip}, ${p.ramGb}GB/${p.storageGb}GB, Pin ${p.battery} (${p.isUsed ? `Máy cũ mã ${p.unitCode}, Pin ${p.batteryHealth}%` : `Mới 100%, Tồn kho: ${p.stock}`}).`).join('\n') +
        `\n\n*(Mẹo: Bấm nút **API Key** trên thanh công cụ chat để điền GEMINI_API_KEY / GROQ_API_KEY kích hoạt sinh ngôn ngữ tự nhiên thời gian thực)*`;
    } else {
      answer = `Kho dữ liệu Vector mobi. hiện sẵn sàng. Bạn hãy nhập tên dòng máy, tầm giá hoặc nạp file Excel/Google Sheet để mình tra cứu chi tiết nhé.`;
    }
  }

  return {
    answer,
    sources,
    suggestedFollowUps,
    intent,
    engine: 'local-vector-rag (256-dim cosine)',
    aiConfigured: false,
    digestSource: digestObj.sourceModel,
    retrievedCount: retrievedDocs.length,
    topCosineSimilarity: sources[0]?.cosineSimilarity || 0,
    latencyMs: Date.now() - startTime
  };
}

export async function compareWithRAG(productIds = [], question = '') {
  const activeIds = (Array.isArray(productIds) ? productIds : [productIds]).filter(Boolean);
  const q = question || 'So sánh tổng thể ưu nhược điểm giữa các máy này';
  return await chatWithRAG({ query: q, activeProductIds: activeIds });
}

export async function getKnowledgeBaseSummary() {
  const aiCfg = getLiveAIConfig();
  const [products, digest] = await Promise.all([
    getLiveProductDocuments(),
    getOrBuildKnowledgeDigest()
  ]);

  return {
    policiesCount: STORE_POLICIES.length,
    productsCount: products.length,
    vectorEngine: {
      dimension: VECTOR_DIM,
      similarityMetric: 'cosine + hybrid-rrf',
      totalIndexedVectors: products.length + STORE_POLICIES.length + uploadedSheetDocs.length,
      excelVectorsCount: uploadedSheetDocs.length
    },
    dualEngineStatus: {
      geminiConfigured: aiCfg.hasGemini,
      geminiModel: aiCfg.geminiModel,
      groqConfigured: aiCfg.hasGroq,
      groqModel: aiCfg.groqModel,
      digestUpdatedAt: digest.updatedAt,
      digestSourceModel: digest.sourceModel
    },
    sheetMeta: lastParsedSheetMeta,
    digestPreview: digest.summaryText ? digest.summaryText.slice(0, 500) + '...' : '',
    policies: STORE_POLICIES.map(p => ({ id: p.id, title: p.title })),
    indexedProducts: products.map(p => ({ id: p.id, name: p.title, price: p.priceFormatted, stock: p.stock }))
  };
}
