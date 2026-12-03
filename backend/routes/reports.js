const express = require('express');
const { pool } = require('../lib/db-helpers');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.get('/', requireRole('MANAGER'), async (_req,res,next)=>{
  try {
    const [dailySales]=await pool.query('SELECT slot_date AS date,total_orders,total_revenue AS revenue FROM daily_sales_report ORDER BY slot_date DESC LIMIT 30');
    const [topItems]=await pool.query('SELECT item_id,item_name AS name,category_name AS category,total_quantity_sold AS units_sold,revenue FROM top_selling_items ORDER BY total_quantity_sold DESC LIMIT 10');
    res.json({dailySales,topItems});
  }catch(error){next(error);}
});

module.exports = router;
