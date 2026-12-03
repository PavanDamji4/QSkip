const express = require('express');
const { pool, positiveId, sessionUser } = require('../lib/db-helpers');
const { requireLogin } = require('../middleware/auth');
const router = express.Router();
router.use(requireLogin);

function mapNotification(row) {
  const orderId = row.order_id == null ? null : Number(row.order_id);
  return {
    ...row,
    id: Number(row.id),
    order_id: orderId,
    is_read: Boolean(row.is_read),
    title: orderId ? `Order #${orderId} update` : 'Canteen notification',
  };
}

router.get('/', async (req,res,next)=>{
  try {
    const user=sessionUser(req);
    const [rows]=await pool.query('SELECT notif_id AS id,order_id,message,is_read,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100',[user.user_id]);
    const [[count]]=await pool.query('SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id=? AND is_read=FALSE',[user.user_id]);
    res.json({notifications:rows.map(mapNotification),unreadCount:Number(count.unreadCount)});
  }catch(error){next(error);}
});

router.patch('/:id/read',async(req,res,next)=>{
  try {
    const user=sessionUser(req),id=positiveId(req.params.id,'notification id');
    const [result]=await pool.query('UPDATE notifications SET is_read=TRUE WHERE notif_id=? AND user_id=?',[id,user.user_id]);
    if(!result.affectedRows) return res.status(404).json({error:'Notification not found'});
    const [rows]=await pool.query('SELECT notif_id AS id,order_id,message,is_read,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100',[user.user_id]);
    const [[count]]=await pool.query('SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id=? AND is_read=FALSE',[user.user_id]);
    res.json({notifications:rows.map(mapNotification),unreadCount:Number(count.unreadCount)});
  }catch(error){next(error);}
});

router.patch('/read-all',async(req,res,next)=>{
  try {
    const user=sessionUser(req);await pool.query('UPDATE notifications SET is_read=TRUE WHERE user_id=?',[user.user_id]);
    const [rows]=await pool.query('SELECT notif_id AS id,order_id,message,is_read,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100',[user.user_id]);
    res.json({notifications:rows.map(mapNotification),unreadCount:0});
  }catch(error){next(error);}
});
module.exports=router;
