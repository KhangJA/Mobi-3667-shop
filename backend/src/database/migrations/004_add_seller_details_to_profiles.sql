-- 004_add_seller_details_to_profiles.sql
-- Thêm các trường hỗ trợ đăng ký tài khoản người bán (Cá nhân & Doanh nghiệp)

ALTER TABLE profiles 
ADD COLUMN IF NOT EXISTS shop_name VARCHAR(160),
ADD COLUMN IF NOT EXISTS seller_type VARCHAR(32),
ADD COLUMN IF NOT EXISTS id_card_number VARCHAR(32),
ADD COLUMN IF NOT EXISTS tax_code VARCHAR(32),
ADD COLUMN IF NOT EXISTS bank_account VARCHAR(64),
ADD COLUMN IF NOT EXISTS bank_name VARCHAR(64),
ADD COLUMN IF NOT EXISTS warehouse_address TEXT;
