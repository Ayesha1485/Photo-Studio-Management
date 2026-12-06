// Login for the admin (owner) and for staff.
const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const { sessions, getSession } = require('../auth');
const router = express.Router();

function startSession(req, res, data) {
  const old = (req.headers.cookie || '').match(/(?:^|;\s*)sid=([^;]+)/);
  if (old) sessions.delete(old[1]);
  const sid = crypto.randomUUID();
  sessions.set(sid, data);
  res.cookie('sid', sid, { httpOnly: true, sameSite: 'lax' });
}
const clean = v => String(v || '').trim().toLowerCase();

// Admin login. crypt() (pgcrypto) checks the password inside the database.
router.post('/admin-login', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT admin_id FROM admin_login WHERE username = $1 AND password_hash = crypt($2, password_hash)`,
      [clean(req.body.username), String(req.body.password || '')]);
    if (rows.length === 0) return res.status(401).json({ error: 'Wrong admin username or password' });
    startSession(req, res, { role: 'admin', name: 'Admin' });
    res.json({ role: 'admin' });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
});

// Staff login
router.post('/staff-login', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT l.staff_id, s.name FROM staff_login l JOIN staff s ON s.staff_id = l.staff_id
       WHERE l.username = $1 AND l.password_hash = crypt($2, l.password_hash)`,
      [clean(req.body.username), String(req.body.password || '')]);
    if (rows.length === 0) return res.status(401).json({ error: 'Wrong staff username or password' });
    startSession(req, res, { role: 'staff', name: rows[0].name, staff_id: rows[0].staff_id });
    res.json({ role: 'staff' });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
});

router.post('/logout', (req, res) => {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)sid=([^;]+)/);
  if (m) sessions.delete(m[1]);
  res.clearCookie('sid');
  res.json({ ok: true });
});

// Who is logged in?
router.get('/me', (req, res) => {
  const s = getSession(req);
  if (!s) return res.status(401).json({ error: 'Please log in' });
  res.json({ role: s.role, name: s.name, staff_id: s.staff_id || null });
});

module.exports = router;
