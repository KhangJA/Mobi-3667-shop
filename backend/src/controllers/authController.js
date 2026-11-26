import * as authService from '../services/authService.js';
import * as passwordResetService from '../services/passwordResetService.js';
import { sendSuccess } from '../utils/response.js';

export async function register(req, res, next) {
  try {
    const result = await authService.register(req.body);
    return sendSuccess(res, result, 'Đăng ký tài khoản thành công', 201);
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    return sendSuccess(res, result, 'Đăng nhập thành công');
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res, next) {
  try {
    return sendSuccess(res, null, 'Đăng xuất thành công');
  } catch (err) {
    next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    const stats = await authService.getUserStats(req.user.id);
    const userDTO = authService.formatUserDTO(req.user, stats);
    return sendSuccess(res, userDTO, 'Lấy thông tin tài khoản thành công');
  } catch (err) {
    next(err);
  }
}

export async function switchAccount(req, res, next) {
  try {
    const { accountId } = req.body;
    const result = await authService.switchTestAccount(accountId);
    return sendSuccess(res, result, 'Chuyển tài khoản thử nghiệm thành công');
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req, res, next) {
  try {
    const userDTO = await authService.updateProfile(req.user.id, req.body);
    return sendSuccess(res, userDTO, 'Cập nhật thông tin thành công');
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req, res, next) {
  try {
    await authService.changePassword(req.user.id, req.body);
    return sendSuccess(res, null, 'Cập nhật mật khẩu thành công');
  } catch (err) {
    next(err);
  }
}

export async function forgotPassword(req, res, next) {
  try {
    await passwordResetService.requestPasswordReset(req.body.email);
    return sendSuccess(res, null, 'Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu.');
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(req, res, next) {
  try {
    await passwordResetService.resetPassword(req.body.token, req.body.newPassword);
    return sendSuccess(res, null, 'Mật khẩu đã được thiết lập lại thành công.');
  } catch (err) {
    next(err);
  }
}
