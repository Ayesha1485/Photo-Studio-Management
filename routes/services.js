// All database work for the Services screen.
const express = require('express');
const pool = require('../db');
const router = express.Router();

// Turns database error codes into simple messages
function friendlyError(err) {
  if (err.code === '23505') return 'This service already exists.';
  return err.message;
}

// READ: all services (optional search by name)
// GET /api/services?search=wed
router.get('/', async (req, res) => {
  try {
    const search = `%${req.query.search || ''}%`;
    const result = await pool.query(
      `SELECT service_id, name
       FROM service
       WHERE name ILIKE $1
       ORDER BY service_id`,
      [search]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE: add a service
// POST /api/services   body: { name }
router.post('/', async (req, res) => {
  try {
    const { name } = req.body;
    const result = await pool.query(
      `INSERT INTO service (name)
       VALUES ($1)
       RETURNING *`,
      [name]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: friendlyError(err) });
  }
});

// UPDATE: rename a service
// PUT /api/services/1   body: { name }
router.put('/:id', async (req, res) => {
  try {
    const { name } = req.body;
    const result = await pool.query(
      `UPDATE service
       SET name = $1
       WHERE service_id = $2
       RETURNING *`,
      [name, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: friendlyError(err) });
  }
});

// DELETE: remove a service
// DELETE /api/services/1
// The database blocks this if any sale uses the service (ON DELETE RESTRICT)
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM service WHERE service_id = $1', [req.params.id]);
    res.json({ message: 'Service deleted' });
  } catch (err) {
       if (err.code === '23001' || err.code === '23503') {
      return res.status(400).json({ error: 'This service is used in sales, so it cannot be deleted.' });
    }
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
