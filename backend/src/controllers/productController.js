import * as productService from '../services/productService.js';
import { sendSuccess } from '../utils/response.js';

export async function getProducts(req, res, next) {
  try {
    const result = await productService.getProducts(req.query);
    return sendSuccess(res, result, 'Lấy danh sách sản phẩm thành công');
  } catch (err) {
    next(err);
  }
}

export async function getProductDetail(req, res, next) {
  try {
    const { slug } = req.params;
    const result = await productService.getProductByIdOrSlug(slug);
    return sendSuccess(res, result, 'Lấy thông tin chi tiết sản phẩm thành công');
  } catch (err) {
    next(err);
  }
}

export async function getRelatedProducts(req, res, next) {
  try {
    const { id } = req.params;
    const result = await productService.getRelatedProducts(id);
    return sendSuccess(res, result, 'Lấy sản phẩm tương tự thành công');
  } catch (err) {
    next(err);
  }
}

export async function compareProducts(req, res, next) {
  try {
    const ids = String(req.query.ids || '').split(',').map(s => s.trim()).filter(Boolean);
    const result = await productService.compareProducts(ids);
    return sendSuccess(res, result, 'Lấy dữ liệu so sánh sản phẩm thành công');
  } catch (err) {
    next(err);
  }
}

export async function getBrands(req, res, next) {
  try {
    const result = await productService.getAllBrands();
    return sendSuccess(res, result, 'Lấy danh sách thương hiệu thành công');
  } catch (err) {
    next(err);
  }
}

export async function getCategories(req, res, next) {
  try {
    const result = await productService.getAllCategories();
    return sendSuccess(res, result, 'Lấy danh sách danh mục thành công');
  } catch (err) {
    next(err);
  }
}

export async function getUsedDeviceDetail(req, res, next) {
  try {
    const { code } = req.params;
    const result = await productService.getUsedDeviceByCode(code);
    return sendSuccess(res, result, 'Lấy hồ sơ máy cũ thành công');
  } catch (err) {
    next(err);
  }
}

export async function getShippingEstimate(req, res, next) {
  try {
    return sendSuccess(res, {
      fee: 0,
      feeFormatted: 'Miễn phí',
      estimatedDays: '1-2 ngày',
      carrier: 'GHTK Express'
    }, 'Ước tính phí giao hàng thành công');
  } catch (err) {
    next(err);
  }
}

export async function getBanners(req, res, next) {
  try {
    return sendSuccess(res, [
      { id: 1, title: 'Điện thoại hợp bạn. Không chỉ hợp giá.', tag: 'A LITTLE MORE YOU.', theme: 'sage' },
      { id: 2, title: 'Hồ sơ máy cũ độc lập 18 bước kiểm định', tag: 'VERIFIED USED', theme: 'sand' }
    ], 'Lấy danh sách banner thành công');
  } catch (err) {
    next(err);
  }
}

export async function getActivePromotions(req, res, next) {
  try {
    return sendSuccess(res, [
      { code: 'MOBI10', title: 'Giảm 10% tối đa 500.000đ', minOrder: 0 },
      { code: 'MOBI50K', title: 'Giảm 50.000đ cho đơn từ 5.000.000đ', minOrder: 5000000 }
    ], 'Lấy danh sách khuyến mãi thành công');
  } catch (err) {
    next(err);
  }
}


export async function getShops(req, res, next) {
  try {
    const result = await productService.getAllShops();
    return sendSuccess(res, result, 'Lấy danh sách gian hàng (Shop) thành công');
  } catch (err) {
    next(err);
  }
}

export async function getShopDetail(req, res, next) {
  try {
    const { shopId } = req.params;
    const result = await productService.getShopDetailWithProducts(shopId, req.query);
    return sendSuccess(res, result, 'Lấy thông tin gian hàng và sản phẩm của Shop thành công');
  } catch (err) {
    next(err);
  }
}
