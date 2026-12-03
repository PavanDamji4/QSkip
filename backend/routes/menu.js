const express = require('express');
const { pool } = require('../lib/db-helpers');
const router = express.Router();

router.get('/', async (_req,res,next)=>{
  try {
    const [[categories],[items]]=await Promise.all([
      pool.query('SELECT category_id AS id,name FROM categories ORDER BY name'),
      pool.query(`SELECT mi.item_id AS id,mi.item_id,mi.name,mi.price,mi.prep_minutes,mi.load_units,mi.is_available,mi.category_id,c.name AS category
        FROM menu_items mi JOIN categories c ON c.category_id=mi.category_id ORDER BY c.name,mi.name`),
    ]);
    res.json({categories,items:items.map((item)=>({...item,price:Number(item.price),is_available:Boolean(item.is_available)}))});
  }catch(error){next(error);}
});
module.exports=router;
