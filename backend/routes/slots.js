const express = require('express');
const { pool, appError, localDateISO, mapSlot } = require('../lib/db-helpers');
const router = express.Router();

router.get('/', async (req,res,next)=>{
  try {
    const date=String(req.query.date||localDateISO());
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw appError('Date must use YYYY-MM-DD');
    const [rows]=await pool.query('SELECT * FROM time_slots WHERE slot_date=? ORDER BY start_time',[date]);
    res.json({slots:rows.map(mapSlot),nowMinutes:new Date().getHours()*60+new Date().getMinutes()});
  }catch(error){next(error);}
});
module.exports=router;
