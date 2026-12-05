// All database work for the Dashboard.
// The Dashboard only reads data, using the views and the function
// that are already saved in the database.
const express = require('express');
const pool = require('../db');
const router = express.Router();

// READ: today's bookings (uses the v_todays_bookings view)
// GET /api/dashboard/today
router.get('/today', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM v_todays_bookings
       ORDER BY CASE time_of_day
                  WHEN 'morning'   THEN 1
                  WHEN 'afternoon' THEN 2
                  WHEN 'evening'   THEN 3
                  ELSE 4
                END`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// READ: upcoming bookings with staff and equipment (uses the v_upcoming_bookings view)
// GET /api/dashboard/upcoming
router.get('/upcoming', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM v_upcoming_bookings
       ORDER BY event_date,
                CASE time_of_day
                  WHEN 'morning'   THEN 1
                  WHEN 'afternoon' THEN 2
                  WHEN 'evening'   THEN 3
                  ELSE 4
                END`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// READ: equipment that is free on a date and time of day (uses the free_equipment function)
// GET /api/dashboard/free-equipment?date=2026-12-12&time=evening
router.get('/free-equipment', async (req, res) => {
  try {
    const { date, time } = req.query;
    if (!date || !time) {
      return res.status(400).json({ error: 'Please choose a date and a time of day.' });
    }
    const result = await pool.query(
      'SELECT * FROM free_equipment($1::date, $2)',
      [date, time]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;