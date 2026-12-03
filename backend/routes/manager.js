const express = require('express');
const { pool, appError, positiveId, localDateISO, fetchOrder, callWithOutputs, orderSelect, mapOrder, mapSlot } = require('../lib/db-helpers');
const { requireRole } = require('../middleware/auth');
const router = express.Router();
router.use(requireRole('MANAGER'));

router.get('/orders', async (req, res, next) => {
  try {
    const status = String(req.query.status || 'ALL').toUpperCase();
    const valid = ['ALL','PLACED','COUNTER_OFFERED','ACCEPTED','PAID','PREPARING','READY','COLLECTED','REJECTED','CANCELLED','NO_SHOW'];
    if (!valid.includes(status)) throw appError('Invalid order status filter');
    const where = status === 'ALL' ? '' : ' WHERE o.status=?';
    const [rows] = await pool.query(`${orderSelect}${where} ORDER BY ts.slot_date,ts.start_time,o.created_at`, status === 'ALL' ? [] : [status]);
    res.json(rows.map(mapOrder));
  } catch (error) { next(error); }
});

router.post('/orders/:id/accept', async (req, res, next) => decide(req, res, next, 'ACCEPT'));
router.post('/orders/:id/reject', async (req, res, next) => decide(req, res, next, 'REJECT'));
async function decide(req, res, next, action) {
  let connection;
  try {
    const id = positiveId(req.params.id, 'order id');
    connection = await pool.getConnection();
    const out = await callWithOutputs(connection, 'CALL manager_decide_order(?,?,@status_msg)', [id,action], ['status_msg']);
    if (out.status_msg && out.status_msg !== 'OK') throw appError(out.status_msg);
    res.json(await fetchOrder(id, connection));
  } catch (error) { next(error); }
  finally { connection?.release(); }
}

router.post('/orders/:id/counter-offer', async (req, res, next) => {
  let connection;
  try {
    const id = positiveId(req.params.id, 'order id'), slotId = positiveId(req.body?.offered_slot_id, 'slot id');
    const message = String(req.body?.message || '').trim();
    if (message.length > 255) throw appError('Offer message must be 255 characters or fewer');
    connection = await pool.getConnection();
    const out = await callWithOutputs(connection, 'CALL create_counter_offer(?,?,?,@status_msg)', [id,slotId,message], ['status_msg']);
    if (out.status_msg && out.status_msg !== 'OK') throw appError(out.status_msg);
    res.json(await fetchOrder(id, connection));
  } catch (error) { next(error); }
  finally { connection?.release(); }
});

router.patch('/orders/:id/status', async (req, res, next) => {
  let connection;
  try {
    const id = positiveId(req.params.id, 'order id'), status = String(req.body?.status || '').toUpperCase();
    if (!['PREPARING','READY','COLLECTED'].includes(status)) throw appError('Invalid next order status');
    const code = req.body?.pickup_code ? String(req.body.pickup_code).trim() : null;
    if (status === 'COLLECTED' && !/^\d{4}$/.test(code || '')) throw appError('Enter the 4-digit pickup code');
    connection = await pool.getConnection();
    const out = await callWithOutputs(connection, 'CALL update_order_status(?,?,?,@status_msg)', [id,status,code], ['status_msg']);
    if (out.status_msg && out.status_msg !== 'OK') throw appError(out.status_msg);
    res.json(await fetchOrder(id, connection));
  } catch (error) { next(error); }
  finally { connection?.release(); }
});

router.get('/dashboard', async (_req, res, next) => {
  try {
    const today = localDateISO();
    const [[counts]] = await pool.query(`SELECT
      SUM(status='PLACED') AS pending,SUM(status='PREPARING') AS preparing,
      SUM(status='READY') AS ready,SUM(status='COLLECTED') AS collectedToday
      FROM orders o JOIN time_slots ts ON ts.slot_id=o.slot_id WHERE ts.slot_date=?`, [today]);
    const [[sales]] = await pool.query(`SELECT COALESCE(SUM(p.amount),0) AS totalSalesToday
      FROM payments p JOIN orders o ON o.order_id=p.order_id JOIN time_slots ts ON ts.slot_id=o.slot_id
      WHERE ts.slot_date=? AND p.status='SUCCESS'`, [today]);
    const now = new Date(), nowTime = now.toTimeString().slice(0,8);
    const [[current]] = await pool.query('SELECT * FROM time_slots WHERE slot_date=? AND start_time<=? AND end_time>? ORDER BY start_time LIMIT 1', [today,nowTime,nowTime]);
    let currentSlot = current;
    if (!currentSlot) { const [next] = await pool.query('SELECT * FROM time_slots WHERE slot_date=? AND start_time>=? ORDER BY start_time LIMIT 1', [today,nowTime]); currentSlot = next[0]; }
    const [orders] = await pool.query(`${orderSelect} WHERE ts.slot_date=? AND o.status IN ('PLACED','COUNTER_OFFERED','ACCEPTED','PAID','PREPARING','READY') ORDER BY ts.start_time,o.created_at LIMIT 5`, [today]);
    res.json({ stats: { pending:Number(counts.pending||0),preparing:Number(counts.preparing||0),ready:Number(counts.ready||0),collectedToday:Number(counts.collectedToday||0),totalSalesToday:Number(sales.totalSalesToday||0) }, currentSlot:currentSlot?mapSlot(currentSlot):null, isSimulatedClock:false, nowLabel:nowTime.slice(0,5), upcomingOrders:orders.map(mapOrder) });
  } catch (error) { next(error); }
});

router.get('/reports', async (_req, res, next) => {
  try {
    const [sales] = await pool.query(`SELECT ts.slot_date AS date,COUNT(DISTINCT o.order_id) AS total_orders,
      SUM(o.status='COLLECTED') AS collected_orders,
      SUM(o.status IN ('CANCELLED','REJECTED','NO_SHOW')) AS cancelled_no_show,
      COALESCE(SUM(CASE WHEN p.status='SUCCESS' THEN p.amount ELSE 0 END),0) AS revenue
      FROM orders o JOIN time_slots ts ON ts.slot_id=o.slot_id
      LEFT JOIN payments p ON p.order_id=o.order_id
      GROUP BY ts.slot_date ORDER BY ts.slot_date DESC LIMIT 30`);
    const [topItems] = await pool.query('SELECT item_id,item_name AS name,category_name AS category,total_quantity_sold AS units_sold,revenue FROM top_selling_items ORDER BY total_quantity_sold DESC LIMIT 10');
    res.json({ dailySales:sales.map((row)=>({...row,total_orders:Number(row.total_orders),collected_orders:Number(row.collected_orders||0),cancelled_no_show:Number(row.cancelled_no_show||0),revenue:Number(row.revenue)})), topItems:topItems.map((row)=>({...row,units_sold:Number(row.units_sold),revenue:Number(row.revenue)})) });
  } catch (error) { next(error); }
});

const managerMenuQuery = `SELECT mi.item_id AS id,mi.item_id,mi.name,mi.price,mi.prep_minutes,mi.load_units,mi.is_available,mi.category_id,c.name AS category FROM menu_items mi JOIN categories c ON c.category_id=mi.category_id`;
router.post('/menu', async (req,res,next)=>{
  try {
    const name=String(req.body?.name||'').trim(), categoryId=await resolveCategoryId(req.body), price=Number(req.body?.price), prep=Number(req.body?.prep_minutes), load=Number(req.body?.load_units);
    if(name.length<2||!Number.isFinite(price)||price<0||!Number.isInteger(prep)||prep<1||!Number.isInteger(load)||load<1) throw appError('Enter valid menu item details');
    const [result]=await pool.query('INSERT INTO menu_items(category_id,name,price,prep_minutes,load_units,is_available) VALUES(?,?,?,?,?,?)',[categoryId,name,price,prep,load,req.body?.is_available!==false]);
    const [[item]]=await pool.query(`${managerMenuQuery} WHERE mi.item_id=?`,[result.insertId]);
    res.status(201).json({...item,id:result.insertId,price:Number(item.price),is_available:Boolean(item.is_available)});
  }catch(error){next(error);}
});
router.put('/menu/:id', async(req,res,next)=>{
  try {
    const id=positiveId(req.params.id,'item id');
    const [[old]]=await pool.query('SELECT * FROM menu_items WHERE item_id=?',[id]);
    if(!old) throw appError('Menu item not found',404);
    const name=String(req.body?.name??old.name).trim(), categoryId=await resolveCategoryId(req.body,old.category_id), price=Number(req.body?.price??old.price), prep=Number(req.body?.prep_minutes??old.prep_minutes), load=Number(req.body?.load_units??old.load_units);
    if(name.length<2||!Number.isFinite(price)||price<0||!Number.isInteger(prep)||prep<1||!Number.isInteger(load)||load<1) throw appError('Enter valid menu item details');
    await pool.query('UPDATE menu_items SET category_id=?,name=?,price=?,prep_minutes=?,load_units=?,is_available=? WHERE item_id=?',[categoryId,name,price,prep,load,typeof req.body?.is_available==='boolean'?req.body.is_available:Boolean(old.is_available),id]);
    const [[item]]=await pool.query(`${managerMenuQuery} WHERE mi.item_id=?`,[id]);
    res.json({...item,id,price:Number(item.price),is_available:Boolean(item.is_available)});
  }catch(error){next(error);}
});
router.delete('/menu/:id',async(req,res,next)=>{
  try { await pool.query('DELETE FROM menu_items WHERE item_id=?',[positiveId(req.params.id,'item id')]); res.json({success:true}); }
  catch(error){ if(error.code==='ER_ROW_IS_REFERENCED_2') error=appError('This item has order history. Mark it unavailable instead.'); next(error); }
});

router.get('/slots', async (req,res,next)=>{
  try {
    const date=String(req.query.date||localDateISO());
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw appError('Date must use YYYY-MM-DD');
    const [rows]=await pool.query(`SELECT ts.*,(SELECT COUNT(*) FROM orders o WHERE o.slot_id=ts.slot_id AND o.status IN ('PLACED','ACCEPTED','PAID','PREPARING','READY')) AS active_order_count FROM time_slots ts WHERE ts.slot_date=? ORDER BY ts.start_time`,[date]);
    res.json({date,slots:rows.map(mapSlot)});
  }catch(error){next(error);}
});
router.get('/slots/nearest',async(req,res,next)=>{
  try {
    const exclude=positiveId(req.query.exclude,'slot id'), load=Math.max(1,Number(req.query.load||1));
    const [rows]=await pool.query('SELECT * FROM time_slots WHERE is_open=TRUE AND slot_date>=CURDATE() AND slot_id<>? AND capacity_units-used_units>=? AND TIMESTAMP(slot_date,start_time)>=NOW() ORDER BY slot_date,start_time LIMIT 12',[exclude,load]);
    res.json(rows.map(mapSlot));
  }catch(error){next(error);}
});
router.post('/slots/generate',async(req,res,next)=>{
  let connection;
  try {
    const {date,start_time,end_time,default_capacity}=req.body||{};
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||''))||!/^\d{2}:\d{2}$/.test(String(start_time||''))||!/^\d{2}:\d{2}$/.test(String(end_time||''))||!Number.isInteger(Number(default_capacity))||Number(default_capacity)<1||start_time>=end_time) throw appError('Enter a valid date, time range, and positive capacity');
    connection=await pool.getConnection();
    const [[before]]=await connection.query('SELECT COUNT(*) AS n FROM time_slots WHERE slot_date=?',[date]);
    await connection.query('CALL generate_slots(?,?,?,?)',[date,start_time,end_time,Number(default_capacity)]);
    const [[after]]=await connection.query('SELECT COUNT(*) AS n FROM time_slots WHERE slot_date=?',[date]);
    const [rows]=await connection.query('SELECT * FROM time_slots WHERE slot_date=? ORDER BY start_time',[date]);
    res.json({createdCount:Number(after.n)-Number(before.n),slots:rows.map(mapSlot)});
  }catch(error){next(error);}finally{connection?.release();}
});
router.patch('/slots/:id',async(req,res,next)=>{
  try {
    const id=positiveId(req.params.id,'slot id'),capacity=Number(req.body?.max_load);
    if(!Number.isInteger(capacity)||capacity<1) throw appError('Capacity must be a positive whole number');
    const [[slot]]=await pool.query('SELECT * FROM time_slots WHERE slot_id=?',[id]);
    if(!slot) throw appError('Slot not found',404);
    if(Number(slot.used_units)>capacity) throw appError('Capacity cannot be lower than the slot current load');
    await pool.query('UPDATE time_slots SET capacity_units=? WHERE slot_id=?',[capacity,id]);
    const [[updated]]=await pool.query('SELECT * FROM time_slots WHERE slot_id=?',[id]);res.json(mapSlot(updated));
  }catch(error){next(error);}
});
router.post('/slots/:id/toggle',async(req,res,next)=>{
  let connection;
  try {
    const id=positiveId(req.params.id,'slot id');connection=await pool.getConnection();
    const [[slot]]=await connection.query('SELECT * FROM time_slots WHERE slot_id=?',[id]);if(!slot) throw appError('Slot not found',404);
    let convertedCount=0;
    if(slot.is_open){
      const [[before]]=await connection.query("SELECT COUNT(*) AS n FROM orders WHERE slot_id=? AND status IN ('PLACED','ACCEPTED','PAID')",[id]);
      await connection.query('CALL close_slot(?,@affected)',[id]);const [[out]]=await connection.query('SELECT @affected AS affected');convertedCount=Number(out.affected??before.n);
      const [affected]=await connection.query("SELECT order_id,load_units FROM orders WHERE slot_id=? AND status='COUNTER_OFFERED' AND NOT EXISTS (SELECT 1 FROM negotiations n WHERE n.order_id=orders.order_id AND n.status='PENDING')",[id]);
      for (const order of affected) {
        const [alternatives]=await connection.query('SELECT slot_id,start_time,end_time FROM time_slots WHERE slot_id<>? AND slot_date>=CURDATE() AND is_open=TRUE AND capacity_units-used_units>=? AND TIMESTAMP(slot_date,start_time)>=NOW() ORDER BY slot_date,start_time LIMIT 1',[id,order.load_units]);
        if (alternatives.length) {
          const proposed=alternatives[0];
          const msg=`Your pickup slot was closed. Please confirm the alternate ${proposed.start_time}–${proposed.end_time} pickup window within 5 minutes.`;
          await connection.query('CALL create_counter_offer(?,?,?,@offer_status)',[order.order_id,proposed.slot_id,msg]);
        }
      }
    }else await connection.query('UPDATE time_slots SET is_open=TRUE WHERE slot_id=?',[id]);
    const [[updated]]=await connection.query('SELECT * FROM time_slots WHERE slot_id=?',[id]);res.json({slot:mapSlot(updated),convertedCount});
  }catch(error){next(error);}finally{connection?.release();}
});

async function resolveCategoryId(payload, fallback) {
  if (payload?.category_id != null) return positiveId(payload.category_id, 'category');
  const category = payload?.category ?? fallback;
  if (typeof category === 'number' || /^\d+$/.test(String(category))) return positiveId(category, 'category');
  const [rows] = await pool.query('SELECT category_id FROM categories WHERE name=?', [String(category || '').trim()]);
  if (!rows.length) throw appError('Choose a valid menu category');
  return Number(rows[0].category_id);
}

module.exports=router;
