// All database work for the Staff screen.
const express = require('express');
const pool = require('../db');
const router = express.Router();

// Turns database error codes into simple messages
function friendlyError(err) {
  if (err.code === '23505') return 'This email is already used by another staff member.';
  if (err.code === '23514') return 'Staff type must be employee or contractor.';
  if (err.code === '23503') return 'Please choose a valid department.';
  return err.message;
}

// READ: all staff with their department name (optional search by name or number)
// GET /api/staff?search=asad
router.get('/', async (req, res) => {
  try {
    const search = `%${req.query.search || ''}%`;
    const result = await pool.query(
      `SELECT st.staff_id, st.name, st.email, st.number, st.staff_type,
              st.department_id, d.department_name
       FROM staff st
       JOIN department d ON d.department_id = st.department_id
       WHERE st.name ILIKE $1 OR st.number ILIKE $1
       ORDER BY st.staff_id`,
      [search]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CREATE: add a staff member, and make their login at the same time
// POST /api/staff   body: { name, email, number, staff_type, department_id }
// Username = first name in small letters, password = first name + 123
router.post('/', async (req, res) => {
  const client = await pool.connect();   // one connection, so both inserts save together
  try {
    const { name, email, number, staff_type, department_id } = req.body;
    await client.query('BEGIN');
    const result = await client.query(
      `INSERT INTO staff (name, email, number, staff_type, department_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [name, email || null, number, staff_type, department_id]
    );

    const first = name.trim().split(/\s+/)[0].toLowerCase();
    // If the username is taken, try first name + 2, 3, ...
    let username = first;
    for (let n = 2; (await client.query('SELECT 1 FROM staff_login WHERE username = $1', [username])).rowCount > 0; n++) {
      username = first + n;
    }
    const password = first + '123';
    await client.query(
      `INSERT INTO staff_login (staff_id, username, password_hash)
       VALUES ($1, $2, crypt($3, gen_salt('bf')))`,
      [result.rows[0].staff_id, username, password]
    );

    await client.query('COMMIT');
    res.status(201).json({ ...result.rows[0], username, password });
  } catch (err) {
    await client.query('ROLLBACK');      // if anything fails, nothing is saved
    res.status(400).json({ error: friendlyError(err) });
  } finally {
    client.release();
  }
});

// UPDATE: edit a staff member
// PUT /api/staff/1   body: { name, email, number, staff_type, department_id }
router.put('/:id', async (req, res) => {
  try {
    const { name, email, number, staff_type, department_id } = req.body;
    const result = await pool.query(
      `UPDATE staff
       SET name = $1, email = $2, number = $3, staff_type = $4, department_id = $5
       WHERE staff_id = $6
       RETURNING *`,
      [name, email || null, number, staff_type, department_id, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: friendlyError(err) });
  }
});

// DELETE: remove a staff member
// DELETE /api/staff/1
// The database blocks this if the person is assigned to any sale (ON DELETE RESTRICT)
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM staff WHERE staff_id = $1', [req.params.id]);
    res.json({ message: 'Staff member deleted' });
  } catch (err) {
    if (err.code === '23001' || err.code === '23503') {
      return res.status(400).json({ error: 'This staff member is assigned to sales, so they cannot be deleted.' });
    }
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
