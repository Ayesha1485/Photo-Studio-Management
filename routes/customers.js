// All database work for the Customers screen.
// Every route runs one SQL query and sends the result back as JSON.
const express = require('express');
const pool = require('../db');
const router = express.Router();

// Turns database error codes into simple messages for the user
function friendlyError(err) {
  if (err.code === '23505') return 'This email is already used by another customer.';
  if (err.code === '23001') return 'This customer has sales, so they cannot be deleted.';
  return err.message;
}

// READ: all customers (optional search by name or number)
// GET /api/customers?search=sana
router.get('/', async (req, res) => {
  try {
    const search = `%${req.query.search || ''}%`;
    const result = await pool.query(
      `SELECT customer_id, name, email, number
       FROM customer
       WHERE name ILIKE $1 OR number ILIKE $1
       ORDER BY customer_id`,
      [search]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// READ: one customer's past sales (uses the v_customer_sales view)
// GET /api/customers/1/sales
router.get('/:id/sales', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT sale_id, sale_type, sale_date, service, price,
              event_date, time_of_day, venue
       FROM v_customer_sales
       WHERE customer_id = $1
       ORDER BY sale_date DESC`,
      [req.params.id]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE: add a customer
// POST /api/customers   body: { name, email, number }
router.post('/', async (req, res) => {
  try {
    const { name, email, number } = req.body;
    const result = await pool.query(
      `INSERT INTO customer (name, email, number)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [name, email || null, number]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: friendlyError(err) });
  }
});

// UPDATE: edit a customer
// PUT /api/customers/1   body: { name, email, number }
router.put('/:id', async (req, res) => {
  try {
    const { name, email, number } = req.body;
    const result = await pool.query(
      `UPDATE customer
       SET name = $1, email = $2, number = $3
       WHERE customer_id = $4
       RETURNING *`,
      [name, email || null, number, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: friendlyError(err) });
  }
});

// DELETE: remove a customer
// DELETE /api/customers/1
// The database blocks this if the customer has sales (ON DELETE RESTRICT)
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM customer WHERE customer_id = $1', [req.params.id]);
    res.json({ message: 'Customer deleted' });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(400).json({ error: 'This customer has sales, so they cannot be deleted.' });
    }
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
