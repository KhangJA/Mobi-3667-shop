-- 001_initial_schema.sql
-- MOBI E-COMMERCE POSTGRESQL SCHEMA

CREATE TABLE IF NOT EXISTS brands (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  slug VARCHAR(120) NOT NULL UNIQUE,
  logo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  slug VARCHAR(120) NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255),
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(24),
  address TEXT,
  role VARCHAR(32) NOT NULL DEFAULT 'buyer', -- 'buyer', 'seller', 'admin'
  tier VARCHAR(32) NOT NULL DEFAULT 'NORMAL', -- 'NORMAL', 'VIP', 'VVIP'
  total_spent NUMERIC(15, 2) NOT NULL DEFAULT 0,
  avatar_url TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS addresses (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  recipient_name VARCHAR(120) NOT NULL,
  phone VARCHAR(24) NOT NULL,
  province VARCHAR(80),
  district VARCHAR(80),
  ward VARCHAR(80),
  address_line TEXT NOT NULL,
  note TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(64) PRIMARY KEY,
  brand_id VARCHAR(64) REFERENCES brands(id) ON DELETE SET NULL,
  category_id VARCHAR(64) REFERENCES categories(id) ON DELETE SET NULL,
  name VARCHAR(200) NOT NULL,
  slug VARCHAR(200) NOT NULL,
  description TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  thumbnail_url TEXT,
  theme VARCHAR(40) DEFAULT 'theme-sage',
  needs JSONB DEFAULT '[]'::jsonb,
  sold_count INT NOT NULL DEFAULT 0,
  seller_id VARCHAR(64) REFERENCES profiles(id) ON DELETE SET NULL,
  shop_name VARCHAR(160) DEFAULT 'mobi. Pro Center — CN Quận 5',
  shop_location VARCHAR(200) DEFAULT 'Số 227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP.HCM',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);

CREATE TABLE IF NOT EXISTS product_variants (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku VARCHAR(80) UNIQUE,
  color VARCHAR(60),
  ram_gb INT,
  storage_gb INT,
  price NUMERIC(15, 2) NOT NULL,
  compare_at_price NUMERIC(15, 2),
  stock_quantity INT NOT NULL DEFAULT 0,
  condition VARCHAR(32) NOT NULL DEFAULT 'new', -- 'new', 'used'
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);

CREATE TABLE IF NOT EXISTS product_specs (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  chip VARCHAR(100),
  screen VARCHAR(120),
  camera VARCHAR(120),
  battery VARCHAR(80),
  os VARCHAR(60),
  connectivity VARCHAR(120),
  raw_specs JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS used_devices (
  id VARCHAR(64) PRIMARY KEY,
  variant_id VARCHAR(64) NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  unit_code VARCHAR(60) NOT NULL UNIQUE,
  serial_number VARCHAR(100),
  battery_health INT NOT NULL, -- e.g. 92 (%)
  cosmetic_grade VARCHAR(40) NOT NULL DEFAULT '99%',
  cosmetic_description TEXT,
  inspection_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  repair_history TEXT,
  accessories_included TEXT,
  real_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  inspector_name VARCHAR(100),
  inspected_at TIMESTAMPTZ DEFAULT NOW(),
  warranty_months INT NOT NULL DEFAULT 6,
  price NUMERIC(15, 2) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'available', -- 'available', 'reserved', 'sold', 'repair', 'hidden'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_used_devices_status ON used_devices(status);
CREATE INDEX IF NOT EXISTS idx_used_devices_variant ON used_devices(variant_id);

CREATE TABLE IF NOT EXISTS carts (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) REFERENCES profiles(id) ON DELETE CASCADE,
  guest_token VARCHAR(100) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cart_items (
  id VARCHAR(64) PRIMARY KEY,
  cart_id VARCHAR(64) NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id VARCHAR(64) REFERENCES product_variants(id) ON DELETE CASCADE,
  used_device_id VARCHAR(64) REFERENCES used_devices(id) ON DELETE CASCADE,
  quantity INT NOT NULL DEFAULT 1,
  selected BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT check_device_quantity CHECK (used_device_id IS NULL OR quantity = 1),
  CONSTRAINT check_item_reference CHECK (
    (variant_id IS NOT NULL AND used_device_id IS NULL) OR
    (variant_id IS NULL AND used_device_id IS NOT NULL) OR
    (variant_id IS NOT NULL AND used_device_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS vouchers (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(60) NOT NULL UNIQUE,
  discount_type VARCHAR(20) NOT NULL, -- 'percent', 'fixed'
  discount_value NUMERIC(15, 2) NOT NULL,
  min_order_value NUMERIC(15, 2) NOT NULL DEFAULT 0,
  max_discount NUMERIC(15, 2),
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  usage_limit INT,
  used_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(64) PRIMARY KEY, -- e.g. 'MOBI-84920'
  user_id VARCHAR(64) REFERENCES profiles(id) ON DELETE SET NULL,
  guest_lookup_token VARCHAR(120),
  recipient_name VARCHAR(120) NOT NULL,
  recipient_phone VARCHAR(24) NOT NULL,
  recipient_email VARCHAR(160),
  shipping_address TEXT NOT NULL,
  shipping_carrier VARCHAR(100) DEFAULT 'GHTK Express',
  tracking_code VARCHAR(100) DEFAULT 'Chưa cấp mã',
  shipping_note TEXT,
  subtotal NUMERIC(15, 2) NOT NULL,
  discount NUMERIC(15, 2) NOT NULL DEFAULT 0,
  shipping_fee NUMERIC(15, 2) NOT NULL DEFAULT 0,
  total NUMERIC(15, 2) NOT NULL,
  payment_method VARCHAR(40) NOT NULL DEFAULT 'COD', -- 'COD', 'VISA', 'MOMO', 'BANK'
  payment_status VARCHAR(40) NOT NULL DEFAULT 'unpaid', -- 'unpaid', 'pending', 'paid', 'failed', 'refunded'
  order_status VARCHAR(40) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'SHIPPING', 'DELIVERED', 'CANCELLED'
  shipping_status VARCHAR(40) NOT NULL DEFAULT 'pending',
  inventory_released_at TIMESTAMPTZ,
  idempotency_key VARCHAR(120) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(order_status);
CREATE INDEX IF NOT EXISTS idx_orders_lookup ON orders(guest_lookup_token);

CREATE TABLE IF NOT EXISTS order_items (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id VARCHAR(64),
  variant_id VARCHAR(64),
  used_device_id VARCHAR(64),
  product_name VARCHAR(200) NOT NULL,
  variant_name VARCHAR(120),
  price NUMERIC(15, 2) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  theme VARCHAR(40),
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status VARCHAR(40),
  to_status VARCHAR(40) NOT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT,
  performed_by VARCHAR(100) DEFAULT 'Hệ thống',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS voucher_redemptions (
  id VARCHAR(64) PRIMARY KEY,
  voucher_id VARCHAR(64) NOT NULL REFERENCES vouchers(id) ON DELETE RESTRICT,
  order_id VARCHAR(64) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id VARCHAR(64) REFERENCES profiles(id) ON DELETE SET NULL,
  guest_identifier VARCHAR(100),
  discount_amount NUMERIC(15, 2) NOT NULL,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(64) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider VARCHAR(40) NOT NULL, -- 'COD', 'VNPAY', 'MOMO', 'BANK_TRANSFER'
  transaction_reference VARCHAR(120) NOT NULL,
  amount NUMERIC(15, 2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'VND',
  status VARCHAR(40) NOT NULL DEFAULT 'pending', -- 'pending', 'paid', 'failed', 'refunded'
  provider_transaction_id VARCHAR(120),
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
  id VARCHAR(64) PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_name VARCHAR(200),
  user_id VARCHAR(64) REFERENCES profiles(id) ON DELETE SET NULL,
  customer_name VARCHAR(120) NOT NULL,
  rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
  content TEXT NOT NULL,
  reply TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chats (
  id VARCHAR(64) PRIMARY KEY,
  customer_id VARCHAR(64) NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  order_id VARCHAR(64),
  unread BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id VARCHAR(64) PRIMARY KEY,
  chat_id VARCHAR(64) NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  sender VARCHAR(32) NOT NULL, -- 'customer', 'seller'
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
