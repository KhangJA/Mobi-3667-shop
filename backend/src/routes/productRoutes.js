import { Router } from 'express';
import * as productController from '../controllers/productController.js';

const router = Router();

router.get('/products', productController.getProducts);
router.get('/products/compare', productController.compareProducts);
router.get('/products/:slug', productController.getProductDetail);
router.get('/products/:id/related', productController.getRelatedProducts);
router.get('/shops', productController.getShops);
router.get('/shops/:shopId', productController.getShopDetail);
router.get('/brands', productController.getBrands);
router.get('/categories', productController.getCategories);
router.get('/used-devices/:code', productController.getUsedDeviceDetail);
router.get('/shipping/estimate', productController.getShippingEstimate);
router.get('/banners', productController.getBanners);
router.get('/promotions/active', productController.getActivePromotions);

export default router;
