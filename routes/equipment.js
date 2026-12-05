// All database work for the Equipment screen.
const express = require('express');
const pool = require('../db');
const router = express.Router();

// READ: all equipment (optional search by name)
// GET /api/equipment?search=canon
router.get('/', async (req, res) => {
  try {
    const search = `%${req.query.search || ''}%`;
    const result = await pool.query(
      `SELECT equipment_id, equipment_name
       FROM equipment
       WHERE equipment_name ILIKE $1
       ORDER BY equipment_id`,
      [search]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE: add a piece of equipment
// POST /api/equipment   body: { name }
router.post('/', async (req, res) => {
  try {
    const { name } = req.body;
    const result = await pool.query(
      `INSERT INTO equipment (equipment_name)
       VALUES ($1)
       RETURNING *`,
      [name]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// UPDATE: rename a piece of equipment
// PUT /api/equipment/1   body: { name }
router.put('/:id', async (req, res) => {
  try {
    const { name } = req.body;
    const result = await pool.query(
      `UPDATE equipment
       SET equipment_name = $1
       WHERE equipment_id = $2
       RETURNING *`,
      [name, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE: remove a piece of equipment
// DELETE /api/equipment/1
// The database blocks this if it was used in any sale (ON DELETE RESTRICT)
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM equipment WHERE equipment_id = $1', [req.params.id]);
    res.json({ message: 'Equipment deleted' });
  } catch (err) {
    if (err.code === '23001' || err.code === '23503') {
      return res.status(400).json({ error: 'This equipment was used in sales, so it cannot be deleted.' });
    }
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;