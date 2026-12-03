# QSkip — Campus Canteen Pre-Order System
## Short Project Report

**Project title:** QSkip — Slot-Based Campus Canteen Pre-Ordering and Pickup Queue  
**Technology:** HTML, CSS, JavaScript, Node.js / Express, MySQL 8  
**Database:** `canteen_db` (MySQL 8.0.46, InnoDB)

## Abstract

QSkip is a campus canteen pre-order application that lets students choose food and a pickup time before arriving at the canteen. The manager reviews each request, can accept it or suggest another slot, and prepares paid orders in a slot-based queue. Students can follow order status and show a pickup code at collection. QSkip combines a browser interface, an Express API and a MySQL database to coordinate menu availability, slot capacity, orders, payments and collection.

## 1. Introduction and Project Overview

### Introduction

Short breaks between classes can create long queues at a campus canteen. Students may not know which food is available or when an order will be ready. At the same time, the canteen needs to spread work across pickup times and avoid accepting more workload than a slot can handle. QSkip provides a shared place for students to request a pickup time and for managers to review and organize orders.

### Problem statement

Students need a reliable way to order food before reaching the canteen and see when to collect it. Canteen staff need clear order details and control over the work accepted for each pickup window. The project addresses these needs with a database-backed ordering, negotiation, payment and pickup workflow.

### Objectives

1. Let students browse the current menu and see item availability.
2. Let students request a pickup slot and track their order.
3. Let managers accept, reject or counter-offer on a request, and manage menu items and slot capacity.
4. Organize paid orders by pickup slot and assign a token and pickup code.
5. Keep order, payment, notification and status history consistent in MySQL.
6. Demonstrate the complete workflow through the student interface, manager interface and MySQL Workbench.

### Project overview and features

QSkip has two user roles. Students register and sign in, browse menu categories, add items to a cart, select a pickup window, respond to manager counter-offers, make a simulated payment, and view their order status and live queue. Managers sign in to review incoming requests, accept or reject them, propose alternate pickup times, update the menu, adjust slot capacity, move orders through preparation, and confirm pickup using the displayed code.

The application has a web frontend built with HTML, CSS and JavaScript. An Express server serves the pages and handles authenticated API requests. MySQL is the source of truth for menu items, available slots, orders, payments, negotiations, notifications and reporting. Payment is simulated for this academic demonstration; no real payment provider is connected.

### How an order works

1. A student selects available menu items and requests a pickup slot.
2. QSkip checks the slot and reserves the order’s workload subject to its capacity.
3. The manager accepts or rejects the request, or proposes a different slot.
4. If there is a counter-offer, the student sees its expiry timer and accepts or declines before it expires. An unanswered offer expires and its order is cancelled.
5. After the manager’s accepted terms are confirmed, the student pays. Successful payment assigns a sequential token and pickup code.
6. The manager prepares paid orders in pickup-slot order and marks them ready.
7. The student shows the pickup code and the manager verifies it before marking the order collected.

### Main screens

[[SCREENSHOT: Student menu — show menu categories, food items, prices and availability. Add your application screenshot here.]]

[[SCREENSHOT: Student order and pickup slot — show the cart or order screen with the selected pickup window. Add your application screenshot here.]]

[[SCREENSHOT: Manager order review — show the manager decision or counter-offer screen. Add your application screenshot here.]]

[[SCREENSHOT: Student queue / pickup — show the token, order status and pickup code, with private information hidden if needed. Add your application screenshot here.]]

## 2. Order Status Process Cycle

This cycle shows the application’s main order states and the actions that move an order between them. A manager can accept, reject or counter-offer on a placed request. A student accepts a counter-offer to proceed with the manager-approved slot; a declined or expired counter-offer cancels the order. Payment moves an accepted order to the pickup queue. Orders that are not collected can become `NO_SHOW` after the pickup grace period.

[[PROCESS_CYCLE]]

*Figure 1. QSkip order status life cycle. Source image supplied for this report.*

## 3. Entity Relationship Diagram

The ER diagram presents the ten base tables and their primary relationships. `order_items` is the junction table between orders and menu items: each order can contain multiple items, and each menu item can appear in many orders. The diagram marks primary keys (`PK`), foreign keys (`FK`) and unique values (`UQ`).

[[ER_DIAGRAM]]

*Figure 2. Entity relationship diagram for the QSkip database.*

### Main relationships

| Relationship | Cardinality | Meaning |
|---|---|---|
| `users` → `orders` | 1 to many | One student can place multiple orders; each order belongs to one user. |
| `time_slots` → `orders` | 1 to many | A pickup slot can be selected by multiple orders; each order has one current slot. |
| `categories` → `menu_items` | 1 to many | One category contains multiple menu items; each item belongs to one category. |
| `orders` ↔ `menu_items` through `order_items` | many to many | An order contains items, and an item can appear in different orders. |
| `orders` → `payments` | 1 to zero-or-one | An order may have one payment record. |
| `orders` → `negotiations` | 1 to many | An order can have counter-offer history. |
| `users` → `notifications` | 1 to many | A user can receive multiple notifications. |
| `orders` → `order_status_log` | 1 to many | An order can have multiple status-history records. |

## 4. Database Schema

The current database contains **10 base tables** and **5 views**. A view is a saved query, not an additional base table. Thus, Workbench can list 15 objects when it displays both tables and views. All base tables use the InnoDB storage engine.

In the schema summary below, `PK` means primary key, `FK` means foreign key, `UQ` means unique constraint, and `NN` means `NOT NULL`.

### 4.1 Tables and attributes

#### `users` — student and manager accounts

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `user_id` | INT AUTO_INCREMENT | PK | Account identifier. |
| `name` | VARCHAR(100) | NN | Name shown in the application. |
| `email` | VARCHAR(150) | NN, UQ | Login email; unique per account. |
| `phone` | VARCHAR(20) | NN | Contact number. |
| `password_hash` | VARCHAR(255) | NN | Password hash; plain password is not stored. |
| `role` | ENUM('STUDENT','MANAGER') | NN, default STUDENT | Account role used for access control. |
| `created_at` | TIMESTAMP | NN, default current timestamp | Account creation time. |

#### `categories` — menu categories

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `category_id` | INT AUTO_INCREMENT | PK | Category identifier. |
| `name` | VARCHAR(80) | NN, UQ | Unique category label. |

#### `menu_items` — food and drink catalogue

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `item_id` | INT AUTO_INCREMENT | PK | Menu item identifier. |
| `category_id` | INT | NN, FK → `categories.category_id` | Category membership. |
| `name` | VARCHAR(120) | NN | Menu item name. |
| `price` | DECIMAL(8,2) | NN, CHECK ≥ 0 | Current price in INR. |
| `prep_minutes` | INT | NN, CHECK > 0 | Preparation-time estimate. |
| `load_units` | INT | NN, CHECK > 0 | Slot workload for one item unit. |
| `is_available` | BOOLEAN | NN, default TRUE | Whether students can order the item. |

#### `time_slots` — dated pickup windows and capacity

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `slot_id` | INT AUTO_INCREMENT | PK | Slot identifier. |
| `slot_date` | DATE | NN | Date of pickup. |
| `start_time` | TIME | NN; part of UQ | Pickup-window start. |
| `end_time` | TIME | NN; CHECK end after start | Pickup-window end. |
| `capacity_units` | INT | NN, CHECK > 0 | Maximum workload allowed in the slot. |
| `used_units` | INT | NN, default 0, CHECK 0 through capacity | Workload currently reserved. |
| `is_open` | BOOLEAN | NN, default TRUE | Whether the manager allows new orders. |

Unique key `uq_time_slots_date_start` on (`slot_date`, `start_time`) prevents duplicate slot start times for the same date.

#### `orders` — one order header per request

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `order_id` | INT AUTO_INCREMENT | PK | Order identifier. |
| `user_id` | INT | NN, FK → `users.user_id` | Student who placed the order. |
| `slot_id` | INT | NN, FK → `time_slots.slot_id` | Current pickup slot. |
| `status` | ENUM of order states | NN, default PLACED | Current lifecycle state. |
| `total_amount` | DECIMAL(10,2) | NN, default 0, CHECK ≥ 0 | Order amount in INR. |
| `load_units` | INT | NN, default 0, CHECK ≥ 0 | Workload reserved by this order. |
| `token_no` | INT | NULL until payment | Sequential token for pickup. |
| `pickup_code` | CHAR(4) | NULL until payment | Code checked during collection. |
| `created_at` | TIMESTAMP | NN, default current timestamp | Order creation time. |
| `updated_at` | TIMESTAMP | NN, automatic update | Last order update time. |

Order states are `PLACED`, `COUNTER_OFFERED`, `ACCEPTED`, `PAID`, `PREPARING`, `READY`, `COLLECTED`, `REJECTED`, `CANCELLED`, and `NO_SHOW`.

#### `order_items` — order/menu junction and price snapshot

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `order_id` | INT | Composite PK; FK → `orders.order_id` | Order containing this line. |
| `item_id` | INT | Composite PK; FK → `menu_items.item_id` | Menu item on this line. |
| `quantity` | INT | NN, CHECK > 0 | Number of item units. |
| `price_at_order` | DECIMAL(8,2) | NN, CHECK ≥ 0 | Price snapshot when ordered. |

The composite primary key is (`order_id`, `item_id`). The stored price preserves historical bills if the current menu price changes.

#### `payments` — simulated payment record

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `payment_id` | INT AUTO_INCREMENT | PK | Payment identifier. |
| `order_id` | INT | NN, UQ, FK → `orders.order_id` | At most one payment record per order. |
| `amount` | DECIMAL(10,2) | NN, CHECK ≥ 0 | Amount recorded. |
| `method` | ENUM('UPI','CARD','CASH') | NN | Selected demo payment method. |
| `status` | ENUM('SUCCESS','FAILED','REFUNDED') | NN, default SUCCESS | Payment result. |
| `txn_ref` | VARCHAR(100) | NULL | Simulated transaction reference. |
| `paid_at` | TIMESTAMP | NN, default current timestamp | Payment time. |

#### `negotiations` — manager counter-offers

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `offer_id` | INT AUTO_INCREMENT | PK | Counter-offer identifier. |
| `order_id` | INT | NN, FK → `orders.order_id` | Negotiated order. |
| `proposed_slot_id` | INT | NN, FK → `time_slots.slot_id` | Alternate pickup window. |
| `message` | VARCHAR(255) | NULL | Manager’s explanation. |
| `status` | ENUM('PENDING','ACCEPTED','DECLINED','EXPIRED') | NN, default PENDING | Offer state. |
| `created_at` | TIMESTAMP | NN, default current timestamp | Offer creation time. |
| `expires_at` | DATETIME | NN | Deadline for student response. |

#### `notifications` — stored user messages

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `notif_id` | INT AUTO_INCREMENT | PK | Notification identifier. |
| `user_id` | INT | NN, FK → `users.user_id` | Notification recipient. |
| `order_id` | INT | NULL, FK → `orders.order_id` | Related order, if applicable. |
| `message` | VARCHAR(255) | NN | Notification text. |
| `is_read` | BOOLEAN | NN, default FALSE | Read/unread state. |
| `created_at` | TIMESTAMP | NN, default current timestamp | Notification time. |

#### `order_status_log` — order lifecycle audit

| Attribute | Type | Key / constraint | Purpose |
|---|---|---|---|
| `log_id` | INT AUTO_INCREMENT | PK | Audit-row identifier. |
| `order_id` | INT | NN, FK → `orders.order_id` | Order being tracked. |
| `old_status` | ENUM of order states | NULL for initial state | Previous status. |
| `new_status` | ENUM of order states | NN | New status. |
| `changed_at` | TIMESTAMP | NN, default current timestamp | Time of status change. |

### 4.2 Important keys and constraints

- Primary keys uniquely identify rows. The composite key on `order_items` prevents duplicate item lines within an order.
- Foreign keys keep relationships valid and prevent orphan rows. Order history restricts deleting referenced users and slots; dependent line, negotiation and audit records follow their parent delete rules.
- Unique constraints prevent duplicate user emails, category names, slot starts for a date, and payment records for an order.
- Check constraints reject negative prices and totals, non-positive quantities/preparation/load values, invalid slot intervals, and slot usage above capacity.
- ENUM columns restrict roles, order states, offer states and payment values to values recognized by the application.

## 5. SQL Queries with Outputs and Screenshot Spaces

Run the following examples in MySQL Workbench after selecting `canteen_db`. The live database was checked on 2 December 2026. Row counts can change while the application is used. The screenshots below are intentionally left for you to add from your own Workbench and application sessions.

### 5.1 DDL — inspect project objects and table structure

```sql
USE canteen_db;
SHOW FULL TABLES;
SHOW CREATE TABLE orders;
```

**Verified output:** 10 base tables and 5 views. `SHOW FULL TABLES` lists both kinds of objects. The `orders` definition has primary key `order_id`, foreign keys to `users` and `time_slots`, checks on `total_amount` and `load_units`, and indexes used for slot/status and student-order lookups.

[[SCREENSHOT: MySQL Workbench — SHOW FULL TABLES output and SHOW CREATE TABLE orders definition. Add your screenshot here.]]

### 5.2 DQL, JOIN and aggregate — menu items per category

```sql
SELECT c.name AS category, COUNT(mi.item_id) AS menu_item_count
FROM categories AS c
LEFT JOIN menu_items AS mi ON mi.category_id = c.category_id
GROUP BY c.category_id, c.name
ORDER BY c.name;
```

**Verified output:**

| Category | Menu items |
|---|---:|
| Beverages | 4 |
| Fast Food | 3 |
| Meals | 7 |
| Snacks | 4 |
| Sweets | 2 |

[[SCREENSHOT: MySQL Workbench — category count query and all five result rows. Add your screenshot here.]]

### 5.3 Multi-table JOIN — latest order and its items

```sql
SELECT o.order_id, u.name AS student, ts.slot_date, ts.start_time,
       o.status, mi.name AS menu_item, oi.quantity, oi.price_at_order
FROM orders AS o
JOIN users AS u ON u.user_id = o.user_id
JOIN time_slots AS ts ON ts.slot_id = o.slot_id
JOIN order_items AS oi ON oi.order_id = o.order_id
JOIN menu_items AS mi ON mi.item_id = oi.item_id
ORDER BY o.created_at DESC, o.order_id DESC
LIMIT 10;
```

**Verified output:** the latest checked row was order `8`, status `COLLECTED`, pickup time `11:00`, item `South Indian Filter Coffee`, quantity `1`. Run the query again for the current live row and exact price/date.

[[SCREENSHOT: MySQL Workbench — latest-order multi-table JOIN result. Add your screenshot here.]]

### 5.4 Subquery — available items above average price

```sql
SELECT name, price
FROM menu_items
WHERE is_available = TRUE
  AND price > (SELECT AVG(price)
               FROM menu_items
               WHERE is_available = TRUE)
ORDER BY price DESC;
```

The inner query finds the average price of available items; the outer query returns available items priced above that average. The exact rows depend on current prices and availability.

[[SCREENSHOT: MySQL Workbench — subquery and its result grid of available items above the average price. Add your screenshot here.]]

### 5.5 Aggregate — orders grouped by status

```sql
SELECT status, COUNT(*) AS order_count
FROM orders
GROUP BY status
ORDER BY order_count DESC, status;
```

**Verified output snapshot:** 8 orders — `COLLECTED` 3, `NO_SHOW` 3, `ACCEPTED` 1, and `CANCELLED` 1. These values change as new orders are placed and completed.

[[SCREENSHOT: MySQL Workbench — order-status aggregate and current result grid. Add your screenshot here.]]

### 5.6 DQL — real pickup-slot capacity

```sql
SELECT slot_id, slot_date, start_time, end_time,
       used_units, capacity_units, remaining_units, slot_status
FROM slot_availability
WHERE slot_date >= CURDATE()
ORDER BY slot_date, start_time
LIMIT 20;
```

`slot_availability` is a view. It calculates remaining units from capacity and current usage and labels each slot `OPEN`, `FULL` or `CLOSED`.

[[SCREENSHOT: MySQL Workbench — slot_availability query showing capacity, used and remaining units. Add your screenshot here.]]

### 5.7 DML — demonstrate safe insert, update and delete

This DML example uses a temporary table so the demonstration does not add test rows to QSkip’s real student, menu or order data.

```sql
CREATE TEMPORARY TABLE qskip_dml_demo (
  demo_id INT PRIMARY KEY,
  note VARCHAR(80) NOT NULL
);
INSERT INTO qskip_dml_demo VALUES (1, 'QSkip DML demonstration');
UPDATE qskip_dml_demo
SET note = 'Updated temporary demo row'
WHERE demo_id = 1;
SELECT * FROM qskip_dml_demo;
DELETE FROM qskip_dml_demo WHERE demo_id = 1;
DROP TEMPORARY TABLE qskip_dml_demo;
```

**Expected output:** one row with `demo_id = 1` and note `Updated temporary demo row` after the `SELECT`; the temporary table is then removed.

[[SCREENSHOT: MySQL Workbench — temporary-table DML query and SELECT output. Add your screenshot here.]]

### 5.8 Live database summary

| Database check | Verified result on 2 December 2026 |
|---|---:|
| Base tables | 10 |
| Views | 5 |
| Stored procedures | 9 |
| Triggers | 3 |
| Users | 5 |
| Menu categories | 5 |
| Menu items | 20 |
| Pickup slots | 84 |
| Orders | 8 |
| Payment records | 6 |

[[SCREENSHOT: MySQL Workbench — database/schema tree or db-check output showing the QSkip objects. Add your screenshot here.]]

## 6. Conclusion

QSkip provides a practical way for students to pre-order canteen food and collect it at an agreed pickup time. The student screens show the menu, slot choices, counter-offer timer, order status, token and pickup code. Manager screens support decisions, slot capacity and preparation. The MySQL database keeps those actions connected through related tables, keys and constraints, while the Express backend coordinates the application workflow. Together, the web application and database demonstrate how a DBMS can support a complete campus service from ordering through verified pickup.
