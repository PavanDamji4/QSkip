// MySQL database connection pool configuration
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'canteen_db',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
  timezone: 'local',
  charset: 'utf8mb4',
  decimalNumbers: true,
});

let databaseReady = false;
let lastDatabaseError = null;
async function checkDatabase() {
  const wasReady = databaseReady;
  try {
    await pool.query('SELECT 1');
    databaseReady = true;
    lastDatabaseError = null;
    if (!wasReady) {
      console.log('MySQL connected');
      checkDatabase.hasReportedError = false;
    }
  } catch (err) {
    databaseReady = false;
    lastDatabaseError = err.message;
    if (!checkDatabase.hasReportedError) {
      console.error('MySQL connection failed:', err.message);
      checkDatabase.hasReportedError = true;
    }
  }
}
checkDatabase.hasReportedError = false;
checkDatabase();
const readinessTimer = setInterval(checkDatabase, Number(process.env.DB_HEALTH_INTERVAL_MS || 5000));
readinessTimer.unref();

pool.isDatabaseReady = () => databaseReady;
pool.getDatabaseError = () => lastDatabaseError;

module.exports = pool;
