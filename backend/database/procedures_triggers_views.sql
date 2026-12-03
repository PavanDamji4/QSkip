-- ============================================================================
-- Canteen Pre-Order Management System
-- Stored Procedures, Triggers & Views (MySQL 8, InnoDB)
-- ============================================================================
-- Prerequisite: Run backend/database/schema.sql first inside `USE canteen_db;`.
-- Safe to re-run in MySQL Workbench using "Execute All" (lightning bolt).
--
-- ============================================================================
-- DBMS VIVA CONCEPT MAP (WHERE EACH CONCEPT IS IMPLEMENTED)
-- ============================================================================
-- 1. Transaction (ACID):
--    - Every stored procedure wraps multi-table writes in START TRANSACTION /
--      COMMIT / ROLLBACK so order creation, capacity updates, payments, and
--      status transitions execute atomically.
-- 2. SELECT ... FOR UPDATE (Row-Level Locking):
--    - Used in `place_order`, `manager_decide_order`, `create_counter_offer`,
--      `respond_to_offer`, `pay_order`, `update_order_status`, `close_slot`,
--      `expire_stale_orders`, and `generate_slots` to prevent lost updates and
--      race-condition overbooking under concurrent requests.
-- 3. Deadlock Avoidance (Consistent Lock Ordering):
--    - Implemented in `respond_to_offer` when locking both the old and new
--      `time_slots` rows in ASCENDING `slot_id` order (`MIN` first, `MAX`
--      second), eliminating circular wait between concurrent slot swaps.
-- 4. Stored Procedures (9):
--    - `place_order`, `manager_decide_order`, `create_counter_offer`,
--      `respond_to_offer`, `pay_order`, `update_order_status`, `close_slot`,
--      `expire_stale_orders`, `generate_slots`.
-- 5. Triggers (3):
--    - `trg_log_new_order` (AFTER INSERT ON orders),
--    - `trg_order_status_log` (AFTER UPDATE ON orders),
--    - `trg_release_capacity` (AFTER UPDATE ON orders).
-- 6. Views (5):
--    - `manager_queue`, `daily_sales_report`, `top_selling_items`,
--      `slot_availability`, `queue_view`.
-- 7. Index Usage:
--    - Procedures and views leverage `idx_orders_slot_status`, `idx_orders_user`,
--      `idx_time_slots_date`, `idx_negotiations_order_status`, and
--      `uq_time_slots_date_start` created in `schema.sql`.
-- 8. Aggregate with GROUP_CONCAT:
--    - Used in `manager_queue` view (`GROUP_CONCAT(CONCAT(mi.name, ' x', oi.quantity))`)
--      and `SUM`/`COUNT`/`MAX` aggregates in `place_order`, `pay_order`,
--      `daily_sales_report`, and `top_selling_items`.
-- 9. JOINs:
--    - Multi-table INNER and LEFT JOINs across `orders`, `users`, `time_slots`,
--      `order_items`, `menu_items`, `categories`, `payments`, and `negotiations`.
-- 10. JSON_TABLE:
--    - Used in `place_order` to parse the JSON item array `p_items` relationally
--      and join directly with `menu_items`.
-- 11. Exception Handler / ROLLBACK:
--    - Every stored procedure declares `EXIT HANDLER FOR SQLEXCEPTION` to roll
--      back partial changes and populate error output parameters cleanly.
-- 12. SIGNAL for Custom Errors:
--    - Used in `update_order_status` (`SQLSTATE '45000'` for `'Invalid pickup code'`
--      and `'Invalid status transition'`) and `generate_slots`.
-- ============================================================================

DELIMITER $$

-- ----------------------------------------------------------------------------
-- 1. place_order
-- Validates a pickup slot and JSON item list, computes bill and load units,
-- reserves slot capacity, creates the order + items, and notifies managers.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS place_order$$
CREATE PROCEDURE place_order(
    IN  p_user_id    INT,
    IN  p_slot_id    INT,
    IN  p_items      JSON,
    OUT p_order_id   INT,
    OUT p_status_msg VARCHAR(100)
)
proc: BEGIN
    DECLARE v_slot_date      DATE DEFAULT NULL;
    DECLARE v_start_time     TIME DEFAULT NULL;
    DECLARE v_capacity       INT DEFAULT 0;
    DECLARE v_used           INT DEFAULT 0;
    DECLARE v_is_open        BOOLEAN DEFAULT NULL;
    DECLARE v_line_count     INT DEFAULT 0;
    DECLARE v_bad_qty        INT DEFAULT 0;
    DECLARE v_unavail_count  INT DEFAULT 0;
    DECLARE v_total_amount   DECIMAL(10, 2) DEFAULT 0.00;
    DECLARE v_total_load     INT DEFAULT 0;
    DECLARE v_err_msg        VARCHAR(255);

    DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 v_err_msg = MESSAGE_TEXT;
        ROLLBACK;
        SET p_order_id = NULL;
        SET p_status_msg = LEFT(COALESCE(v_err_msg, 'Database error placing order'), 100);
    END;

    SET p_order_id = NULL;
    SET p_status_msg = NULL;

    START TRANSACTION;

    -- Lock target slot row to serialize concurrent capacity checks
    SELECT slot_date, start_time, capacity_units, used_units, is_open
      INTO v_slot_date, v_start_time, v_capacity, v_used, v_is_open
    FROM time_slots
    WHERE slot_id = p_slot_id
    FOR UPDATE;

    IF v_is_open IS NULL THEN
        ROLLBACK;
        SET p_status_msg = 'Slot not found';
        LEAVE proc;
    END IF;

    IF v_is_open = FALSE THEN
        ROLLBACK;
        SET p_status_msg = 'Slot is closed';
        LEAVE proc;
    END IF;

    IF v_slot_date < CURDATE() THEN
        ROLLBACK;
        SET p_status_msg = 'Slot date is in the past';
        LEAVE proc;
    END IF;

    IF TIMESTAMP(v_slot_date, v_start_time) < NOW() + INTERVAL 10 MINUTE THEN
        ROLLBACK;
        SET p_status_msg = 'Orders must be placed at least 10 minutes before slot start';
        LEAVE proc;
    END IF;

    IF p_items IS NULL OR JSON_TYPE(p_items) <> 'ARRAY' OR JSON_LENGTH(p_items) = 0 THEN
        ROLLBACK;
        SET p_status_msg = 'Order items list cannot be empty';
        LEAVE proc;
    END IF;

    -- Parse JSON items relationally and validate against menu_items
    SELECT
        COUNT(*),
        COALESCE(SUM(CASE WHEN jt.qty IS NULL OR jt.qty <= 0 THEN 1 ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN mi.item_id IS NULL OR mi.is_available = FALSE THEN 1 ELSE 0 END), 0),
        COALESCE(SUM(mi.price * jt.qty), 0.00),
        COALESCE(SUM(mi.load_units * jt.qty), 0)
      INTO v_line_count, v_bad_qty, v_unavail_count, v_total_amount, v_total_load
    FROM JSON_TABLE(
        p_items,
        '$[*]' COLUMNS (
            item_id INT PATH '$.item_id',
            qty     INT PATH '$.qty'
        )
    ) AS jt
    LEFT JOIN menu_items mi ON mi.item_id = jt.item_id;

    IF v_line_count = 0 THEN
        ROLLBACK;
        SET p_status_msg = 'Order items list cannot be empty';
        LEAVE proc;
    END IF;

    IF v_bad_qty > 0 THEN
        ROLLBACK;
        SET p_status_msg = 'All item quantities must be greater than zero';
        LEAVE proc;
    END IF;

    IF v_unavail_count > 0 THEN
        ROLLBACK;
        SET p_status_msg = 'One or more menu items are missing or unavailable';
        LEAVE proc;
    END IF;

    IF (v_used + v_total_load) > v_capacity THEN
        ROLLBACK;
        SET p_status_msg = 'Slot is full';
        LEAVE proc;
    END IF;

    INSERT INTO orders (user_id, slot_id, status, total_amount, load_units)
    VALUES (p_user_id, p_slot_id, 'PLACED', v_total_amount, v_total_load);

    SET p_order_id = LAST_INSERT_ID();

    -- Snapshot price_at_order and merge any duplicate item_ids cleanly
    INSERT INTO order_items (order_id, item_id, quantity, price_at_order)
    SELECT
        p_order_id,
        jt.item_id,
        SUM(jt.qty),
        mi.price
    FROM JSON_TABLE(
        p_items,
        '$[*]' COLUMNS (
            item_id INT PATH '$.item_id',
            qty     INT PATH '$.qty'
        )
    ) AS jt
    JOIN menu_items mi ON mi.item_id = jt.item_id
    GROUP BY jt.item_id, mi.price;

    UPDATE time_slots
    SET used_units = used_units + v_total_load
    WHERE slot_id = p_slot_id;

    -- Notify every canteen manager
    INSERT INTO notifications (user_id, order_id, message)
    SELECT u.user_id, p_order_id, CONCAT('New order #', p_order_id, ' placed')
    FROM users u
    WHERE u.role = 'MANAGER';

    COMMIT;
    SET p_status_msg = 'OK';
END proc$$

-- ----------------------------------------------------------------------------
-- 2. manager_decide_order
-- Allows a manager to ACCEPT or REJECT a PLACED order, notifies the student,
-- and relies on trg_release_capacity to free slot capacity on rejection.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS manager_decide_order$$
CREATE PROCEDURE manager_decide_order(
    IN  p_order_id   INT,
    IN  p_action     VARCHAR(10),
    OUT p_status_msg VARCHAR(100)
)
proc: BEGIN
    DECLARE v_user_id  INT DEFAULT NULL;
    DECLARE v_status   VARCHAR(30) DEFAULT NULL;
    DECLARE v_action   VARCHAR(10);
    DECLARE v_err_msg  VARCHAR(255);

    DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 v_err_msg = MESSAGE_TEXT;
        ROLLBACK;
        SET p_status_msg = LEFT(COALESCE(v_err_msg, 'Database error deciding order'), 100);
    END;

    SET p_status_msg = NULL;
    SET v_action = UPPER(TRIM(COALESCE(p_action, '')));

    START TRANSACTION;

    SELECT user_id, status
      INTO v_user_id, v_status
    FROM orders
    WHERE order_id = p_order_id
    FOR UPDATE;

    IF v_user_id IS NULL THEN
        ROLLBACK;
        SET p_status_msg = 'Order not found';
        LEAVE proc;
    END IF;

    IF v_status <> 'PLACED' THEN
        ROLLBACK;
        SET p_status_msg = 'Only PLACED orders can be accepted or rejected';
        LEAVE proc;
    END IF;

    IF v_action = 'ACCEPT' THEN
        UPDATE orders
        SET status = 'ACCEPTED'
        WHERE order_id = p_order_id;

        INSERT INTO notifications (user_id, order_id, message)
        VALUES (
            v_user_id,
            p_order_id,
            CONCAT('Order #', p_order_id, ' accepted. Please complete payment.')
        );
    ELSEIF v_action = 'REJECT' THEN
        -- Capacity is released automatically by trg_release_capacity
        UPDATE orders
        SET status = 'REJECTED'
        WHERE order_id = p_order_id;

        INSERT INTO notifications (user_id, order_id, message)
        VALUES (
            v_user_id,
            p_order_id,
            CONCAT('Order #', p_order_id, ' was rejected by the canteen manager.')
        );
    ELSE
        ROLLBACK;
        SET p_status_msg = 'Invalid action (use ACCEPT or REJECT)';
        LEAVE proc;
    END IF;

    COMMIT;
    SET p_status_msg = 'OK';
END proc$$

-- ----------------------------------------------------------------------------
-- 3. create_counter_offer
-- Proposes an alternate open slot with sufficient capacity for an order,
-- expiring any older pending offer and creating a 5-minute negotiation window.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS create_counter_offer$$
CREATE PROCEDURE create_counter_offer(
    IN  p_order_id    INT,
    IN  p_new_slot_id INT,
    IN  p_message     VARCHAR(255),
    OUT p_status_msg  VARCHAR(100)
)
proc: BEGIN
    DECLARE v_user_id     INT DEFAULT NULL;
    DECLARE v_status      VARCHAR(30) DEFAULT NULL;
    DECLARE v_order_load  INT DEFAULT 0;
    DECLARE v_slot_date   DATE DEFAULT NULL;
    DECLARE v_start_time  TIME DEFAULT NULL;
    DECLARE v_end_time    TIME DEFAULT NULL;
    DECLARE v_capacity    INT DEFAULT 0;
    DECLARE v_used        INT DEFAULT 0;
    DECLARE v_is_open     BOOLEAN DEFAULT NULL;
    DECLARE v_err_msg     VARCHAR(255);

    DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 v_err_msg = MESSAGE_TEXT;
        ROLLBACK;
        SET p_status_msg = LEFT(COALESCE(v_err_msg, 'Database error creating counter-offer'), 100);
    END;

    SET p_status_msg = NULL;

    START TRANSACTION;

    SELECT user_id, status, load_units
      INTO v_user_id, v_status, v_order_load
    FROM orders
    WHERE order_id = p_order_id
    FOR UPDATE;

    IF v_user_id IS NULL THEN
        ROLLBACK;
        SET p_status_msg = 'Order not found';
        LEAVE proc;
    END IF;

    IF v_status NOT IN ('PLACED', 'ACCEPTED', 'PAID', 'COUNTER_OFFERED') THEN
        ROLLBACK;
        SET p_status_msg = 'Order status does not allow a counter-offer';
        LEAVE proc;
    END IF;

    -- Lock the proposed slot row FOR UPDATE to verify live capacity
    SELECT slot_date, start_time, end_time, capacity_units, used_units, is_open
      INTO v_slot_date, v_start_time, v_end_time, v_capacity, v_used, v_is_open
    FROM time_slots
    WHERE slot_id = p_new_slot_id
    FOR UPDATE;

    IF v_is_open IS NULL THEN
        ROLLBACK;
        SET p_status_msg = 'Proposed slot not found';
        LEAVE proc;
    END IF;

    IF v_is_open = FALSE THEN
        ROLLBACK;
        SET p_status_msg = 'Proposed slot is closed';
        LEAVE proc;
    END IF;

    IF v_slot_date < CURDATE() OR TIMESTAMP(v_slot_date, v_start_time) < NOW() THEN
        ROLLBACK;
        SET p_status_msg = 'Proposed slot is in the past';
        LEAVE proc;
    END IF;

    IF (v_capacity - v_used) < v_order_load THEN
        ROLLBACK;
        SET p_status_msg = 'Proposed slot lacks capacity for this order';
        LEAVE proc;
    END IF;

    -- Expire any previous PENDING offer on this order
    UPDATE negotiations
    SET status = 'EXPIRED'
    WHERE order_id = p_order_id
      AND status = 'PENDING';

    -- Capacity on the new slot is NOT reserved until the student accepts
    INSERT INTO negotiations (order_id, proposed_slot_id, message, status, expires_at)
    VALUES (
        p_order_id,
        p_new_slot_id,
        NULLIF(TRIM(COALESCE(p_message, '')), ''),
        'PENDING',
        NOW() + INTERVAL 5 MINUTE
    );

    UPDATE orders
    SET status = 'COUNTER_OFFERED'
    WHERE order_id = p_order_id;

    INSERT INTO notifications (user_id, order_id, message)
    VALUES (
        v_user_id,
        p_order_id,
        LEFT(
            CONCAT(
                'Counter-offer for order #', p_order_id,
                ': new slot ', TIME_FORMAT(v_start_time, '%l:%i %p'),
                ' - ', TIME_FORMAT(v_end_time, '%l:%i %p'),
                '. ', COALESCE(NULLIF(TRIM(COALESCE(p_message, '')), ''), 'Respond within 5 minutes.')
            ),
            255
        )
    );

    COMMIT;
    SET p_status_msg = 'OK';
END proc$$

-- ----------------------------------------------------------------------------
-- 4. respond_to_offer
-- Student accepts or declines a PENDING non-expired counter-offer.
-- Locks old and new time_slots rows in ascending slot_id order to prevent
-- deadlocks during concurrent slot transfers.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS respond_to_offer$$
CREATE PROCEDURE respond_to_offer(
    IN  p_offer_id   INT,
    IN  p_user_id    INT,
    IN  p_response   VARCHAR(10),
    OUT p_status_msg VARCHAR(100)
)
proc: BEGIN
    DECLARE v_order_id      INT DEFAULT NULL;
    DECLARE v_new_slot_id   INT DEFAULT NULL;
    DECLARE v_old_slot_id   INT DEFAULT NULL;
    DECLARE v_offer_status  VARCHAR(20) DEFAULT NULL;
    DECLARE v_expires_at    DATETIME DEFAULT NULL;
    DECLARE v_owner_id      INT DEFAULT NULL;
    DECLARE v_order_status  VARCHAR(30) DEFAULT NULL;
    DECLARE v_order_load    INT DEFAULT 0;
    DECLARE v_old_used      INT DEFAULT 0;
    DECLARE v_new_open      BOOLEAN DEFAULT FALSE;
    DECLARE v_new_cap       INT DEFAULT 0;
    DECLARE v_new_used      INT DEFAULT 0;
    DECLARE v_paid_count    INT DEFAULT 0;
    DECLARE v_resp          VARCHAR(10);
    DECLARE v_err_msg       VARCHAR(255);

    DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 v_err_msg = MESSAGE_TEXT;
        ROLLBACK;
        SET p_status_msg = LEFT(COALESCE(v_err_msg, 'Database error responding to offer'), 100);
    END;

    SET p_status_msg = NULL;
    SET v_resp = UPPER(TRIM(COALESCE(p_response, '')));

    START TRANSACTION;

    -- Lock negotiation and order rows first
    SELECT
        n.order_id, n.proposed_slot_id, n.status, n.expires_at,
        o.user_id, o.slot_id, o.load_units, o.status
      INTO
        v_order_id, v_new_slot_id, v_offer_status, v_expires_at,
        v_owner_id, v_old_slot_id, v_order_load, v_order_status
    FROM negotiations n
    JOIN orders o ON o.order_id = n.order_id
    WHERE n.offer_id = p_offer_id
    FOR UPDATE;

    IF v_order_id IS NULL THEN
        ROLLBACK;
        SET p_status_msg = 'Offer not found';
        LEAVE proc;
    END IF;

    IF v_owner_id <> p_user_id THEN
        ROLLBACK;
        SET p_status_msg = 'Unauthorized: offer belongs to another user';
        LEAVE proc;
    END IF;

    IF v_offer_status <> 'PENDING' THEN
        ROLLBACK;
        SET p_status_msg = 'Offer is no longer pending';
        LEAVE proc;
    END IF;

    IF v_expires_at <= NOW() THEN
        ROLLBACK;
        SET p_status_msg = 'Offer has expired';
        LEAVE proc;
    END IF;

    IF v_order_status <> 'COUNTER_OFFERED' THEN
        ROLLBACK;
        SET p_status_msg = 'Order is no longer awaiting counter-offer response';
        LEAVE proc;
    END IF;

    IF v_resp = 'ACCEPT' THEN
        -- Deadlock avoidance: always lock old and new time_slots rows in
        -- ASCENDING slot_id order so two concurrent swaps (A->B and B->A)
        -- acquire locks in the same global order and cannot circularly wait.
        IF v_old_slot_id = v_new_slot_id THEN
            SELECT is_open, capacity_units, used_units
              INTO v_new_open, v_new_cap, v_new_used
            FROM time_slots
            WHERE slot_id = v_new_slot_id
            FOR UPDATE;
        ELSEIF v_old_slot_id < v_new_slot_id THEN
            SELECT used_units
              INTO v_old_used
            FROM time_slots
            WHERE slot_id = v_old_slot_id
            FOR UPDATE;

            SELECT is_open, capacity_units, used_units
              INTO v_new_open, v_new_cap, v_new_used
            FROM time_slots
            WHERE slot_id = v_new_slot_id
            FOR UPDATE;
        ELSE
            SELECT is_open, capacity_units, used_units
              INTO v_new_open, v_new_cap, v_new_used
            FROM time_slots
            WHERE slot_id = v_new_slot_id
            FOR UPDATE;

            SELECT used_units
              INTO v_old_used
            FROM time_slots
            WHERE slot_id = v_old_slot_id
            FOR UPDATE;
        END IF;

        IF v_new_open = FALSE THEN
            ROLLBACK;
            SET p_status_msg = 'Proposed slot is closed';
            LEAVE proc;
        END IF;

        IF v_old_slot_id <> v_new_slot_id AND (v_new_cap - v_new_used) < v_order_load THEN
            ROLLBACK;
            SET p_status_msg = 'Proposed slot is now full';
            LEAVE proc;
        END IF;

        -- Manually transfer capacity between slots (trg_release_capacity only
        -- fires on CANCELLED / REJECTED / NO_SHOW, not slot reassignment).
        IF v_old_slot_id <> v_new_slot_id THEN
            UPDATE time_slots
            SET used_units = GREATEST(used_units - v_order_load, 0)
            WHERE slot_id = v_old_slot_id;

            UPDATE time_slots
            SET used_units = used_units + v_order_load
            WHERE slot_id = v_new_slot_id;
        END IF;

        SELECT COUNT(*)
          INTO v_paid_count
        FROM payments
        WHERE order_id = v_order_id
          AND status = 'SUCCESS';

        UPDATE orders
        SET slot_id = v_new_slot_id,
            status  = IF(v_paid_count > 0, 'PAID', 'ACCEPTED')
        WHERE order_id = v_order_id;

        UPDATE negotiations
        SET status = 'ACCEPTED'
        WHERE offer_id = p_offer_id;

        INSERT INTO notifications (user_id, order_id, message)
        SELECT u.user_id, v_order_id, CONCAT('Counter-offer accepted for order #', v_order_id)
        FROM users u
        WHERE u.role = 'MANAGER';

    ELSEIF v_resp = 'DECLINE' THEN
        -- Setting status to CANCELLED automatically triggers trg_release_capacity
        UPDATE orders
        SET status = 'CANCELLED'
        WHERE order_id = v_order_id;

        UPDATE payments
        SET status = 'REFUNDED'
        WHERE order_id = v_order_id
          AND status = 'SUCCESS';

        UPDATE negotiations
        SET status = 'DECLINED'
        WHERE offer_id = p_offer_id;

        INSERT INTO notifications (user_id, order_id, message)
        SELECT u.user_id, v_order_id, CONCAT('Counter-offer declined for order #', v_order_id)
        FROM users u
        WHERE u.role = 'MANAGER';
    ELSE
        ROLLBACK;
        SET p_status_msg = 'Invalid response (use ACCEPT or DECLINE)';
        LEAVE proc;
    END IF;

    COMMIT;
    SET p_status_msg = 'OK';
END proc$$

-- ----------------------------------------------------------------------------
-- 5. pay_order
-- Confirms payment for an ACCEPTED order, records the payment row, generates
-- a per-date unique token_no + 4-digit pickup_code, and notifies the student.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS pay_order$$
CREATE PROCEDURE pay_order(
    IN  p_order_id   INT,
    IN  p_user_id    INT,
    IN  p_method     VARCHAR(10),
    OUT p_token      INT,
    OUT p_code       CHAR(4),
    OUT p_status_msg VARCHAR(100)
)
proc: BEGIN
    DECLARE v_owner_id     INT DEFAULT NULL;
    DECLARE v_slot_id      INT DEFAULT NULL;
    DECLARE v_slot_date    DATE DEFAULT NULL;
    DECLARE v_status       VARCHAR(30) DEFAULT NULL;
    DECLARE v_total_amount DECIMAL(10, 2) DEFAULT 0.00;
    DECLARE v_method       VARCHAR(10);
    DECLARE v_txn_ref      VARCHAR(100);
    DECLARE v_err_msg      VARCHAR(255);

    DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 v_err_msg = MESSAGE_TEXT;
        ROLLBACK;
        SET p_token = NULL;
        SET p_code = NULL;
        SET p_status_msg = LEFT(COALESCE(v_err_msg, 'Database error processing payment'), 100);
    END;

    SET p_token = NULL;
    SET p_code = NULL;
    SET p_status_msg = NULL;
    SET v_method = UPPER(TRIM(COALESCE(p_method, '')));

    IF v_method NOT IN ('UPI', 'CARD', 'CASH') THEN
        SET p_status_msg = 'Invalid payment method (use UPI, CARD, or CASH)';
        LEAVE proc;
    END IF;

    START TRANSACTION;

    SELECT user_id, slot_id, status, total_amount
      INTO v_owner_id, v_slot_id, v_status, v_total_amount
    FROM orders
    WHERE order_id = p_order_id
    FOR UPDATE;

    IF v_owner_id IS NULL THEN
        ROLLBACK;
        SET p_status_msg = 'Order not found';
        LEAVE proc;
    END IF;

    IF v_owner_id <> p_user_id THEN
        ROLLBACK;
        SET p_status_msg = 'Unauthorized: order belongs to another user';
        LEAVE proc;
    END IF;

    IF v_status <> 'ACCEPTED' THEN
        ROLLBACK;
        SET p_status_msg = 'Order must be ACCEPTED before payment';
        LEAVE proc;
    END IF;

    -- Lock the slot row FOR UPDATE to serialize token generation for that slot,
    -- then compute the next sequential token_no across the entire slot_date.
    SELECT slot_date
      INTO v_slot_date
    FROM time_slots
    WHERE slot_id = v_slot_id
    FOR UPDATE;

    SELECT COALESCE(MAX(o.token_no), 0) + 1
      INTO p_token
    FROM orders o
    JOIN time_slots ts ON ts.slot_id = o.slot_id
    WHERE ts.slot_date = v_slot_date;

    SET p_code = LPAD(FLOOR(RAND() * 10000), 4, '0');
    SET v_txn_ref = CONCAT('TXN', UPPER(LEFT(REPLACE(UUID(), '-', ''), 10)));

    INSERT INTO payments (order_id, amount, method, status, txn_ref)
    VALUES (p_order_id, v_total_amount, v_method, 'SUCCESS', v_txn_ref);

    UPDATE orders
    SET status      = 'PAID',
        token_no    = p_token,
        pickup_code = p_code
    WHERE order_id = p_order_id;

    INSERT INTO notifications (user_id, order_id, message)
    VALUES (
        p_user_id,
        p_order_id,
        CONCAT('Payment successful for order #', p_order_id, '. Token #', p_token, ', Pickup code: ', p_code)
    );

    COMMIT;
    SET p_status_msg = 'OK';
END proc$$

-- ----------------------------------------------------------------------------
-- 6. update_order_status
-- Enforces strict kitchen workflow transitions (PAID->PREPARING->READY->COLLECTED),
-- verifies the 4-digit pickup code on COLLECTED using SIGNAL, and notifies student.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS update_order_status$$
CREATE PROCEDURE update_order_status(
    IN  p_order_id    INT,
    IN  p_new_status  VARCHAR(20),
    IN  p_pickup_code CHAR(4),
    OUT p_status_msg  VARCHAR(100)
)
proc: BEGIN
    DECLARE v_user_id     INT DEFAULT NULL;
    DECLARE v_old_status  VARCHAR(30) DEFAULT NULL;
    DECLARE v_actual_code CHAR(4) DEFAULT NULL;
    DECLARE v_token_no    INT DEFAULT NULL;
    DECLARE v_target      VARCHAR(20);
    DECLARE v_err_msg     VARCHAR(255);

    DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 v_err_msg = MESSAGE_TEXT;
        ROLLBACK;
        SET p_status_msg = LEFT(COALESCE(v_err_msg, 'Error updating order status'), 100);
        RESIGNAL;
    END;

    SET p_status_msg = NULL;
    SET v_target = UPPER(TRIM(COALESCE(p_new_status, '')));

    START TRANSACTION;

    SELECT user_id, status, pickup_code, token_no
      INTO v_user_id, v_old_status, v_actual_code, v_token_no
    FROM orders
    WHERE order_id = p_order_id
    FOR UPDATE;

    IF v_user_id IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid status transition';
    END IF;

    IF NOT (
        (v_old_status = 'PAID'      AND v_target = 'PREPARING') OR
        (v_old_status = 'PREPARING' AND v_target = 'READY')     OR
        (v_old_status = 'READY'     AND v_target = 'COLLECTED')
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid status transition';
    END IF;

    IF v_target = 'COLLECTED' THEN
        IF p_pickup_code IS NULL OR p_pickup_code <> v_actual_code THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid pickup code';
        END IF;
    END IF;

    UPDATE orders
    SET status = v_target
    WHERE order_id = p_order_id;

    INSERT INTO notifications (user_id, order_id, message)
    VALUES (
        v_user_id,
        p_order_id,
        CASE v_target
            WHEN 'PREPARING' THEN CONCAT('Order #', p_order_id, ' (Token #', v_token_no, ') is now preparing.')
            WHEN 'READY'     THEN CONCAT('Order #', p_order_id, ' (Token #', v_token_no, ') is READY for pickup!')
            WHEN 'COLLECTED' THEN CONCAT('Order #', p_order_id, ' has been collected. Enjoy your meal!')
        END
    );

    COMMIT;
    SET p_status_msg = 'OK';
END proc$$

-- ----------------------------------------------------------------------------
-- 7. close_slot
-- Closes a slot and moves active PLACED/ACCEPTED/PAID orders to COUNTER_OFFERED
-- while preserving payments and slot used_units until student decision.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS close_slot$$
CREATE PROCEDURE close_slot(
    IN  p_slot_id  INT,
    OUT p_affected INT
)
proc: BEGIN
    DECLARE v_locked_slot INT DEFAULT NULL;

    DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        DROP TEMPORARY TABLE IF EXISTS tmp_closed_slot_orders;
        SET p_affected = 0;
        RESIGNAL;
    END;

    SET p_affected = 0;

    START TRANSACTION;

    SELECT slot_id
      INTO v_locked_slot
    FROM time_slots
    WHERE slot_id = p_slot_id
    FOR UPDATE;

    IF v_locked_slot IS NULL THEN
        COMMIT;
        LEAVE proc;
    END IF;

    UPDATE time_slots
    SET is_open = FALSE
    WHERE slot_id = p_slot_id;

    -- Lock and collect affected orders before notifying and updating
    DROP TEMPORARY TABLE IF EXISTS tmp_closed_slot_orders;
    CREATE TEMPORARY TABLE tmp_closed_slot_orders (
        order_id INT PRIMARY KEY,
        user_id  INT NOT NULL
    );

    INSERT INTO tmp_closed_slot_orders (order_id, user_id)
    SELECT o.order_id, o.user_id
    FROM orders o
    WHERE o.slot_id = p_slot_id
      AND o.status IN ('PLACED', 'ACCEPTED', 'PAID')
    FOR UPDATE;

    SELECT COUNT(*) INTO p_affected FROM tmp_closed_slot_orders;

    IF p_affected > 0 THEN
        INSERT INTO notifications (user_id, order_id, message)
        SELECT
            t.user_id,
            t.order_id,
            'Your slot was closed. Please wait for a new slot offer from the manager.'
        FROM tmp_closed_slot_orders t;

        UPDATE orders o
        JOIN tmp_closed_slot_orders t ON t.order_id = o.order_id
        SET o.status = 'COUNTER_OFFERED';
    END IF;

    DROP TEMPORARY TABLE IF EXISTS tmp_closed_slot_orders;
    COMMIT;
END proc$$

-- ----------------------------------------------------------------------------
-- 8. expire_stale_orders
-- Scheduled cleanup job:
--   (a) Expires timed-out PENDING counter-offers -> CANCELLED + REFUNDED.
--   (b) Marks uncollected PAID/PREPARING/READY orders >15m past slot end as NO_SHOW.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS expire_stale_orders$$
CREATE PROCEDURE expire_stale_orders(
    OUT p_expired INT,
    OUT p_no_show INT
)
proc: BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        DROP TEMPORARY TABLE IF EXISTS tmp_expired_offers;
        DROP TEMPORARY TABLE IF EXISTS tmp_no_show_orders;
        SET p_expired = 0;
        SET p_no_show = 0;
        RESIGNAL;
    END;

    SET p_expired = 0;
    SET p_no_show = 0;

    START TRANSACTION;

    DROP TEMPORARY TABLE IF EXISTS tmp_expired_offers;
    CREATE TEMPORARY TABLE tmp_expired_offers (
        offer_id INT PRIMARY KEY,
        order_id INT NOT NULL,
        user_id  INT NOT NULL
    );

    -- (a) Lock and collect expired PENDING negotiations
    INSERT INTO tmp_expired_offers (offer_id, order_id, user_id)
    SELECT n.offer_id, n.order_id, o.user_id
    FROM negotiations n
    JOIN orders o ON o.order_id = n.order_id
    WHERE n.status = 'PENDING'
      AND n.expires_at < NOW()
    FOR UPDATE;

    SELECT COUNT(*) INTO p_expired FROM tmp_expired_offers;

    IF p_expired > 0 THEN
        UPDATE negotiations n
        JOIN tmp_expired_offers t ON t.offer_id = n.offer_id
        SET n.status = 'EXPIRED';

        -- Setting CANCELLED invokes trg_release_capacity automatically
        UPDATE orders o
        JOIN tmp_expired_offers t ON t.order_id = o.order_id
        SET o.status = 'CANCELLED';

        UPDATE payments p
        JOIN tmp_expired_offers t ON t.order_id = p.order_id
        SET p.status = 'REFUNDED'
        WHERE p.status = 'SUCCESS';

        INSERT INTO notifications (user_id, order_id, message)
        SELECT
            t.user_id,
            t.order_id,
            CONCAT('Counter-offer for order #', t.order_id, ' expired and the order was cancelled.')
        FROM tmp_expired_offers t;
    END IF;

    DROP TEMPORARY TABLE IF EXISTS tmp_no_show_orders;
    CREATE TEMPORARY TABLE tmp_no_show_orders (
        order_id INT PRIMARY KEY,
        user_id  INT NOT NULL
    );

    -- (b) Lock and collect uncollected orders 15+ minutes past slot end
    INSERT INTO tmp_no_show_orders (order_id, user_id)
    SELECT o.order_id, o.user_id
    FROM orders o
    JOIN time_slots ts ON ts.slot_id = o.slot_id
    WHERE o.status IN ('PAID', 'PREPARING', 'READY')
      AND TIMESTAMP(ts.slot_date, ts.end_time) + INTERVAL 15 MINUTE < NOW()
    FOR UPDATE;

    SELECT COUNT(*) INTO p_no_show FROM tmp_no_show_orders;

    IF p_no_show > 0 THEN
        -- Setting NO_SHOW invokes trg_release_capacity automatically
        UPDATE orders o
        JOIN tmp_no_show_orders t ON t.order_id = o.order_id
        SET o.status = 'NO_SHOW';

        INSERT INTO notifications (user_id, order_id, message)
        SELECT
            t.user_id,
            t.order_id,
            CONCAT('Order #', t.order_id, ' was marked NO_SHOW after the pickup grace window elapsed.')
        FROM tmp_no_show_orders t;
    END IF;

    DROP TEMPORARY TABLE IF EXISTS tmp_expired_offers;
    DROP TEMPORARY TABLE IF EXISTS tmp_no_show_orders;

    COMMIT;
END proc$$

-- ----------------------------------------------------------------------------
-- 9. generate_slots
-- Generates 15-minute slots between p_start and p_end for p_date using
-- INSERT IGNORE against UNIQUE(slot_date, start_time).
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS generate_slots$$
CREATE PROCEDURE generate_slots(
    IN p_date     DATE,
    IN p_start    TIME,
    IN p_end      TIME,
    IN p_capacity INT
)
proc: BEGIN
    DECLARE v_cur     TIME;
    DECLARE v_lock_id INT DEFAULT NULL;

    DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    IF p_end <= p_start THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'End time must be after start time';
    END IF;

    IF p_capacity <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Capacity must be greater than zero';
    END IF;

    START TRANSACTION;

    -- Lock an existing slot row for that date (if any) before inserting missing intervals
    SELECT slot_id
      INTO v_lock_id
    FROM time_slots
    WHERE slot_date = p_date
    ORDER BY slot_id
    LIMIT 1
    FOR UPDATE;

    SET v_cur = p_start;
    WHILE ADDTIME(v_cur, '00:15:00') <= p_end DO
        INSERT IGNORE INTO time_slots (slot_date, start_time, end_time, capacity_units)
        VALUES (p_date, v_cur, ADDTIME(v_cur, '00:15:00'), p_capacity);

        SET v_cur = ADDTIME(v_cur, '00:15:00');
    END WHILE;

    COMMIT;
END proc$$

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Log initial order creation (NULL -> PLACED)
DROP TRIGGER IF EXISTS trg_log_new_order$$
CREATE TRIGGER trg_log_new_order
AFTER INSERT ON orders
FOR EACH ROW
BEGIN
    INSERT INTO order_status_log (order_id, old_status, new_status)
    VALUES (NEW.order_id, NULL, NEW.status);
END$$

-- Log every subsequent status transition on orders
DROP TRIGGER IF EXISTS trg_order_status_log$$
CREATE TRIGGER trg_order_status_log
AFTER UPDATE ON orders
FOR EACH ROW
BEGIN
    IF OLD.status <> NEW.status THEN
        INSERT INTO order_status_log (order_id, old_status, new_status)
        VALUES (NEW.order_id, OLD.status, NEW.status);
    END IF;
END$$

-- Release slot capacity automatically when an order terminates unfulfilled
DROP TRIGGER IF EXISTS trg_release_capacity$$
CREATE TRIGGER trg_release_capacity
AFTER UPDATE ON orders
FOR EACH ROW
BEGIN
    IF NEW.status IN ('CANCELLED', 'REJECTED', 'NO_SHOW')
       AND OLD.status NOT IN ('CANCELLED', 'REJECTED', 'NO_SHOW') THEN
        UPDATE time_slots
        SET used_units = GREATEST(used_units - NEW.load_units, 0)
        WHERE slot_id = NEW.slot_id;
    END IF;
END$$

DELIMITER ;

-- ============================================================================
-- VIEWS
-- ============================================================================

-- 1. manager_queue: Full manager order view with aggregated item summary
DROP VIEW IF EXISTS manager_queue;
CREATE VIEW manager_queue AS
SELECT
    o.order_id,
    u.name AS student_name,
    o.slot_id,
    ts.slot_date,
    ts.start_time,
    ts.end_time,
    GROUP_CONCAT(CONCAT(mi.name, ' x', oi.quantity) ORDER BY mi.name SEPARATOR ', ') AS items_summary,
    o.load_units,
    o.total_amount,
    o.status,
    o.token_no,
    o.created_at
FROM orders o
JOIN users u        ON u.user_id = o.user_id
JOIN time_slots ts  ON ts.slot_id = o.slot_id
JOIN order_items oi ON oi.order_id = o.order_id
JOIN menu_items mi  ON mi.item_id = oi.item_id
GROUP BY
    o.order_id,
    u.name,
    o.slot_id,
    ts.slot_date,
    ts.start_time,
    ts.end_time,
    o.load_units,
    o.total_amount,
    o.status,
    o.token_no,
    o.created_at
ORDER BY ts.slot_date, ts.start_time, o.created_at;

-- 2. daily_sales_report: Daily successful payment totals grouped by slot_date
DROP VIEW IF EXISTS daily_sales_report;
CREATE VIEW daily_sales_report AS
SELECT
    ts.slot_date,
    COUNT(DISTINCT o.order_id) AS total_orders,
    COALESCE(SUM(p.amount), 0.00) AS total_revenue
FROM payments p
JOIN orders o      ON o.order_id = p.order_id
JOIN time_slots ts ON ts.slot_id = o.slot_id
WHERE p.status = 'SUCCESS'
GROUP BY ts.slot_date
ORDER BY ts.slot_date DESC;

-- 3. top_selling_items: Best-selling dishes across confirmed paid/fulfilled orders
DROP VIEW IF EXISTS top_selling_items;
CREATE VIEW top_selling_items AS
SELECT
    mi.item_id,
    mi.name AS item_name,
    c.name AS category_name,
    SUM(oi.quantity) AS total_quantity_sold,
    SUM(oi.quantity * oi.price_at_order) AS revenue
FROM order_items oi
JOIN orders o      ON o.order_id = oi.order_id
JOIN menu_items mi ON mi.item_id = oi.item_id
JOIN categories c  ON c.category_id = mi.category_id
WHERE o.status IN ('PAID', 'PREPARING', 'READY', 'COLLECTED')
GROUP BY mi.item_id, mi.name, c.name
ORDER BY total_quantity_sold DESC;

-- 4. slot_availability: Real-time slot load and derived status
DROP VIEW IF EXISTS slot_availability;
CREATE VIEW slot_availability AS
SELECT
    slot_id,
    slot_date,
    start_time,
    end_time,
    used_units,
    capacity_units,
    (capacity_units - used_units) AS remaining_units,
    CASE
        WHEN is_open = 0 THEN 'CLOSED'
        WHEN used_units >= capacity_units THEN 'FULL'
        ELSE 'OPEN'
    END AS slot_status
FROM time_slots;

-- 5. queue_view: Anonymous student-facing live pickup queue (no student names)
DROP VIEW IF EXISTS queue_view;
CREATE VIEW queue_view AS
SELECT
    slot_id,
    order_id,
    token_no,
    status
FROM orders
WHERE status IN ('PAID', 'PREPARING', 'READY', 'COLLECTED');

-- ============================================================================
-- STEP-BY-STEP WORKBENCH TEST BLOCK (Uncomment and run step-by-step)
-- ============================================================================
-- -- Step 1: Ensure test users, category, and menu items exist
-- INSERT IGNORE INTO users (name, email, phone, password_hash, role)
-- VALUES
--   ('Test Student', 'test_student@canteen.com', '9876543210', '$2b$10$demo', 'STUDENT'),
--   ('Test Manager', 'test_manager@canteen.com', '9876501234', '$2b$10$demo', 'MANAGER');
--
-- INSERT IGNORE INTO categories (name) VALUES ('Snacks & Chaat');
-- SET @cat_id = (SELECT category_id FROM categories WHERE name = 'Snacks & Chaat' LIMIT 1);
--
-- INSERT IGNORE INTO menu_items (item_id, category_id, name, price, prep_minutes, load_units, is_available)
-- VALUES
--   (901, @cat_id, 'Test Samosa', 25.00, 3, 1, TRUE),
--   (902, @cat_id, 'Test Masala Chai', 15.00, 3, 2, TRUE);
--
-- -- Step 2: Generate slots for tomorrow (future date)
-- SET @test_date = CURDATE() + INTERVAL 1 DAY;
-- CALL generate_slots(@test_date, '10:00:00', '11:00:00', 10);
--
-- -- Step 3: Place an order as the test student
-- SET @sid = (SELECT user_id FROM users WHERE email = 'test_student@canteen.com' LIMIT 1);
-- SET @slot1 = (SELECT slot_id FROM time_slots WHERE slot_date = @test_date AND start_time = '10:00:00' LIMIT 1);
-- CALL place_order(@sid, @slot1, '[{"item_id":901,"qty":2},{"item_id":902,"qty":1}]', @oid, @msg);
-- SELECT @oid AS created_order_id, @msg AS place_order_msg;
--
-- -- Step 4: Manager accepts the order, student pays, and kitchen completes lifecycle
-- CALL manager_decide_order(@oid, 'ACCEPT', @msg);
-- SELECT @msg AS decide_msg;
--
-- CALL pay_order(@oid, @sid, 'UPI', @tok, @code, @msg);
-- SELECT @tok AS token_no, @code AS pickup_code, @msg AS pay_msg;
--
-- CALL update_order_status(@oid, 'PREPARING', NULL, @msg);
-- CALL update_order_status(@oid, 'READY', NULL, @msg);
-- CALL update_order_status(@oid, 'COLLECTED', @code, @msg);
-- SELECT @msg AS collected_msg;
--
-- -- Step 5: Inspect views and trigger audit log
-- SELECT * FROM manager_queue;
-- SELECT * FROM order_status_log WHERE order_id = @oid;
-- SELECT * FROM slot_availability WHERE slot_date = @test_date;
--
-- -- Step 6: Slot-full rejection test (capacity 2 vs order load 4)
-- CALL generate_slots(@test_date, '12:00:00', '12:15:00', 2);
-- SET @slot_small = (SELECT slot_id FROM time_slots WHERE slot_date = @test_date AND start_time = '12:00:00' LIMIT 1);
-- CALL place_order(@sid, @slot_small, '[{"item_id":902,"qty":2}]', @oid_fail, @msg_fail);
-- SELECT @oid_fail AS expected_null_order_id, @msg_fail AS expected_slot_full_msg;
