
-- 1. users: Students and Canteen Managers
CREATE TABLE users (
    user_id       INT AUTO_INCREMENT PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    email         VARCHAR(150) NOT NULL,
    phone         VARCHAR(20) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          ENUM('STUDENT', 'MANAGER') NOT NULL DEFAULT 'STUDENT',
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT uq_users_email UNIQUE (email)
);

-- 2. categories: Normalized Menu Categories
CREATE TABLE categories (
    category_id INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(80) NOT NULL,

    CONSTRAINT uq_categories_name UNIQUE (name)
) 

-- 3. menu_items: Canteen Catalog with Prep Time & Kitchen Load Units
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
) 

-- 4. time_slots: 15-Minute Pickup Windows & Capacity Tracking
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
) 

-- 5. orders: Student Pre-Orders & Pickup Token Metadata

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
) 

-- 6. order_items: Line Items Linking Orders to Menu Items (Composite PK)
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
)

-- 7. payments: 1-to-1 Payment Record per Order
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
) 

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
) 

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
) 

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
)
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
