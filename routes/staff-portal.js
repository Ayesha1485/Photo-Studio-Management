// Appointments: a staff member sees only their own; the admin can pick any staff member.
const express = require('express');
const pool = require('../db');
const { requireLogin } = require('../auth');
const router = express.Router();

// Admin only: list of staff for the dropdown
router.get('/staff', requireLogin, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
    const { rows } = await pool.query('SELECT staff_id, name, staff_type FROM staff ORDER BY name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
});

// READ: one staff member's jobs. For staff the id comes from the session, so they cannot ask for anyone else's.
router.get('/appointments', requireLogin, async (req, res) => {
  try {
    const staffId = req.user.role === 'admin' ? parseInt(req.query.staff_id) : req.user.staff_id;
    if (!staffId) return res.json([]);
    const { rows } = await pool.query(`
      SELECT s.sale_id, s.sale_type, COALESCE(b.event_date, s.sale_date) AS job_date,
             b.time_of_day, b.venue, b.outdoor,
             c.name AS customer_name, c.number AS customer_number, sv.name AS service,
             (SELECT STRING_AGG(e.equipment_name, ', ' ORDER BY e.equipment_name)
                FROM sale_equipment se JOIN equipment e ON e.equipment_id = se.equipment_id
               WHERE se.sale_id = s.sale_id) AS equipment,
             (SELECT STRING_AGG(st.name, ', ' ORDER BY st.name)
                FROM sale_staff o JOIN staff st ON st.staff_id = o.staff_id
               WHERE o.sale_id = s.sale_id AND o.staff_id <> $1) AS team
      FROM sale_staff ss
      JOIN sale s      ON s.sale_id     = ss.sale_id
      JOIN customer c  ON c.customer_id = s.customer_id
      JOIN service sv  ON sv.service_id = s.service_id
      LEFT JOIN booking b ON b.sale_id  = s.sale_id
      WHERE ss.staff_id = $1
      ORDER BY COALESCE(b.event_date, s.sale_date),
               CASE b.time_of_day WHEN 'morning' THEN 1 WHEN 'afternoon' THEN 2
                                  WHEN 'evening' THEN 3 WHEN 'night' THEN 4 ELSE 5 END`, [staffId]);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;