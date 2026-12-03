// Express server entry point
require('dotenv').config();

const path = require('path');
const express = require('express');
const cors = require('cors');
const session = require('express-session');

// Initialize DB pool (runs startup connectivity check)
const db = require('./config/db');

// Load background expiry and no-show cleanup job
require('./jobs/scheduler');

const authRoutes = require('./routes/auth');
const menuRoutes = require('./routes/menu');
const slotsRoutes = require('./routes/slots');
const ordersRoutes = require('./routes/orders');
const managerRoutes = require('./routes/manager');
const notificationsRoutes = require('./routes/notifications');
const reportsRoutes = require('./routes/reports');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json());

app.get('/api/health', (_req, res) => res.status(db.isDatabaseReady?.() ? 200 : 503).json({ status: db.isDatabaseReady?.() ? 'ok' : 'database_unavailable', database: db.isDatabaseReady?.() ? 'connected' : 'disconnected' }));
app.use((req, res, next) => {
  if (req.path.startsWith('/api') && !db.isDatabaseReady?.()) {
    return res.status(503).json({ error: 'Database is unavailable. Check MySQL and backend/.env, then restart the server.' });
  }
  return next();
});

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'local-development-only-change-this-secret',
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 8 * 60 * 60 * 1000, // 8 hours
    },
  })
);

// Serve static frontend files
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// Mount API routers
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/slots', slotsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/manager', managerRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/reports', reportsRoutes);

// 404 handler for unknown /api paths
app.use('/api', (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
});

// Global error handler
app.use((err, req, res, _next) => {
  console.error(err);
  const statusCode = err.status || 500;
  const message = err.message || 'Internal server error';
  res.status(statusCode).json({ error: message });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
