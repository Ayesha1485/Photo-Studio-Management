// All database work for the Departments screen.
const express = require('express');
const pool = require('../db');
const router = express.Router();

// Turns database error codes into simple messages
function friendlyError(err) {
  if (err.code === '23505') return 'This department already exists.';
  return err.message;
}

// READ: all departments (optional search by name)
// GET /api/departments?search=photo
router.get('/', async (req, res) => {
  try {
    const search = `%${req.query.search || ''}%`;
    const result = await pool.query(
      `SELECT department_id, department_name
       FROM department
       WHERE department_name ILIKE $1
       ORDER BY department_id`,
      [search]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE: add a department
// POST /api/departments   body: { name }
router.post('/', async (req, res) => {
  try {
    const { name } = req.body;
    const result = await pool.query(
      `INSERT INTO department (department_name)
       VALUES ($1)
       RETURNING *`,
      [name]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: friendlyError(err) });
  }
});

// UPDATE: rename a department
// PUT /api/departments/1   body: { name }
router.put('/:id', async (req, res) => {
  try {
    const { name } = req.body;
    const result = await pool.query(
      `UPDATE department
       SET department_name = $1
       WHERE department_id = $2
       RETURNING *`,
      [name, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: friendlyError(err) });
  }
});

// DELETE: remove a department
// DELETE /api/departments/1
// The database blocks this if any staff member belongs to it (ON DELETE RESTRICT)
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM department WHERE department_id = $1', [req.params.id]);
    res.json({ message: 'Department deleted' });
  } catch (err) {
    if (err.code === '23001' || err.code === '23503') {
      return res.status(400).json({ error: 'This department has staff, so it cannot be deleted.' });
    }
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;