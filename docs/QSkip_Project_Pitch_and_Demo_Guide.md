# QSkip — Campus Canteen Pre-Order & Live Pickup Queue
## Project Pitch, Demonstration Steps and MySQL Workbench Guide

Prepared for the DBMS project presentation, demonstration, report discussion and viva.

[[DIAGRAM]]

## 1. Project pitch

### Problem statement
Campus canteens become crowded during short breaks. Students may not know what is available or how long an order will take, while kitchen staff receive an unpredictable rush. A token alone does not reserve a realistic preparation window or limit workload.

### Solution and objectives
QSkip is a slot-based campus canteen pre-order system. Students browse live menu availability, request a pickup window, receive a manager decision, pay after accepting the agreed slot, and track a sequential pickup token. Managers control menu stock, slot capacity, order decisions and fulfillment. MySQL stores the operational data and enforces relationships and capacity rules.

- Reduce counter waiting by letting students order ahead.
- Match kitchen workload to configurable capacity in each pickup slot.
- Make order, payment and pickup progress visible to students and managers.
- Demonstrate relational design, constraints, joins, subqueries, aggregates, views, stored procedures and triggers.

### 60–90 second speaking script
“QSkip helps students avoid canteen queues between classes. A student chooses available food and requests a pickup slot. The database checks whether the slot has capacity. The manager can accept the request or propose a different pickup time. The student confirms the offer before its expiry and completes payment. Only then is a sequential token added to the pickup queue. The manager prepares orders by slot, marks them ready, and verifies collection with a pickup code. MySQL stores the users, menu, slots, orders, payments, negotiations, notifications and status history. Constraints, foreign keys, transactions, procedures, triggers and views keep this workflow consistent and make the live queue and reports available to both roles.”

### Project scope and roles
- **Student:** register/login, browse menu and availability, choose a slot, place an order, respond to an offer, pay, view token/queue/status and show pickup code.
- **Manager:** review orders, accept/reject/counter-offer, manage menu availability, adjust slot capacity, progress preparation, verify pickup and inspect reports.

### Business rules to explain
- A request reserves workload against its requested slot. Transactional capacity checks prevent overbooking.
- A manager counter-offer expires if unanswered. The expiry procedure marks the offer EXPIRED and order CANCELLED, releases capacity and notifies the student.
- The student pays after accepting the agreed slot. Successful payment assigns the queue token and pickup code.
- The queue is separated by pickup slot and ordered by token. The student-facing queue view omits names.
- The pickup code verifies handoff; it is not a password or payment credential.

## 2. Working cycle
Use the included cycle image while narrating student, manager and database actions. Token assignment happens only after successful payment.

## 3. Database design for viva

### Object count
The database `canteen_db` contains **10 base tables and 5 views**. Views are saved SELECT definitions, not additional base tables. Thus Workbench can list 15 schema objects while the project has 10 relational base tables.

### Ten base tables
| Table | Purpose and important attributes |
|---|---|
| `users` | Student and manager accounts; `user_id` PK, name, email (unique), phone, password_hash, role, created_at. |
| `categories` | Normalized menu categories; `category_id` PK, unique name. |
| `menu_items` | Dishes and availability; `item_id` PK, `category_id` FK, name, price, prep_minutes, load_units, is_available. |
| `time_slots` | Pickup windows/capacity; `slot_id` PK, slot_date, start_time, end_time, capacity_units, used_units, is_open. |
| `orders` | Order header; `order_id` PK, `user_id` and `slot_id` FKs, status, total_amount, load_units, token_no, pickup_code, timestamps. |
| `order_items` | Order/menu many-to-many lines; composite PK (`order_id`,`item_id`), quantity, price_at_order; both columns are FKs. |
| `payments` | Payment record; `payment_id` PK, unique `order_id` FK, amount, method, status, txn_ref, paid_at. |
| `negotiations` | Counter-offer history; `offer_id` PK, `order_id` and proposed_slot_id FKs, message, status, created_at, expires_at. |
| `notifications` | Student alerts; `notif_id` PK, `user_id` FK, nullable `order_id` FK, message, is_read, created_at. |
| `order_status_log` | Lifecycle audit; `log_id` PK, `order_id` FK, old_status, new_status, changed_at; maintained by trigger. |

### Five views
- `manager_queue`: manager order and slot worklist with summarized order items.
- `daily_sales_report`: paid revenue and order totals grouped by pickup date.
- `top_selling_items`: item quantities/revenue across paid and fulfilled orders.
- `slot_availability`: used, capacity, remaining units and OPEN/FULL/CLOSED status.
- `queue_view`: anonymous paid/active pickup tokens for student queue display.

### Keys, constraints and normalization
- Primary keys identify rows. The composite key on `order_items` prevents duplicate lines for the same item in one order.
- Foreign keys prevent orphan references. RESTRICT protects historical/master data; CASCADE removes dependent child rows; SET NULL preserves a notification if its order reference is removed.
- UNIQUE constraints prevent duplicate email, category name, slot start per date and multiple payment records per order.
- CHECK constraints enforce positive quantities/prep/load and non-negative prices/totals; capacity must remain within limits and slot end must follow slot start. ENUM domains restrict role and lifecycle values.
- 3NF separates categories from menu items, slots from orders, and negotiations/audit history from orders. `price_at_order` preserves the historical sale price if menu prices change.

### Relationship sketch
```text
users 1 ──< orders >── 1 time_slots
orders 1 ──< order_items >── 1 menu_items >── 1 categories
orders 1 ── 0..1 payments
orders 1 ──< negotiations >── 1 time_slots (proposed slot)
users 1 ──< notifications; orders 0..1 ──< notifications
orders 1 ──< order_status_log
```

## 4. Live demonstration plan
1. Start MySQL and the backend. Open `http://localhost:3000` and `/api/health`; show database readiness.
2. Sign in as student `student@canteen.com` / `student123`. Show menu categories, availability and prices backed by MySQL.
3. Add food to cart and request a future open pickup slot. Explain capacity and kitchen load.
4. In a second browser session sign in as manager `manager@canteen.com` / `manager123`. Review the request; accept it or propose another slot.
5. Return to the student session. Show the counter-offer expiry timer; accept before it reaches zero. Explain that an expired offer cannot be paid.
6. Complete demo payment. Show the pickup token and code; open the slot-specific queue.
7. As manager, mark the order preparing and ready. Then verify collection with the pickup code.
8. Run the Workbench read queries below and explain base tables versus views, joins, subquery, aggregate and derived availability.

Demo credentials are seeded local-project accounts. Change them before any public deployment; do not publish real account passwords in a submitted report.

## 5. MySQL Workbench query run sheet
Connect to the project MySQL server and run each block separately. Inspection/SELECT queries are read-only. The DML example uses a temporary table. Do not run `schema.sql` or `seed.sql` during a live demo because they reset project data.

### A. Select schema and count base tables vs views (DQL)
```sql
USE canteen_db;
SELECT TABLE_TYPE, COUNT(*) AS object_count
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
GROUP BY TABLE_TYPE ORDER BY TABLE_TYPE;
SHOW FULL TABLES;
```

### B. Inspect DDL and constraints
```sql
SHOW CREATE TABLE orders;
SHOW CREATE TABLE order_items;
SHOW INDEX FROM orders;
SELECT TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE
FROM information_schema.TABLE_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
ORDER BY TABLE_NAME, CONSTRAINT_TYPE, CONSTRAINT_NAME;
```

### C. JOIN + GROUP BY + aggregate: menu items per category
```sql
SELECT c.name AS category, COUNT(mi.item_id) AS item_count,
       ROUND(AVG(mi.price), 2) AS average_price
FROM categories c LEFT JOIN menu_items mi ON mi.category_id = c.category_id
GROUP BY c.category_id, c.name ORDER BY c.name;
```

### D. Multi-table JOIN: recent order details
```sql
SELECT o.order_id, u.name AS student, ts.slot_date, ts.start_time,
       o.status, mi.name AS item, oi.quantity, oi.price_at_order
FROM orders o JOIN users u ON u.user_id = o.user_id
JOIN time_slots ts ON ts.slot_id = o.slot_id
JOIN order_items oi ON oi.order_id = o.order_id
JOIN menu_items mi ON mi.item_id = oi.item_id
ORDER BY o.created_at DESC, o.order_id DESC LIMIT 20;
```

### E. Subquery: available dishes above the average price
```sql
SELECT name, price FROM menu_items
WHERE is_available = TRUE
  AND price > (SELECT AVG(price) FROM menu_items WHERE is_available = TRUE)
ORDER BY price DESC;
```

### F. Aggregate: order count by lifecycle status
```sql
SELECT status, COUNT(*) AS order_count,
       ROUND(AVG(total_amount), 2) AS average_order_value
FROM orders GROUP BY status ORDER BY order_count DESC, status;
```

### G. Real slot capacity and availability (view)
```sql
SELECT slot_id, slot_date, start_time, end_time, used_units,
       capacity_units, remaining_units, slot_status
FROM slot_availability WHERE slot_date >= CURDATE()
ORDER BY slot_date, start_time LIMIT 30;
```

### H. Queue by pickup slot (view)
```sql
SELECT q.slot_id, ts.slot_date, ts.start_time, q.token_no, q.status
FROM queue_view q JOIN time_slots ts ON ts.slot_id = q.slot_id
ORDER BY ts.slot_date, ts.start_time, q.token_no;
```

### I. Safe DML demonstration on a temporary table
```sql
CREATE TEMPORARY TABLE qskip_dml_demo (
  demo_id INT PRIMARY KEY, note VARCHAR(80) NOT NULL
);
INSERT INTO qskip_dml_demo VALUES (1, 'QSkip DML demonstration');
UPDATE qskip_dml_demo SET note = 'Updated temporary demo row' WHERE demo_id = 1;
SELECT * FROM qskip_dml_demo;
DELETE FROM qskip_dml_demo WHERE demo_id = 1;
DROP TEMPORARY TABLE qskip_dml_demo;
```

### Expected query observations
- The object-count query should show 10 BASE TABLE objects and 5 VIEW objects after all database scripts are loaded. `SHOW FULL TABLES` lists 15 objects.
- Menu, order, queue and slot rows vary with current database content and date. Capture the actual Workbench result grid during rehearsal rather than copying invented values.
- The DML demo shows one temporary row after insert/update and leaves project tables unchanged after dropping the temporary table.

### Verified live database snapshot (2 December 2026)
The project database was checked against the running MySQL 8.0.46 server. This is a useful reference for the expected shape of the live query results; row values can change during the demonstration.

| Check | Result |
|---|---|
| Base tables / views | 10 / 5 |
| Menu items / pickup slots | 20 / 84 |
| Students and managers / categories | 5 / 5 |
| Orders / payments | 8 / 6 |

| Menu category | Items |
|---|---:|
| Beverages | 4 |
| Fast Food | 3 |
| Meals | 7 |
| Snacks | 4 |
| Sweets | 2 |

Current order-status aggregate: ACCEPTED 1, COLLECTED 3, CANCELLED 1, NO_SHOW 3. Use the live query result during the presentation if these counts have changed.

### SQL command families
- **DDL:** define objects (`CREATE TABLE`, `CREATE VIEW`, `CREATE INDEX`); inspect with `SHOW CREATE TABLE`.
- **DML:** insert/change/delete rows; the app writes through stored procedures.
- **DQL:** read rows with `SELECT`, joins, subqueries, grouping and views.
- **TCL:** transactions and rollback coordinate order, capacity and payment updates.
- **DCL:** MySQL `GRANT` / `REVOKE` manage privileges; no GRANT needs to be run in the demo.

## 6. Suggested viva answers
- **Why does Workbench show 15 objects while the report says 10 tables?** Workbench also lists views. There are 10 base tables and 5 views.
- **Why separate `order_items`?** It resolves the many-to-many relationship between orders and menu items and stores quantity and historical unit price.
- **Why `price_at_order`?** It preserves the paid price if the live menu price changes.
- **How is overbooking prevented?** Capacity is checked and reserved transactionally with database locking; CHECK rules also constrain used units.
- **When is a token assigned?** After payment succeeds, keeping unpaid requests out of the paid pickup queue.
- **What is a view?** A named SELECT query that exposes current/derived information without storing a copied result table.
- **Why use foreign keys?** They prevent orphan references and maintain valid relationships.
- **What does offer expiry do?** The scheduled `expire_stale_orders` procedure expires pending offers, cancels their orders, releases capacity and notifies students.
- **How does the design use normalization?** Related entities and repeating order lines are split into tables to reduce duplication and update anomalies.

## 7. Conclusion and files to have ready
QSkip demonstrates how relational design supports a useful campus workflow. Normalized tables capture users, menu, slots, orders and fulfillment; keys and constraints protect data quality; procedures and transactions coordinate ordering and payment; views support queue and reporting screens.

- `backend/database/schema.sql` — database and 10 base tables
- `backend/database/procedures_triggers_views.sql` — procedures, triggers and 5 views
- `backend/database/seed.sql` — local demo rows/accounts
- `backend/database/demo_queries.sql` — SQL query examples
- `docs/ER_Diagram.png` — entity relationship diagram
- `docs/QSkip_Working_Cycle.png` — standalone workflow image
