-- 002_add_seller_and_shop_to_products.sql
ALTER TABLE products 
ADD COLUMN IF NOT EXISTS seller_id VARCHAR(64) REFERENCES profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS shop_name VARCHAR(160) DEFAULT 'mobi. Pro Center — CN Quận 5',
ADD COLUMN IF NOT EXISTS shop_location VARCHAR(200) DEFAULT 'Số 227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP.HCM';

CREATE INDEX IF NOT EXISTS idx_products_seller ON products(seller_id);
