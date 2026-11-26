import * as adminService from '../services/adminService.js';
import { sendSuccess } from '../utils/response.js';

export async function getDashboardStats(req, res, next) {
  try {
    const sellerId = req.user.role === 'seller' ? req.user.id : (req.query.sellerId || null);
    const stats = await adminService.getDashboardStats(sellerId);
    return sendSuccess(res, stats, 'Lấy thống kê hệ thống thành công');
  } catch (err) {
    next(err);
  }
}

export async function getOrders(req, res, next) {
  try {
    const queryParams = { ...req.query };
    if (req.user.role === 'seller') {
      queryParams.sellerId = req.user.id;
    }
    const result = await adminService.getAllAdminOrders(queryParams);
    return sendSuccess(res, result, 'Lấy danh sách đơn hàng admin thành công');
  } catch (err) {
    next(err);
  }
}

export async function updateOrderStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status, carrier, trackingCode, note } = req.body;
    const staffName = req.user ? req.user.full_name : 'Quản trị viên';
    const result = await adminService.updateOrderStatus(id, status, staffName, { carrier, trackingCode, note });
    return sendSuccess(res, result, 'Cập nhật trạng thái đơn hàng thành công');
  } catch (err) {
    next(err);
  }
}

export async function createProduct(req, res, next) {
  try {
    const result = await adminService.createProduct(req.body);
    return sendSuccess(res, result, 'Tạo sản phẩm mới thành công', 201);
  } catch (err) {
    next(err);
  }
}

export async function updateProduct(req, res, next) {
  try {
    const { id } = req.params;
    const result = await adminService.updateProduct(id, req.body);
    return sendSuccess(res, result, 'Cập nhật sản phẩm thành công');
  } catch (err) {
    next(err);
  }
}

export async function deleteProduct(req, res, next) {
  try {
    const { id } = req.params;
    const result = await adminService.deleteProduct(id);
    return sendSuccess(res, result, 'Xoá sản phẩm thành công');
  } catch (err) {
    next(err);
  }
}

export async function getUsers(req, res, next) {
  try {
    const users = await adminService.getAllUsers();
    return sendSuccess(res, users, 'Lấy danh sách tài khoản thành công');
  } catch (err) {
    next(err);
  }
}

export async function updateUserRoleTier(req, res, next) {
  try {
    const { id } = req.params;
    const result = await adminService.updateUserRoleTier(id, req.body);
    return sendSuccess(res, result, 'Cập nhật phân quyền / hạng thành công');
  } catch (err) {
    next(err);
  }
}
