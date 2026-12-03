const express = require('express');
const { pool, appError, positiveId, sessionUser, fetchOrder, callWithOutputs, orderSelect, mapOrder } = require('../lib/db-helpers');
const { requireRole } = require('../middleware/auth');
const router = express.Router();

router.use(requireRole('STUDENT'));

router.get('/my', async (req, res, next) => {
  try {
    const user = sessionUser(req);
    const [rows] = await pool.query(`${orderSelect} WHERE o.user_id=? ORDER BY o.created_at DESC`, [user.user_id]);
    res.json(rows.map(mapOrder));
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  let connection;
  try {
    const user = sessionUser(req);
    const slotId = positiveId(req.body?.slot_id, 'slot id');
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length === 0) throw appError('Add at least one item to your order');
    const normalized = items.map((item) => ({ item_id: positiveId(item.item_id ?? item.itemId ?? item.id, 'item id'), qty: Number(item.qty ?? item.quantity) }));
    if (normalized.some((item) => !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99)) throw appError('Item quantities must be between 1 and 99');
    connection = await pool.getConnection();
    const out = await callWithOutputs(connection, 'CALL place_order(?,?,CAST(? AS JSON),@order_id,@status_msg)', [user.user_id, slotId, JSON.stringify(normalized)], ['order_id','status_msg']);
    if (out.status_msg && out.status_msg !== 'OK') throw appError(out.status_msg);
    const order = await fetchOrder(Number(out.order_id), connection);
    res.status(201).json(order);
  } catch (error) { next(error); }
  finally { connection?.release(); }
});

router.post('/:id/pay', async (req, res, next) => {
  let connection;
  try {
    const user = sessionUser(req), id = positiveId(req.params.id, 'order id');
    const method = String(req.body?.payment_method || '').toUpperCase();
    if (!['UPI','CARD','CASH'].includes(method)) throw appError('Payment method must be UPI, CARD, or CASH');
    connection = await pool.getConnection();
    const out = await callWithOutputs(connection, 'CALL pay_order(?,?,?,@token,@code,@status_msg)', [id, user.user_id, method], ['token','code','status_msg']);
    if (out.status_msg && out.status_msg !== 'OK') throw appError(out.status_msg);
    res.json(await fetchOrder(id, connection));
  } catch (error) { next(error); }
  finally { connection?.release(); }
});

router.post('/:id/counter-offer', async (req, res, next) => {
  let connection;
  try {
    const user = sessionUser(req), id = positiveId(req.params.id, 'order id');
    const action = String(req.body?.action || '').toUpperCase();
    if (!['ACCEPT','DECLINE'].includes(action)) throw appError('Action must be ACCEPT or DECLINE');
    connection = await pool.getConnection();
    const [offers] = await connection.query("SELECT n.offer_id FROM negotiations n JOIN orders o ON o.order_id=n.order_id WHERE n.order_id=? AND o.user_id=? AND n.status='PENDING' ORDER BY n.created_at DESC LIMIT 1", [id, user.user_id]);
    if (!offers.length) throw appError('No pending counter-offer was found');
    const out = await callWithOutputs(connection, 'CALL respond_to_offer(?,?,?,@status_msg)', [offers[0].offer_id, user.user_id, action], ['status_msg']);
    if (out.status_msg && out.status_msg !== 'OK') throw appError(out.status_msg);
    res.json(await fetchOrder(id, connection));
  } catch (error) { next(error); }
  finally { connection?.release(); }
});

router.post('/:id/cancel', async (req, res, next) => {
  let connection;
  try {
    const user = sessionUser(req), id = positiveId(req.params.id, 'order id');
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [orders] = await connection.query('SELECT order_id,status FROM orders WHERE order_id=? AND user_id=? FOR UPDATE', [id, user.user_id]);
    if (!orders.length) throw appError('Order not found', 404);
    if (orders[0].status !== 'PLACED') throw appError('Only a PLACED order can be cancelled');
    await connection.query("UPDATE orders SET status='CANCELLED' WHERE order_id=?", [id]);
    await connection.query('INSERT INTO notifications (user_id,order_id,message) VALUES (?,?,?)', [user.user_id,id,`Order #${id} was cancelled.`]);
    await connection.commit();
    res.json(await fetchOrder(id));
  } catch (error) { if (connection) await connection.rollback(); next(error); }
  finally { connection?.release(); }
});

router.get('/queue', async (req, res, next) => {
  try {
    const user = sessionUser(req), requestedId = req.query.orderId ? positiveId(req.query.orderId, 'order id') : null;
    const [mine] = await pool.query(`SELECT o.order_id,o.slot_id,o.status,o.token_no,o.pickup_code,ts.start_time AS slot_start,ts.end_time AS slot_end
      FROM orders o JOIN time_slots ts ON ts.slot_id=o.slot_id
      WHERE o.user_id=? AND o.status IN ('PAID','PREPARING','READY') ORDER BY o.created_at DESC`, [user.user_id]);
    if (!mine.length) return res.json({ activeOrders: [], currentQueue: null });
    const selected = mine.find((item) => item.order_id === requestedId) || mine[0];
    const [tokens] = await pool.query('SELECT order_id,token_no,status FROM queue_view WHERE slot_id=? ORDER BY token_no', [selected.slot_id]);
    const [aheadRows] = await pool.query("SELECT COUNT(*) AS n FROM queue_view WHERE slot_id=? AND token_no<? AND status IN ('PAID','PREPARING')", [selected.slot_id, selected.token_no]);
    const ahead = Number(aheadRows[0].n);
    res.json({
      activeOrders: mine.map((item) => ({ id: item.order_id, token_number: item.token_no, slot_start: item.slot_start, slot_end: item.slot_end })),
      currentQueue: {
        order_id: selected.order_id, slot_start: selected.slot_start, slot_end: selected.slot_end,
        your_token: selected.token_no, your_status: selected.status, orders_ahead: ahead,
        pickup_code: selected.pickup_code,
        tokens: tokens.map((item) => ({ token_number: Number(item.token_no), status: item.status, is_mine: item.order_id === selected.order_id })),
      },
    });
  } catch (error) { next(error); }
});

module.exports = router;
