import * as ragService from '../services/ragService.js';
import { sendSuccess } from '../utils/response.js';

export async function chat(req, res, next) {
  try {
    const { message, query: q, chatHistory = [], activeProductIds = [] } = req.body;
    const userPrompt = message || q || '';
    const result = await ragService.chatWithRAG({
      query: userPrompt,
      chatHistory,
      activeProductIds
    });
    return sendSuccess(res, result, 'RAG AI tư vấn thành công');
  } catch (err) {
    next(err);
  }
}

export async function compare(req, res, next) {
  try {
    const { productIds = [], question = '' } = req.body;
    const result = await ragService.compareWithRAG(productIds, question);
    return sendSuccess(res, result, 'RAG AI phân tích đối chiếu thành công');
  } catch (err) {
    next(err);
  }
}

export async function getKnowledgeBase(req, res, next) {
  try {
    const summary = await ragService.getKnowledgeBaseSummary();
    return sendSuccess(res, summary, 'Lấy danh mục tri thức RAG thành công');
  } catch (err) {
    next(err);
  }
}

export async function syncDigest(req, res, next) {
  try {
    const {
      customSheetText = '',
      sheetFileName = 'inventory.xlsx',
      googleSheetUrl = '',
      applyToInventory = false
    } = req.body || {};

    const digest = await ragService.syncKnowledgeDigestWithGemini(customSheetText, sheetFileName, {
      googleSheetUrl,
      applyToInventory: Boolean(applyToInventory)
    });
    return sendSuccess(res, digest, 'Đã tổng hợp Knowledge Digest từ Gemini & đồng bộ dữ liệu thành công');
  } catch (err) {
    next(err);
  }
}

export async function updateConfigKeys(req, res, next) {
  try {
    const { geminiKey, groqKey, geminiModel, groqModel } = req.body || {};
    const cfg = ragService.saveAIConfigKeys({ geminiKey, groqKey, geminiModel, groqModel });
    const digest = await ragService.syncKnowledgeDigestWithGemini();
    return sendSuccess(res, {
      geminiConfigured: cfg.hasGemini,
      groqConfigured: cfg.hasGroq,
      geminiModel: cfg.geminiModel,
      groqModel: cfg.groqModel,
      digestSourceModel: digest.sourceModel
    }, 'Đã lưu cấu hình API Key vào backend/.env và kích hoạt Real AI Engine');
  } catch (err) {
    next(err);
  }
}
