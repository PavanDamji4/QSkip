-- ============================================================================
-- Canteen Pre-Order Management System — Database Seed Data (MySQL 8)
-- ============================================================================
-- Prerequisite: Run schema.sql and procedures_triggers_views.sql first.
--
-- ============================================================================
-- DBMS VIVA NOTES: DEPENDENCY ORDER FOR CLEANUP & INSERTION
-- ============================================================================
-- 1. DELETE / RESET ORDER (Children -> Parents):
--    Because foreign keys enforce referential integrity, child tables must be
--    cleared before their parent tables:
--      order_status_log -> notifications -> negotiations -> payments ->
--      order_items -> orders -> time_slots -> menu_items -> categories -> users.
--    We also wrap cleanup in `SET FOREIGN_KEY_CHECKS = 0/1` and reset
--    AUTO_INCREMENT = 1 so the script is 100% idempotent and re-runnable.
--
-- 2. INSERT ORDER (Parents -> Children):
--    Every child row requires its referenced parent PK to exist first:
--      (1) users & categories (no FKs)
--      (2) menu_items (FK -> categories) & time_slots (no FKs, via generate_slots)
--      (3) orders (FK -> users, time_slots)
--      (4) order_items (FK -> orders, menu_items), payments (FK -> orders),
--          notifications (FK -> users, orders)
--    `order_status_log` rows are generated automatically by the AFTER INSERT
--    and AFTER UPDATE triggers (`trg_log_new_order` and `trg_order_status_log`).
-- ============================================================================

-- Change to CURDATE() + INTERVAL 1 DAY if you run this after 4 PM,
-- so the slots are not already in the past.
SET @seed_date = CURDATE();

-- ----------------------------------------------------------------------------
-- Clean existing data (child-to-parent order) for idempotent re-runs
-- ----------------------------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 0;

DELETE FROM order_status_log;
DELETE FROM notifications;
DELETE FROM negotiations;
DELETE FROM payments;
DELETE FROM order_items;
DELETE FROM orders;
DELETE FROM time_slots;
DELETE FROM menu_items;
DELETE FROM categories;
DELETE FROM users;

ALTER TABLE order_status_log AUTO_INCREMENT = 1;
ALTER TABLE notifications    AUTO_INCREMENT = 1;
ALTER TABLE negotiations     AUTO_INCREMENT = 1;
ALTER TABLE payments         AUTO_INCREMENT = 1;
ALTER TABLE orders           AUTO_INCREMENT = 1;
ALTER TABLE time_slots       AUTO_INCREMENT = 1;
ALTER TABLE menu_items       AUTO_INCREMENT = 1;
ALTER TABLE categories       AUTO_INCREMENT = 1;
ALTER TABLE users            AUTO_INCREMENT = 1;

SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------------------------
-- 1. USERS (1 Manager + 3 Students)
-- Real bcryptjs (cost 10) hashes generated via backend/database/make-hash.js:
--   manager123 => $2b$10$4qpKKOIxsJG2WsCa9APPRO0Ky0NK0qdJDFNmSQoKLYMTnrcNSywxa
--   student123 => $2b$10$aL/IFpa4EFBX/j2l/./80ue.pwRfhP8S4hui4Z6f4263JuxRah9.6
-- ----------------------------------------------------------------------------
INSERT INTO users (name, email, phone, password_hash, role) VALUES
('Rajesh Nair',    'manager@canteen.com', '9876501234', '$2b$10$4qpKKOIxsJG2WsCa9APPRO0Ky0NK0qdJDFNmSQoKLYMTnrcNSywxa', 'MANAGER'),
('Aarav Sharma',   'student@canteen.com', '9876543210', '$2b$10$aL/IFpa4EFBX/j2l/./80ue.pwRfhP8S4hui4Z6f4263JuxRah9.6', 'STUDENT'),
('Rahul Verma',    'rahul@canteen.com',   '9823456781', '$2b$10$aL/IFpa4EFBX/j2l/./80ue.pwRfhP8S4hui4Z6f4263JuxRah9.6', 'STUDENT'),
('Priya Deshmukh', 'priya@canteen.com',   '9765432109', '$2b$10$aL/IFpa4EFBX/j2l/./80ue.pwRfhP8S4hui4Z6f4263JuxRah9.6', 'STUDENT');

SET @mgr_id    = (SELECT user_id FROM users WHERE email = 'manager@canteen.com');
SET @stu_aarav = (SELECT user_id FROM users WHERE email = 'student@canteen.com');
SET @stu_rahul = (SELECT user_id FROM users WHERE email = 'rahul@canteen.com');
SET @stu_priya = (SELECT user_id FROM users WHERE email = 'priya@canteen.com');

-- ----------------------------------------------------------------------------
-- 2. CATEGORIES (5)
-- ----------------------------------------------------------------------------
INSERT INTO categories (name) VALUES
('Snacks'),
('Meals'),
('Beverages'),
('Sweets'),
('Fast Food');

SET @cat_snacks    = (SELECT category_id FROM categories WHERE name = 'Snacks');
SET @cat_meals     = (SELECT category_id FROM categories WHERE name = 'Meals');
SET @cat_beverages = (SELECT category_id FROM categories WHERE name = 'Beverages');
SET @cat_sweets    = (SELECT category_id FROM categories WHERE name = 'Sweets');
SET @cat_fastfood  = (SELECT category_id FROM categories WHERE name = 'Fast Food');

-- ----------------------------------------------------------------------------
-- 3. MENU ITEMS (20 Indian Canteen Items matching frontend/js/mock-data.js)
-- ----------------------------------------------------------------------------
INSERT INTO menu_items (category_id, name, price, prep_minutes, load_units, is_available) VALUES
-- Snacks
(@cat_snacks,    'Kanda Poha with Sev',           30.00,  4, 1, TRUE),
(@cat_snacks,    'Punjabi Samosa (2 pcs)',        25.00,  3, 1, TRUE),
(@cat_snacks,    'Paneer Puff',                   35.00,  4, 1, FALSE),
(@cat_snacks,    'Dahi Papdi Chaat',              45.00,  5, 1, TRUE),
-- Meals
(@cat_meals,     'Masala Dosa',                   55.00,  8, 2, TRUE),
(@cat_meals,     'Idli Sambar (2 pcs)',           40.00,  5, 1, TRUE),
(@cat_meals,     'Aloo Paratha & Curd',           60.00, 10, 2, TRUE),
(@cat_meals,     'Chole Bhature',                 75.00, 10, 3, TRUE),
(@cat_meals,     'Rajma Chawal Bowl',             80.00,  7, 2, TRUE),
(@cat_meals,     'Paneer Butter Masala & 2 Roti',110.00, 12, 3, TRUE),
(@cat_meals,     'Veg Dum Biryani with Raita',    95.00,  8, 2, TRUE),
-- Beverages
(@cat_beverages, 'Cutting Masala Chai',           15.00,  3, 1, TRUE),
(@cat_beverages, 'South Indian Filter Coffee',    25.00,  4, 1, TRUE),
(@cat_beverages, 'Cold Coffee',                   50.00,  5, 1, TRUE),
(@cat_beverages, 'Mango Lassi',                   45.00,  4, 1, TRUE),
-- Sweets
(@cat_sweets,    'Hot Gulab Jamun (2 pcs)',       35.00,  3, 1, TRUE),
(@cat_sweets,    'Walnut Chocolate Brownie',      55.00,  4, 1, FALSE),
-- Fast Food
(@cat_fastfood,  'Mumbai Vada Pav',               25.00,  4, 1, TRUE),
(@cat_fastfood,  'Veg Grilled Sandwich',          50.00,  7, 2, TRUE),
(@cat_fastfood,  'Masala Maggi',                  40.00,  6, 1, FALSE);

-- ----------------------------------------------------------------------------
-- 4. TIME SLOTS (today, today+1, today+2, 10:00 to 17:00, capacity 20)
-- ----------------------------------------------------------------------------
CALL generate_slots(@seed_date,                   '10:00:00', '17:00:00', 20);
CALL generate_slots(@seed_date + INTERVAL 1 DAY,  '10:00:00', '17:00:00', 20);
CALL generate_slots(@seed_date + INTERVAL 2 DAY,  '10:00:00', '17:00:00', 20);

SET @slot_1600 = (SELECT slot_id FROM time_slots WHERE slot_date = @seed_date AND start_time = '16:00:00');
SET @slot_1615 = (SELECT slot_id FROM time_slots WHERE slot_date = @seed_date AND start_time = '16:15:00');
SET @slot_1630 = (SELECT slot_id FROM time_slots WHERE slot_date = @seed_date AND start_time = '16:30:00');

-- ----------------------------------------------------------------------------
-- 5. SAMPLE ORDERS (5 across 3 students in 16:00-16:45 slots on @seed_date)
-- Inserted as PLACED first so trg_log_new_order fires, then stepped through
-- each lifecycle status so trg_order_status_log builds realistic audit history.
-- ----------------------------------------------------------------------------

-- Order 1: Aarav Sharma (PLACED -> ACCEPTED -> PAID -> PREPARING -> READY)
-- Items: Masala Dosa (55*1, load 2) + Cutting Masala Chai (15*2, load 2) => Rs.85, load 4
INSERT INTO orders (user_id, slot_id, status, total_amount, load_units)
VALUES (@stu_aarav, @slot_1600, 'PLACED', 85.00, 4);
SET @ord1 = LAST_INSERT_ID();

INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord1, item_id, 1, price FROM menu_items WHERE name = 'Masala Dosa';
INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord1, item_id, 2, price FROM menu_items WHERE name = 'Cutting Masala Chai';

UPDATE orders SET status = 'ACCEPTED' WHERE order_id = @ord1;
INSERT INTO payments (order_id, amount, method, status, txn_ref)
VALUES (@ord1, 85.00, 'UPI', 'SUCCESS', 'TXN8F4A21C901');
UPDATE orders SET status = 'PAID', token_no = 1, pickup_code = '4829' WHERE order_id = @ord1;
UPDATE orders SET status = 'PREPARING' WHERE order_id = @ord1;
UPDATE orders SET status = 'READY' WHERE order_id = @ord1;

-- Order 2: Rahul Verma (PLACED -> ACCEPTED -> PAID -> PREPARING)
-- Items: Veg Dum Biryani with Raita (95*1, load 2) + Cold Coffee (50*1, load 1) => Rs.145, load 3
INSERT INTO orders (user_id, slot_id, status, total_amount, load_units)
VALUES (@stu_rahul, @slot_1600, 'PLACED', 145.00, 3);
SET @ord2 = LAST_INSERT_ID();

INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord2, item_id, 1, price FROM menu_items WHERE name = 'Veg Dum Biryani with Raita';
INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord2, item_id, 1, price FROM menu_items WHERE name = 'Cold Coffee';

UPDATE orders SET status = 'ACCEPTED' WHERE order_id = @ord2;
INSERT INTO payments (order_id, amount, method, status, txn_ref)
VALUES (@ord2, 145.00, 'CARD', 'SUCCESS', 'TXN3B9E70D412');
UPDATE orders SET status = 'PAID', token_no = 2, pickup_code = '7314' WHERE order_id = @ord2;
UPDATE orders SET status = 'PREPARING' WHERE order_id = @ord2;

-- Order 3: Priya Deshmukh (PLACED -> ACCEPTED -> PAID)
-- Items: Punjabi Samosa (25*2, load 2) + South Indian Filter Coffee (25*1, load 1) => Rs.75, load 3
INSERT INTO orders (user_id, slot_id, status, total_amount, load_units)
VALUES (@stu_priya, @slot_1615, 'PLACED', 75.00, 3);
SET @ord3 = LAST_INSERT_ID();

INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord3, item_id, 2, price FROM menu_items WHERE name = 'Punjabi Samosa (2 pcs)';
INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord3, item_id, 1, price FROM menu_items WHERE name = 'South Indian Filter Coffee';

UPDATE orders SET status = 'ACCEPTED' WHERE order_id = @ord3;
INSERT INTO payments (order_id, amount, method, status, txn_ref)
VALUES (@ord3, 75.00, 'CASH', 'SUCCESS', 'TXN6C1D88A523');
UPDATE orders SET status = 'PAID', token_no = 3, pickup_code = '5906' WHERE order_id = @ord3;

-- Order 4: Aarav Sharma (PLACED -> ACCEPTED)
-- Items: Chole Bhature (75*1, load 3) + Mango Lassi (45*1, load 1) => Rs.120, load 4
INSERT INTO orders (user_id, slot_id, status, total_amount, load_units)
VALUES (@stu_aarav, @slot_1615, 'PLACED', 120.00, 4);
SET @ord4 = LAST_INSERT_ID();

INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord4, item_id, 1, price FROM menu_items WHERE name = 'Chole Bhature';
INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord4, item_id, 1, price FROM menu_items WHERE name = 'Mango Lassi';

UPDATE orders SET status = 'ACCEPTED' WHERE order_id = @ord4;

-- Order 5: Rahul Verma (PLACED)
-- Items: Veg Grilled Sandwich (50*1, load 2) + Hot Gulab Jamun (35*1, load 1) => Rs.85, load 3
INSERT INTO orders (user_id, slot_id, status, total_amount, load_units)
VALUES (@stu_rahul, @slot_1630, 'PLACED', 85.00, 3);
SET @ord5 = LAST_INSERT_ID();

INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord5, item_id, 1, price FROM menu_items WHERE name = 'Veg Grilled Sandwich';
INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
SELECT @ord5, item_id, 1, price FROM menu_items WHERE name = 'Hot Gulab Jamun (2 pcs)';

-- ----------------------------------------------------------------------------
-- Recompute time_slots.used_units dynamically from active orders
-- ----------------------------------------------------------------------------
UPDATE time_slots ts
LEFT JOIN (
    SELECT slot_id, COALESCE(SUM(load_units), 0) AS active_load
    FROM orders
    WHERE status NOT IN ('CANCELLED', 'REJECTED', 'NO_SHOW')
    GROUP BY slot_id
) agg ON agg.slot_id = ts.slot_id
SET ts.used_units = COALESCE(agg.active_load, 0);

-- ----------------------------------------------------------------------------
-- 6. NOTIFICATIONS (6 rows across students and manager, read & unread)
-- ----------------------------------------------------------------------------
INSERT INTO notifications (user_id, order_id, message, is_read) VALUES
(@stu_aarav, @ord1, CONCAT('Order #', @ord1, ' (Token #1) is READY for pickup! Show code 4829.'), FALSE),
(@stu_rahul, @ord2, CONCAT('Order #', @ord2, ' (Token #2) is now being prepared.'), FALSE),
(@stu_priya, @ord3, CONCAT('Payment successful for order #', @ord3, '. Token #3, Pickup code: 5906.'), TRUE),
(@stu_aarav, @ord4, CONCAT('Order #', @ord4, ' accepted. Please complete payment.'), FALSE),
(@mgr_id,    @ord5, CONCAT('New order #', @ord5, ' placed for 4:30 PM - 4:45 PM.'), FALSE),
(@mgr_id,    @ord1, CONCAT('Order #', @ord1, ' payment confirmed via UPI (Token #1).'), TRUE);

-- ============================================================================
-- SANITY CHECK SELECTS (Uncomment and run individually in MySQL Workbench)
-- ============================================================================

-- 1. Row counts for every table
-- SELECT 'users' AS table_name, COUNT(*) AS row_count FROM users
-- UNION ALL SELECT 'categories',       COUNT(*) FROM categories
-- UNION ALL SELECT 'menu_items',       COUNT(*) FROM menu_items
-- UNION ALL SELECT 'time_slots',       COUNT(*) FROM time_slots
-- UNION ALL SELECT 'orders',           COUNT(*) FROM orders
-- UNION ALL SELECT 'order_items',      COUNT(*) FROM order_items
-- UNION ALL SELECT 'payments',         COUNT(*) FROM payments
-- UNION ALL SELECT 'negotiations',     COUNT(*) FROM negotiations
-- UNION ALL SELECT 'notifications',    COUNT(*) FROM notifications
-- UNION ALL SELECT 'order_status_log', COUNT(*) FROM order_status_log;

-- 2. Manager queue view (items_summary + slot + status)
-- SELECT * FROM manager_queue;

-- 3. Top selling items view
-- SELECT * FROM top_selling_items;

-- 4. Active slot availability for @seed_date
-- SELECT * FROM slot_availability WHERE slot_date = @seed_date AND used_units > 0;

-- 5. Status transition audit trail populated by triggers
-- SELECT * FROM order_status_log ORDER BY order_id, log_id;

-- 6. Slot load consistency check (should return ZERO mismatched rows)
-- SELECT
--     ts.slot_id,
--     ts.slot_date,
--     ts.start_time,
--     ts.used_units AS slot_used_units,
--     COALESCE(SUM(CASE WHEN o.status NOT IN ('CANCELLED', 'REJECTED', 'NO_SHOW') THEN o.load_units ELSE 0 END), 0) AS computed_active_load
-- FROM time_slots ts
-- LEFT JOIN orders o ON o.slot_id = ts.slot_id
-- GROUP BY ts.slot_id, ts.slot_date, ts.start_time, ts.used_units
-- HAVING ts.used_units <> computed_active_load;
