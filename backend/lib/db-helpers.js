const pool = require('../config/db');

function appError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function positiveId(value, label = 'id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw appError(`Invalid ${label}`);
  return id;
}

function publicUser(user) {
  return {
    id: user.user_id,
    user_id: user.user_id,
    name: user.name,
    email: user.email,
    role: String(user.role).toLowerCase(),
    unreadNotifications: 0,
  };
}

function sessionUser(req) {
  if (!req.session?.user) throw appError('Authentication required', 401);
  return req.session.user;
}

function localDateISO(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function mapSlot(row) {
  const status = !row.is_open ? 'CLOSED' : Number(row.used_units) >= Number(row.capacity_units) ? 'FULL' : 'OPEN';
  return {
    id: Number(row.slot_id),
    slot_id: Number(row.slot_id),
    date: row.slot_date,
    slot_date: row.slot_date,
    start_time: row.start_time,
    end_time: row.end_time,
    max_load: Number(row.capacity_units),
    capacity_units: Number(row.capacity_units),
    current_load: Number(row.used_units),
    used_units: Number(row.used_units),
    status,
    active_order_count: Number(row.active_order_count || 0),
  };
}

function mapOrder(row) {
  const expiryValue = row.counter_offer_expires_at;
  const expiryDate = expiryValue == null
    ? null
    : expiryValue instanceof Date
      ? expiryValue
      : new Date(String(expiryValue).replace(' ', 'T'));
  let items = row.items || [];
  if (typeof items === 'string') {
    try { items = JSON.parse(items); } catch { items = []; }
  }
  return {
    id: Number(row.order_id),
    order_id: Number(row.order_id),
    user_id: Number(row.user_id),
    student_name: row.student_name,
    slot_id: Number(row.slot_id),
    slot_start: row.slot_start,
    slot_end: row.slot_end,
    slot_date: row.slot_date,
    status: row.status,
    total_amount: Number(row.total_amount),
    total_load: Number(row.load_units),
    token_number: row.token_no == null ? null : Number(row.token_no),
    pickup_code: row.pickup_code,
    created_at: row.created_at,
    items: Array.isArray(items) ? items.map((item) => ({
      id: Number(item.id || item.item_id),
      item_id: Number(item.id || item.item_id),
      name: item.name,
      quantity: Number(item.quantity),
      price: Number(item.price),
    })) : [],
    offered_slot_id: row.offered_slot_id == null ? null : Number(row.offered_slot_id),
    offered_slot_start: row.offered_slot_start,
    offered_slot_end: row.offered_slot_end,
    manager_message: row.manager_message,
    counter_offer_expires_at: expiryDate && !Number.isNaN(expiryDate.getTime()) ? expiryDate.getTime() : null,
  };
}

const orderSelect = `
  SELECT o.order_id, o.user_id, u.name AS student_name, o.slot_id,
         ts.slot_date, ts.start_time AS slot_start, ts.end_time AS slot_end,
         o.status, o.total_amount, o.load_units, o.token_no, o.pickup_code,
         o.created_at,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', mi.item_id, 'name', mi.name,
                    'quantity', oi.quantity, 'price', oi.price_at_order))
            FROM order_items oi JOIN menu_items mi ON mi.item_id = oi.item_id
           WHERE oi.order_id = o.order_id) AS items,
         n.proposed_slot_id AS offered_slot_id,
         nts.start_time AS offered_slot_start, nts.end_time AS offered_slot_end,
         n.message AS manager_message, n.expires_at AS counter_offer_expires_at
    FROM orders o JOIN users u ON u.user_id = o.user_id
    JOIN time_slots ts ON ts.slot_id = o.slot_id
    LEFT JOIN negotiations n ON n.order_id = o.order_id AND n.status = 'PENDING'
    LEFT JOIN time_slots nts ON nts.slot_id = n.proposed_slot_id`;

async function fetchOrder(orderId, connection = pool) {
  const [rows] = await connection.query(`${orderSelect} WHERE o.order_id = ?`, [orderId]);
  return rows[0] ? mapOrder(rows[0]) : null;
}

async function callWithOutputs(connection, sql, args, variables) {
  await connection.query(sql, args);
  const [rows] = await connection.query(`SELECT ${variables.map((v) => `@${v} AS ${v}`).join(', ')}`);
  return rows[0] || {};
}

module.exports = { pool, appError, positiveId, publicUser, sessionUser, localDateISO, mapSlot, mapOrder, orderSelect, fetchOrder, callWithOutputs };
