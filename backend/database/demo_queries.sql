-- Canteen Pre-Order System: queries for the DBMS demonstration
-- Run after schema.sql, procedures_triggers_views.sql, and seed.sql.
-- These SELECT statements are read-only. The final CALL block creates a real
-- order; run it only once with an available student, menu item, and future slot.

USE canteen_db;

-- 1. DDL inspection: list base tables and inspect the order table definition.
SHOW FULL TABLES WHERE Table_type = 'BASE TABLE';
SHOW CREATE TABLE orders;

-- 2. DQL + JOIN + aggregate: count menu items in each category.
SELECT c.name AS category, COUNT(mi.item_id) AS menu_item_count
FROM categories AS c
LEFT JOIN menu_items AS mi ON mi.category_id = c.category_id
GROUP BY c.category_id, c.name
ORDER BY c.name;

-- 3. DQL: display real pickup slots and their derived availability.
-- Replace the date with a date that has generated slots.
SELECT slot_id, slot_date, start_time, end_time, used_units,
       capacity_units, remaining_units, slot_status
FROM slot_availability
WHERE slot_date = CURDATE()
ORDER BY start_time;

-- 4. JOIN across users, orders, slots, order lines, and menu items.
SELECT o.order_id, u.name AS student, ts.slot_date, ts.start_time,
       o.status, mi.name AS menu_item, oi.quantity, oi.price_at_order
FROM orders AS o
JOIN users AS u ON u.user_id = o.user_id
JOIN time_slots AS ts ON ts.slot_id = o.slot_id
JOIN order_items AS oi ON oi.order_id = o.order_id
JOIN menu_items AS mi ON mi.item_id = oi.item_id
ORDER BY o.created_at DESC, o.order_id DESC
LIMIT 20;

-- 5. Subquery: available items priced above the average available-item price.
SELECT name, price
FROM menu_items
WHERE is_available = TRUE
  AND price > (SELECT AVG(price) FROM menu_items WHERE is_available = TRUE)
ORDER BY price DESC;

-- 6. Aggregate functions: number of orders in each lifecycle status.
SELECT status, COUNT(*) AS order_count
FROM orders
GROUP BY status
ORDER BY order_count DESC, status;

-- 7. Reusable reporting views.
SELECT * FROM manager_queue ORDER BY slot_date, start_time, created_at;
SELECT * FROM daily_sales_report ORDER BY slot_date DESC;
SELECT * FROM top_selling_items ORDER BY total_quantity_sold DESC;
SELECT * FROM queue_view ORDER BY slot_id, token_no;

-- 8. DML demonstration: the app calls this procedure when a student places an
-- order. Choose a real student_id, an open future slot_id, and an available
-- item_id first. It commits a live order and updates slot capacity atomically.
-- SET @student_id = 2;
-- SET @slot_id = 999;
-- SET @item_id = 1;
-- CALL place_order(@student_id, @slot_id,
--   JSON_ARRAY(JSON_OBJECT('item_id', @item_id, 'qty', 1)),
--   @created_order_id, @status_message);
-- SELECT @created_order_id AS order_id, @status_message AS result;
