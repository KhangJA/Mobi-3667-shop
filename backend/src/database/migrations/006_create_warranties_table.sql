-- 006_create_warranties_table.sql
-- Table for warranty lookup and device certified records

CREATE TABLE IF NOT EXISTS warranties (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(80) NOT NULL UNIQUE,          -- IMEI or MOBI order ID or unit code
  imei VARCHAR(30),
  order_id VARCHAR(64) REFERENCES orders(id) ON DELETE SET NULL,
  product_name VARCHAR(255) NOT NULL,
  model_name VARCHAR(120),
  color VARCHAR(60),
  storage VARCHAR(40),
  condition VARCHAR(40) DEFAULT 'new',       -- 'new', 'used'
  battery_health INT DEFAULT 100,
  customer_name VARCHAR(120),
  customer_phone VARCHAR(24),
  purchase_date TIMESTAMPTZ NOT NULL,
  warranty_end_date TIMESTAMPTZ NOT NULL,
  warranty_type VARCHAR(140) DEFAULT 'Bảo Hành Toàn Diện 12 Tháng (Nguồn & Màn hình)',
  return_period_days INT DEFAULT 30,         -- 1-đổi-1 trong 30 ngày
  inspection_passed_steps INT DEFAULT 18,    -- 18/18 tiêu chuẩn xuất xưởng mobi. Certified
  service_centers TEXT DEFAULT 'Bất kỳ chi nhánh nào trong 4 chi nhánh của hệ thống mobi.',
  status_override VARCHAR(30),               -- null, 'ACTIVE', 'EXPIRED'
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_warranties_code ON warranties(code);
CREATE INDEX IF NOT EXISTS idx_warranties_imei ON warranties(imei);
CREATE INDEX IF NOT EXISTS idx_warranties_order ON warranties(order_id);

