-- 005_upgrade_vouchers_flashsale_and_ai.sql
-- Bổ sung bảng sự kiện thanh toán (Payment Webhooks), bảng lưu Knowledge Digest của Gemini AI,
-- cột chiết khấu hạng thành viên cho đơn hàng, và các trường Flash Sale cho biến thể sản phẩm.

CREATE TABLE IF NOT EXISTS payment_events (
  id VARCHAR(64) PRIMARY KEY,
  provider VARCHAR(40) NOT NULL,
  event_type VARCHAR(60) NOT NULL DEFAULT 'PAYMENT_CALLBACK',
  event_id VARCHAR(120) NOT NULL UNIQUE,
  payload JSONB DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_knowledge_digests (
  id VARCHAR(64) PRIMARY KEY,
  digest_key VARCHAR(100) NOT NULL UNIQUE DEFAULT 'global_inventory_digest',
  source_model VARCHAR(80) NOT NULL DEFAULT 'gemini-2.5-flash',
  summary_text TEXT NOT NULL,
  structured_data JSONB DEFAULT '{}'::jsonb,
  product_count INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE orders
ADD COLUMN IF NOT EXISTS member_discount NUMERIC(15, 2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS voucher_code VARCHAR(60);

ALTER TABLE product_variants
ADD COLUMN IF NOT EXISTS is_flash_sale BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS flash_sale_price NUMERIC(15, 2),
ADD COLUMN IF NOT EXISTS flash_sale_stock INT NOT NULL DEFAULT 10,
ADD COLUMN IF NOT EXISTS flash_sale_sold INT NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS flash_sale_end TIMESTAMPTZ;

ALTER TABLE vouchers
ADD COLUMN IF NOT EXISTS title VARCHAR(160),
ADD COLUMN IF NOT EXISTS description TEXT,
ADD COLUMN IF NOT EXISTS is_flash_voucher BOOLEAN NOT NULL DEFAULT FALSE;

