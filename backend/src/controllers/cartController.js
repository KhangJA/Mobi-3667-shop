import * as cartService from '../services/cartService.js';
import { sendSuccess } from '../utils/response.js';

function resolveCartIdentity(req) {
  const userId = req.user ? req.user.id : null;
  const guestToken = req.headers['x-guest-token'] || req.query.guestToken || req.body?.guestToken;
  return { userId, guestToken };
}

export async function getCart(req, res, next) {
  try {
    const { userId, guestToken } = resolveCartIdentity(req);
    const cart = await cartService.getOrCreateCart(userId, guestToken);
    const details = await cartService.getCartDetails(cart.id);
    return sendSuccess(res, { ...details, guestToken: cart.guest_token }, 'Lấy thông tin giỏ hàng thành công');
  } catch (err) {
    next(err);
  }
}

export async function addItem(req, res, next) {
  try {
    const { userId, guestToken } = resolveCartIdentity(req);
    const cart = await cartService.getOrCreateCart(userId, guestToken);
    const details = await cartService.addItemToCart(cart.id, req.body);
    return sendSuccess(res, { ...details, guestToken: cart.guest_token }, 'Đã thêm sản phẩm vào giỏ hàng', 201);
  } catch (err) {
    next(err);
  }
}

export async function updateItem(req, res, next) {
  try {
    const { userId, guestToken } = resolveCartIdentity(req);
    const cart = await cartService.getOrCreateCart(userId, guestToken);
    const { id } = req.params;
    const details = await cartService.updateCartItem(cart.id, id, req.body);
    return sendSuccess(res, { ...details, guestToken: cart.guest_token }, 'Đã cập nhật sản phẩm trong giỏ');
  } catch (err) {
    next(err);
  }
}

export async function removeItem(req, res, next) {
  try {
    const { userId, guestToken } = resolveCartIdentity(req);
    const cart = await cartService.getOrCreateCart(userId, guestToken);
    const { id } = req.params;
    const details = await cartService.removeCartItem(cart.id, id);
    return sendSuccess(res, { ...details, guestToken: cart.guest_token }, 'Đã xoá sản phẩm khỏi giỏ hàng');
  } catch (err) {
    next(err);
  }
}

export async function removeMultipleItems(req, res, next) {
  try {
    const { userId, guestToken } = resolveCartIdentity(req);
    const cart = await cartService.getOrCreateCart(userId, guestToken);
    const { itemIds = [], clearAll = false } = req.body || {};
    const details = await cartService.removeMultipleCartItems(cart.id, { itemIds, clearAll });
    return sendSuccess(res, { ...details, guestToken: cart.guest_token }, 'Đã xoá các sản phẩm đã chọn khỏi giỏ hàng');
  } catch (err) {
    next(err);
  }
}

export async function getVouchers(req, res, next) {
  try {
    const subtotal = Number(req.query.subtotal || 0);
    const list = await cartService.getActiveVouchers(subtotal);
    return sendSuccess(res, list, 'Lấy danh sách mã giảm giá thành công');
  } catch (err) {
    next(err);
  }
}

export async function validateVoucher(req, res, next) {
  try {
    const { code, subtotal } = req.body;
    const result = await cartService.validateVoucher(code, subtotal);
    return sendSuccess(res, result, result.message);
  } catch (err) {
    next(err);
  }
}
