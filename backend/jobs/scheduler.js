// Run offer expiry and no-show cleanup in MySQL every 5 seconds.
const pool = require('../config/db');

const intervalMs = Number(process.env.ORDER_CLEANUP_INTERVAL_MS || 5000);
let running = false;

async function expireStaleOrders() {
  if (running || !pool.isDatabaseReady?.()) return;
  running = true;
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.query('CALL expire_stale_orders(@expired,@no_show)');
    const [[result]] = await connection.query('SELECT @expired AS expired,@no_show AS no_show');
    if (Number(result.expired) || Number(result.no_show)) {
      console.log(`Cleanup updated ${Number(result.expired)} expired offer(s), ${Number(result.no_show)} no-show order(s)`);
    }
  } catch (error) {
    console.error('Order cleanup failed:', error.message);
  } finally {
    connection?.release();
    running = false;
  }
}

const timer = setInterval(expireStaleOrders, intervalMs);
timer.unref();
expireStaleOrders();

module.exports = { expireStaleOrders };
