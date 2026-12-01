-- =====================================================================
-- Shaheen Medical Centre — initial schema
-- PostgreSQL 14+  |  migrations are run in lexical order
-- =====================================================================

-- No extension required: PKs use BIGSERIAL, checksums computed in the app layer.

-- ---------------------------------------------------------------------
-- Roles & users
-- ---------------------------------------------------------------------
CREATE TABLE roles (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE,          -- customer | admin | staff
  description   TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id                BIGSERIAL PRIMARY KEY,
  role_id           INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  full_name         TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  email             TEXT NOT NULL,
  email_normalised  TEXT GENERATED ALWAYS AS (lower(email)) STORED,
  phone             TEXT,
  password_hash     TEXT NOT NULL,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users(email_normalised);
CREATE INDEX users_role_idx ON users(role_id);

-- ---------------------------------------------------------------------
-- Addresses
-- ---------------------------------------------------------------------
CREATE TABLE addresses (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT REFERENCES users(id) ON DELETE CASCADE,
  label         TEXT NOT NULL DEFAULT 'Home',
  recipient     TEXT NOT NULL,
  phone         TEXT NOT NULL,
  line1         TEXT NOT NULL,
  line2         TEXT NOT NULL DEFAULT '',
  city          TEXT NOT NULL,
  postal_code   TEXT NOT NULL DEFAULT '',
  is_default    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX addresses_user_idx ON addresses(user_id);
CREATE UNIQUE INDEX addresses_one_default_per_user
  ON addresses(user_id) WHERE is_default AND user_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------
CREATE TABLE categories (
  id            SERIAL PRIMARY KEY,
  parent_id     INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  description   TEXT NOT NULL DEFAULT '',
  icon          TEXT NOT NULL DEFAULT 'pill',
  sort_order    INTEGER NOT NULL DEFAULT 100,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX categories_parent_idx ON categories(parent_id);

CREATE TABLE brands (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  description   TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id                    BIGSERIAL PRIMARY KEY,
  category_id           INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  brand_id              INTEGER REFERENCES brands(id) ON DELETE SET NULL,
  sku                   TEXT NOT NULL UNIQUE,
  name                  TEXT NOT NULL,
  slug                  TEXT NOT NULL UNIQUE,
  short_description     TEXT NOT NULL DEFAULT '',
  description           TEXT NOT NULL DEFAULT '',
  pack_size             TEXT NOT NULL DEFAULT '',
  price                 NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  discount_price        NUMERIC(12,2) CHECK (discount_price IS NULL OR discount_price >= 0),
  stock_quantity        INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  low_stock_threshold   INTEGER NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
  unit                  TEXT NOT NULL DEFAULT 'piece',
  requires_prescription BOOLEAN NOT NULL DEFAULT FALSE,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured           BOOLEAN NOT NULL DEFAULT FALSE,
  sold_count            INTEGER NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
  meta_title            TEXT NOT NULL DEFAULT '',
  meta_description      TEXT NOT NULL DEFAULT '',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT products_discount_below_price
    CHECK (discount_price IS NULL OR discount_price < price)
);
CREATE INDEX products_category_idx ON products(category_id);
CREATE INDEX products_brand_idx ON products(brand_id);
CREATE INDEX products_active_idx ON products(is_active) WHERE is_active;
CREATE INDEX products_sold_idx ON products(sold_count DESC);
CREATE INDEX products_name_trgm_idx ON products USING gin (to_tsvector('simple', name || ' ' || short_description));

CREATE TABLE product_images (
  id            BIGSERIAL PRIMARY KEY,
  product_id    BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url           TEXT NOT NULL,
  alt_text      TEXT NOT NULL DEFAULT '',
  sort_order    INTEGER NOT NULL DEFAULT 0,
  is_primary    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX product_images_product_idx ON product_images(product_id);
CREATE UNIQUE INDEX product_images_one_primary ON product_images(product_id) WHERE is_primary;

CREATE TABLE product_alternatives (
  product_id          BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  alternative_id      BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  note                TEXT NOT NULL DEFAULT '',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, alternative_id),
  CONSTRAINT product_alternatives_not_self CHECK (product_id <> alternative_id)
);

-- ---------------------------------------------------------------------
-- Cart & wishlist
-- ---------------------------------------------------------------------
CREATE TABLE carts (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT REFERENCES users(id) ON DELETE CASCADE,
  session_key   TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ordered','abandoned')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT carts_owner_present CHECK (user_id IS NOT NULL OR session_key IS NOT NULL)
);
CREATE UNIQUE INDEX carts_active_user ON carts(user_id) WHERE status = 'active' AND user_id IS NOT NULL;
CREATE UNIQUE INDEX carts_active_session ON carts(session_key) WHERE status = 'active' AND session_key IS NOT NULL;

CREATE TABLE cart_items (
  id            BIGSERIAL PRIMARY KEY,
  cart_id       BIGINT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_id    BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity      INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 99),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT cart_items_unique UNIQUE (cart_id, product_id)
);

CREATE TABLE wishlists (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id    BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT wishlists_unique UNIQUE (user_id, product_id)
);

-- ---------------------------------------------------------------------
-- Coupons
-- ---------------------------------------------------------------------
CREATE TABLE coupons (
  id                SERIAL PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE,
  description       TEXT NOT NULL DEFAULT '',
  discount_type     TEXT NOT NULL CHECK (discount_type IN ('percentage','fixed')),
  discount_value    NUMERIC(12,2) NOT NULL CHECK (discount_value > 0),
  min_order_total   NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (min_order_total >= 0),
  max_discount      NUMERIC(12,2),
  usage_limit       INTEGER,
  used_count        INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at        TIMESTAMPTZ,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------
CREATE TABLE orders (
  id                    BIGSERIAL PRIMARY KEY,
  order_number          TEXT NOT NULL UNIQUE,
  user_id               BIGINT REFERENCES users(id) ON DELETE SET NULL,
  status                TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','prescription_review','confirmed','processing',
                                          'ready_for_dispatch','shipped','delivered','cancelled')),
  customer_name         TEXT NOT NULL,
  customer_phone        TEXT NOT NULL,
  customer_email        TEXT,
  delivery_line1        TEXT NOT NULL,
  delivery_line2        TEXT NOT NULL DEFAULT '',
  delivery_city         TEXT NOT NULL,
  delivery_postal_code  TEXT NOT NULL DEFAULT '',
  notes                 TEXT NOT NULL DEFAULT '',
  payment_method        TEXT NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod','card','bank_transfer','easypaisa','jazzcash')),
  subtotal              NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
  discount_total        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  delivery_fee          NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  total                 NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  coupon_id             INTEGER REFERENCES coupons(id) ON DELETE SET NULL,
  coupon_code           TEXT NOT NULL DEFAULT '',
  requires_prescription BOOLEAN NOT NULL DEFAULT FALSE,
  prescription_status   TEXT NOT NULL DEFAULT 'not_required'
                        CHECK (prescription_status IN ('not_required','pending','approved','rejected')),
  admin_note            TEXT NOT NULL DEFAULT '',
  placed_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX orders_user_idx ON orders(user_id);
CREATE INDEX orders_status_idx ON orders(status);
CREATE INDEX orders_placed_idx ON orders(placed_at DESC);

CREATE TABLE order_items (
  id                BIGSERIAL PRIMARY KEY,
  order_id          BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id        BIGINT REFERENCES products(id) ON DELETE SET NULL,
  product_name      TEXT NOT NULL,
  product_sku       TEXT NOT NULL,
  unit_price        NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  quantity          INTEGER NOT NULL CHECK (quantity > 0),
  line_total        NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),
  requires_prescription BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX order_items_order_idx ON order_items(order_id);
CREATE INDEX order_items_product_idx ON order_items(product_id);

CREATE TABLE order_status_history (
  id            BIGSERIAL PRIMARY KEY,
  order_id      BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status        TEXT NOT NULL,
  note          TEXT NOT NULL DEFAULT '',
  changed_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX order_status_history_order_idx ON order_status_history(order_id);

CREATE TABLE payments (
  id              BIGSERIAL PRIMARY KEY,
  order_id        BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method          TEXT NOT NULL,
  provider        TEXT NOT NULL DEFAULT 'manual',
  amount          NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','paid','failed','refunded','cancelled')),
  transaction_ref TEXT NOT NULL DEFAULT '',
  paid_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_order_idx ON payments(order_id);

-- ---------------------------------------------------------------------
-- Prescriptions (files are stored outside /public)
-- ---------------------------------------------------------------------
CREATE TABLE prescriptions (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT REFERENCES users(id) ON DELETE SET NULL,
  order_id        BIGINT REFERENCES orders(id) ON DELETE CASCADE,
  original_name   TEXT NOT NULL,
  stored_name     TEXT NOT NULL UNIQUE,
  mime_type       TEXT NOT NULL,
  size_bytes      INTEGER NOT NULL CHECK (size_bytes > 0),
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','approved','rejected')),
  review_note     TEXT NOT NULL DEFAULT '',
  reviewed_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX prescriptions_order_idx ON prescriptions(order_id);
CREATE INDEX prescriptions_status_idx ON prescriptions(status);

-- ---------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------
CREATE TABLE inventory_movements (
  id            BIGSERIAL PRIMARY KEY,
  product_id    BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  change_qty    INTEGER NOT NULL,
  reason        TEXT NOT NULL CHECK (reason IN ('purchase','sale','return','adjustment','damage','restock')),
  reference     TEXT NOT NULL DEFAULT '',
  note          TEXT NOT NULL DEFAULT '',
  created_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX inventory_movements_product_idx ON inventory_movements(product_id, created_at DESC);

-- ---------------------------------------------------------------------
-- Reviews, notifications, settings
-- ---------------------------------------------------------------------
CREATE TABLE reviews (
  id            BIGSERIAL PRIMARY KEY,
  product_id    BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating        SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title         TEXT NOT NULL DEFAULT '',
  body          TEXT NOT NULL DEFAULT '',
  is_approved   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT reviews_one_per_user UNIQUE (product_id, user_id)
);
CREATE INDEX reviews_product_idx ON reviews(product_id);

CREATE TABLE notifications (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT REFERENCES users(id) ON DELETE CASCADE,
  order_id      BIGINT REFERENCES orders(id) ON DELETE CASCADE,
  channel       TEXT NOT NULL DEFAULT 'site' CHECK (channel IN ('site','email','sms','whatsapp')),
  type          TEXT NOT NULL DEFAULT 'order_update',
  title         TEXT NOT NULL,
  body          TEXT NOT NULL DEFAULT '',
  is_read       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

CREATE TABLE settings (
  key           TEXT PRIMARY KEY,
  value         TEXT NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  sid     VARCHAR NOT NULL COLLATE "default",
  sess    JSON NOT NULL,
  expire  TIMESTAMP(6) NOT NULL,
  CONSTRAINT sessions_pkey PRIMARY KEY (sid) NOT DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX sessions_expire_idx ON sessions(expire);
