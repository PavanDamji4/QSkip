// Authentication routes (register, login, logout, current session user)
const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { publicUser } = require('../lib/db-helpers');

const router = express.Router();

// POST /api/auth/register — student registration only
router.post('/register', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').replace(/[\s\-()]/g, '');
    const password = String(req.body?.password || '');

    if (name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters long' });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }

    if (!/^\d{10}$/.test(phone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    // Check if an account with the provided email already exists
    const [existing] = await pool.query(
      'SELECT user_id FROM users WHERE email = ?',
      [email]
    );

    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Insert the new student account with a bcryptjs password hash
    const [result] = await pool.query(
      'INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      [name, email, phone, passwordHash, 'STUDENT']
    );

    return res.status(201).json({
      message: 'Account created successfully.',
      user: {
        id: result.insertId,
        user_id: result.insertId,
        name,
        email,
        phone,
        role: 'student',
        unreadNotifications: 0,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/login — verify credentials and role, establish session
router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const requestedRole = String(req.body?.role || '').trim().toUpperCase();

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    if (!['STUDENT', 'MANAGER'].includes(requestedRole)) {
      return res.status(400).json({ error: 'Role must be STUDENT or MANAGER' });
    }

    // Fetch user account and hashed password by email address
    const [rows] = await pool.query(
      'SELECT user_id, name, email, password_hash, role FROM users WHERE email = ?',
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = rows[0];
    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (user.role !== requestedRole) {
      return res.status(403).json({
        error: `Role mismatch: this account is registered as ${user.role}, not ${requestedRole}`,
      });
    }

    req.session.regenerate((regenerateError) => {
      if (regenerateError) return next(regenerateError);
      req.session.user = {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
      return req.session.save((saveError) => {
        if (saveError) return next(saveError);
        return res.json({ token: 'session', user: publicUser(user) });
      });
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/logout — destroy active session
router.post('/logout', (req, res, next) => {
  if (!req.session) {
    return res.json({ message: 'Logged out' });
  }

  return req.session.destroy((err) => {
    if (err) {
      return next(err);
    }
    res.clearCookie('connect.sid');
    return res.json({ message: 'Logged out' });
  });
});

// GET /api/auth/me — return currently logged-in session user
router.get('/me', (req, res) => {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  return res.json({ user: req.session.user });
});

module.exports = router;
