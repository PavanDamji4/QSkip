-- ============================================================================
-- Canteen Pre-Order Management System — MySQL 8 Database Schema (3NF, InnoDB)
-- ============================================================================
-- Prerequisite:
--   CREATE DATABASE IF NOT EXISTS canteen_db
--     CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--   USE canteen_db;
--
-- ============================================================================
-- DBMS VIVA NOTES: NORMALIZATION, CONSTRAINTS & REFERENTIAL INTEGRITY
-- ============================================================================
-- 1. NORMALIZATION (3NF):
--    - 1NF: Every column holds atomic values (no comma-separated item lists in
--      orders; items are decomposed into `order_items`), and every table has a
--      clearly defined Primary Key.
--    - 2NF: In `order_items`, the composite PK is (order_id, item_id). Both
--      `quantity` and `price_at_order` depend on the full composite key (the
--      specific item inside that specific order), eliminating partial dependencies.
--    - 3NF: No non-key attribute depends transitively on another non-key
--      attribute:
--        * `categories` is separated from `menu_items` so category metadata is
--          stored once (avoids update/delete anomalies when renaming categories).
--        * `time_slots` is separated from `orders` (`orders` references only
--          `slot_id`, NOT `slot_date`/`start_time`/`end_time`, which depend on
--          `slot_id`).
--        * `price_at_order` in `order_items` is NOT a transitive redundancy of
--          `menu_items.price` — it is a point-in-time historical snapshot at
--          order placement so later menu price edits never alter past bills.
--        * `negotiations` and `order_status_log` are separated from `orders` so
--          multi-step counter-offers and audit trails do not create repeating or
--          null-heavy columns in `orders`.
--
-- 2. KEYS, CONSTRAINTS & DOMAINS:
--    - Primary Keys (PK): Surrogate INT AUTO_INCREMENT keys on entity tables
--      for compact B+Tree indexes and clean foreign-key joins; composite PK
--      (order_id, item_id) on `order_items` to prevent duplicate item rows per
--      order.
--    - UNIQUE Constraints: `users.email`, `categories.name`,
--      `time_slots(slot_date, start_time)` (prevents duplicate slot windows),
--      and `payments.order_id` (enforces 1-to-1 paid record per order).
--    - CHECK Constraints (enforced natively in MySQL 8.0.16+): Non-negative
--      prices/totals/used_units, positive prep_minutes/load_units/quantity,
--      `used_units <= capacity_units` (prevents slot overbooking at DB level),
--      and `end_time > start_time`.
--    - ENUM Columns: Restricts `users.role`, `orders.status`,
--      `payments.method`, `payments.status`, and `negotiations.status` to valid
--      state-machine / domain values.
--
-- 3. ON DELETE RULES & RATIONALE:
--    - ON DELETE RESTRICT (master & financial safety):
--        * `orders.user_id -> users`: Prevents deleting a user who has order
--          history (audit & accounting integrity).
--        * `orders.slot_id -> time_slots` & `negotiations.proposed_slot_id`:
--          Prevents deleting a time slot referenced by existing orders/offers.
--        * `menu_items.category_id -> categories` & `order_items.item_id`:
--          Prevents deleting categories or dishes that appear in past orders
--          (use `is_available = FALSE` to retire items).
--        * `payments.order_id -> orders`: Preserves immutable payment records.
--    - ON DELETE CASCADE (dependent child records):
--        * `order_items.order_id`, `negotiations.order_id`,
--          `order_status_log.order_id`, and `notifications.user_id`:
--          These rows have no independent meaning without their parent record.
--    - ON DELETE SET NULL:
--        * `notifications.order_id`: Keeps user notification history intact
--          even if a referenced order record were ever purged.
--    - ON UPDATE CASCADE: Keeps foreign keys synchronized if a PK is updated.
--
-- 4. TOKEN UNIQUENESS PER SLOT DATE:
--    - Notice `orders` does not store `slot_date` directly (that would violate
--      3NF because `slot_date` depends on `slot_id`). Therefore, per-day token
--      uniqueness cannot be a single-table UNIQUE(slot_date, token_no) index on
--      `orders`.
--    - Instead, `token_no` stays NULL until payment succeeds, and is assigned
--      atomically inside the payment stored procedure using row-level locking:
--        SELECT COALESCE(MAX(o.token_no), 0) + 1
--        FROM orders o
--        JOIN time_slots ts ON ts.slot_id = o.slot_id
--        WHERE ts.slot_date = v_slot_date
--        FOR UPDATE;
--      within a single database transaction.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Drop child tables first (reverse dependency order) for clean re-runs
DROP TABLE IF EXISTS order_status_log;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS negotiations;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS menu_items;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS time_slots;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------------------------
-- 1. users: Students and Canteen Managers
-- ----------------------------------------------------------------------------
CREATE TABLE users (
    user_id       INT AUTO_INCREMENT PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    email         VARCHAR(150) NOT NULL,
    phone         VARCHAR(20) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          ENUM('STUDENT', 'MANAGER') NOT NULL DEFAULT 'STUDENT',
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT uq_users_email UNIQUE (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. categories: Normalized Menu Categories
-- ----------------------------------------------------------------------------
CREATE TABLE categories (
    category_id INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(80) NOT NULL,

    CONSTRAINT uq_categories_name UNIQUE (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. menu_items: Canteen Catalog with Prep Time & Kitchen Load Units
-- ----------------------------------------------------------------------------
CREATE TABLE menu_items (
    item_id      INT AUTO_INCREMENT PRIMARY KEY,
    category_id  INT NOT NULL,
    name         VARCHAR(120) NOT NULL,
    price        DECIMAL(8, 2) NOT NULL,
    prep_minutes INT NOT NULL,
    load_units   INT NOT NULL,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,

    CONSTRAINT fk_menu_items_category
        FOREIGN KEY (category_id) REFERENCES categories(category_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT chk_menu_price_nonneg CHECK (price >= 0),
    CONSTRAINT chk_menu_prep_pos     CHECK (prep_minutes > 0),
    CONSTRAINT chk_menu_load_pos     CHECK (load_units > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. time_slots: 15-Minute Pickup Windows & Capacity Tracking
-- ----------------------------------------------------------------------------
CREATE TABLE time_slots (
    slot_id        INT AUTO_INCREMENT PRIMARY KEY,
    slot_date      DATE NOT NULL,
    start_time     TIME NOT NULL,
    end_time       TIME NOT NULL,
    capacity_units INT NOT NULL,
    used_units     INT NOT NULL DEFAULT 0,
    is_open        BOOLEAN NOT NULL DEFAULT TRUE,

    CONSTRAINT uq_time_slots_date_start UNIQUE (slot_date, start_time),
    CONSTRAINT chk_slot_capacity_pos    CHECK (capacity_units > 0),
    CONSTRAINT chk_slot_used_nonneg     CHECK (used_units >= 0),
    CONSTRAINT chk_slot_used_within_cap CHECK (used_units <= capacity_units),
    CONSTRAINT chk_slot_end_after_start CHECK (end_time > start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. orders: Student Pre-Orders & Pickup Token Metadata
-- ----------------------------------------------------------------------------
-- Note: `token_no` is NULL until payment is confirmed. Assigned sequentially
-- per `slot_date` inside the payment stored procedure under transaction lock.
-- ----------------------------------------------------------------------------
CREATE TABLE orders (
    order_id     INT AUTO_INCREMENT PRIMARY KEY,
    user_id      INT NOT NULL,
    slot_id      INT NOT NULL,
    status       ENUM(
                     'PLACED',
                     'COUNTER_OFFERED',
                     'ACCEPTED',
                     'PAID',
                     'PREPARING',
                     'READY',
                     'COLLECTED',
                     'REJECTED',
                     'CANCELLED',
                     'NO_SHOW'
                 ) NOT NULL DEFAULT 'PLACED',
    total_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    load_units   INT NOT NULL DEFAULT 0,
    token_no     INT NULL,
    pickup_code  CHAR(4) NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_orders_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_orders_slot
        FOREIGN KEY (slot_id) REFERENCES time_slots(slot_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT chk_orders_total_nonneg CHECK (total_amount >= 0),
    CONSTRAINT chk_orders_load_nonneg  CHECK (load_units >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. order_items: Line Items Linking Orders to Menu Items (Composite PK)
-- ----------------------------------------------------------------------------
CREATE TABLE order_items (
    order_id       INT NOT NULL,
    item_id        INT NOT NULL,
    quantity       INT NOT NULL,
    price_at_order DECIMAL(8, 2) NOT NULL,

    PRIMARY KEY (order_id, item_id),

    CONSTRAINT fk_order_items_order
        FOREIGN KEY (order_id) REFERENCES orders(order_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_order_items_item
        FOREIGN KEY (item_id) REFERENCES menu_items(item_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT chk_order_items_qty_pos     CHECK (quantity > 0),
    CONSTRAINT chk_order_items_price_nonneg CHECK (price_at_order >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. payments: 1-to-1 Payment Record per Order
-- ----------------------------------------------------------------------------
CREATE TABLE payments (
    payment_id INT AUTO_INCREMENT PRIMARY KEY,
    order_id   INT NOT NULL,
    amount     DECIMAL(10, 2) NOT NULL,
    method     ENUM('UPI', 'CARD', 'CASH') NOT NULL,
    status     ENUM('SUCCESS', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'SUCCESS',
    txn_ref    VARCHAR(100) NULL,
    paid_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT uq_payments_order UNIQUE (order_id),
    CONSTRAINT fk_payments_order
        FOREIGN KEY (order_id) REFERENCES orders(order_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT chk_payments_amount_nonneg CHECK (amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. negotiations: Manager Counter-Offers for Alternate Pickup Slots
-- ----------------------------------------------------------------------------
CREATE TABLE negotiations (
    offer_id         INT AUTO_INCREMENT PRIMARY KEY,
    order_id         INT NOT NULL,
    proposed_slot_id INT NOT NULL,
    message          VARCHAR(255) NULL,
    status           ENUM('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at       DATETIME NOT NULL,

    CONSTRAINT fk_negotiations_order
        FOREIGN KEY (order_id) REFERENCES orders(order_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_negotiations_proposed_slot
        FOREIGN KEY (proposed_slot_id) REFERENCES time_slots(slot_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. notifications: Student Order & Slot Alerts
-- ----------------------------------------------------------------------------
CREATE TABLE notifications (
    notif_id   INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT NOT NULL,
    order_id   INT NULL,
    message    VARCHAR(255) NOT NULL,
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_notifications_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_notifications_order
        FOREIGN KEY (order_id) REFERENCES orders(order_id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 10. order_status_log: Trigger-Maintained Order Lifecycle Audit Trail
-- ----------------------------------------------------------------------------
CREATE TABLE order_status_log (
    log_id     INT AUTO_INCREMENT PRIMARY KEY,
    order_id   INT NOT NULL,
    old_status ENUM(
                   'PLACED',
                   'COUNTER_OFFERED',
                   'ACCEPTED',
                   'PAID',
                   'PREPARING',
                   'READY',
                   'COLLECTED',
                   'REJECTED',
                   'CANCELLED',
                   'NO_SHOW'
               ) NULL,
    new_status ENUM(
                   'PLACED',
                   'COUNTER_OFFERED',
                   'ACCEPTED',
                   'PAID',
                   'PREPARING',
                   'READY',
                   'COLLECTED',
                   'REJECTED',
                   'CANCELLED',
                   'NO_SHOW'
               ) NOT NULL,
    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_order_status_log_order
        FOREIGN KEY (order_id) REFERENCES orders(order_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- PERFORMANCE INDEXES
-- ============================================================================

-- Speeds up live queue queries, slot-based order dashboards, and token scans
CREATE INDEX idx_orders_slot_status
    ON orders (slot_id, status);

-- Speeds up "My Orders" lookup for a logged-in student
CREATE INDEX idx_orders_user
    ON orders (user_id);

-- Speeds up unread notification badge polling (WHERE user_id = ? AND is_read = FALSE)
CREATE INDEX idx_notifications_user_read
    ON notifications (user_id, is_read);

-- Speeds up daily slot generation, date filtering, and per-date token lookup
CREATE INDEX idx_time_slots_date
    ON time_slots (slot_date);

-- Speeds up finding active/expired counter-offers for an order and expiry scheduler job
CREATE INDEX idx_negotiations_order_status
    ON negotiations (order_id, status);

-- Speeds up category-filtered menu browsing of available dishes
CREATE INDEX idx_menu_items_category_avail
    ON menu_items (category_id, is_available);

-- Speeds up fetching status timeline history for an order
CREATE INDEX idx_order_status_log_order
    ON order_status_log (order_id, changed_at);

-- ============================================================================
-- VERIFICATION QUERIES (Uncomment and run after executing schema.sql)
-- ============================================================================
-- SHOW TABLES;
-- DESCRIBE orders;
-- SHOW INDEX FROM orders;
-- SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
--   FROM information_schema.TABLES
--   WHERE TABLE_SCHEMA = 'canteen_db';
-- SELECT CONSTRAINT_NAME, TABLE_NAME, CONSTRAINT_TYPE
--   FROM information_schema.TABLE_CONSTRAINTS
--   WHERE TABLE_SCHEMA = 'canteen_db'
--   ORDER BY TABLE_NAME, CONSTRAINT_TYPE;
