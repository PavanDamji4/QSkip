require('dotenv').config();

const mysql = require('mysql2/promise');

const expectedTables = [
  'users','categories','menu_items','time_slots','orders','order_items',
  'payments','negotiations','notifications','order_status_log',
];
const expectedProcedures = [
  'place_order','manager_decide_order','create_counter_offer','respond_to_offer',
  'pay_order','update_order_status','close_slot','expire_stale_orders','generate_slots',
];
const expectedViews = ['manager_queue','daily_sales_report','top_selling_items','slot_availability','queue_view'];

async function main() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'canteen_db',
    connectionLimit: 1,
  });

  try {
    const [[server]] = await pool.query('SELECT DATABASE() AS database_name, VERSION() AS server_version');
    const [tables] = await pool.query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE="BASE TABLE"');
    const [routines] = await pool.query('SELECT ROUTINE_NAME FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE() AND ROUTINE_TYPE="PROCEDURE"');
    const [views] = await pool.query('SELECT TABLE_NAME FROM information_schema.VIEWS WHERE TABLE_SCHEMA=DATABASE()');
    const [triggers] = await pool.query('SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()');
    const [constraints] = await pool.query(`SELECT tc.CONSTRAINT_NAME,tc.CONSTRAINT_TYPE,rc.DELETE_RULE,rc.UPDATE_RULE
      FROM information_schema.TABLE_CONSTRAINTS tc
      LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
        ON rc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND rc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME
      WHERE tc.TABLE_SCHEMA=DATABASE() AND tc.TABLE_NAME='orders'
      ORDER BY tc.CONSTRAINT_TYPE,tc.CONSTRAINT_NAME`);
    const [[createTable]] = await pool.query('SHOW CREATE TABLE orders');
    const [recentNoShows] = await pool.query(`SELECT o.order_id,osl.old_status,osl.new_status,osl.changed_at,ts.slot_date,ts.end_time
      FROM order_status_log osl JOIN orders o ON o.order_id=osl.order_id
      JOIN time_slots ts ON ts.slot_id=o.slot_id
      WHERE osl.new_status='NO_SHOW' AND osl.changed_at>=NOW()-INTERVAL 15 MINUTE
      ORDER BY osl.changed_at DESC`);
    const [[rowCounts]] = await pool.query(`SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM categories) AS categories,
      (SELECT COUNT(*) FROM menu_items) AS menu_items,
      (SELECT COUNT(*) FROM time_slots) AS time_slots,
      (SELECT COUNT(*) FROM orders) AS orders,
      (SELECT COUNT(*) FROM payments) AS payments`);
    const [categoryCounts] = await pool.query(`SELECT c.name AS category,COUNT(mi.item_id) AS items
      FROM categories c LEFT JOIN menu_items mi ON mi.category_id=c.category_id
      GROUP BY c.category_id,c.name ORDER BY c.name`);
    const [statusCounts] = await pool.query('SELECT status,COUNT(*) AS total FROM orders GROUP BY status ORDER BY status');
    const [latestOrder] = await pool.query(`SELECT o.order_id,o.status,o.total_amount,o.token_no,ts.slot_date,ts.start_time,ts.end_time,
      GROUP_CONCAT(CONCAT(mi.name,' x',oi.quantity) ORDER BY mi.name SEPARATOR ', ') AS items
      FROM orders o JOIN time_slots ts ON ts.slot_id=o.slot_id
      JOIN order_items oi ON oi.order_id=o.order_id JOIN menu_items mi ON mi.item_id=oi.item_id
      GROUP BY o.order_id,ts.slot_date,ts.start_time,ts.end_time
      ORDER BY o.order_id DESC LIMIT 1`);
    const actualTables = tables.map((row) => row.TABLE_NAME);
    const actualProcedures = routines.map((row) => row.ROUTINE_NAME);
    const actualViews = views.map((row) => row.TABLE_NAME);
    const report = {
      database: server.database_name,
      mysql: server.server_version,
      tables: { expected: expectedTables.length, present: expectedTables.filter((name) => actualTables.includes(name)), missing: expectedTables.filter((name) => !actualTables.includes(name)) },
      procedures: { expected: expectedProcedures.length, present: expectedProcedures.filter((name) => actualProcedures.includes(name)), missing: expectedProcedures.filter((name) => !actualProcedures.includes(name)) },
      views: { expected: expectedViews.length, present: expectedViews.filter((name) => actualViews.includes(name)), missing: expectedViews.filter((name) => !actualViews.includes(name)) },
      triggers: triggers.map((row) => row.TRIGGER_NAME),
      ordersConstraints: constraints,
      showCreateTableOrders: createTable['Create Table'],
      recentNoShows,
      rowCounts,
      categoryCounts,
      statusCounts,
      latestOrder,
    };
    console.log(JSON.stringify(report, null, 2));
    if (report.tables.missing.length || report.procedures.missing.length || report.views.missing.length) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`Database check failed: ${error.code || error.message}`);
  process.exitCode = 1;
});
