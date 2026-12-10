// Sales routes (Hiba): walk-in and booking sales, plus their staff, equipment and pictures.
// Uses the stored procedures (create_*_sale, assign_*) so the triggers fire.
const express = require('express');
const pool = require('../db');   // same db file customers.js uses
const router = express.Router();

// Turn a database error into a short message the page can show
function fail(res, err) {
  console.error(err);
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === 'P0001') return res.status(409).json({ error: err.message }); // trigger message
  if (err.code === '23505') return res.status(409).json({ error: 'This is already added' });
  if (err.code === '23503') return res.status(409).json({ error: 'That record does not exist' });
  if (['23514', '23502', '22P02', '22007'].includes(err.code))
    return res.status(400).json({ error: 'Please check the values you entered' });
  res.status(500).json({ error: 'Server error' });
}


// Default (suggested) staff and equipment for a service. Only used to show suggestions; nothing is assigned automatically.
async function getDefaults(serviceId) {
  try {
    const st = await pool.query('SELECT staff_id FROM service_default_staff WHERE service_id = $1', [serviceId]);
    const eq = await pool.query('SELECT equipment_id FROM service_default_equipment WHERE service_id = $1', [serviceId]);
    return { staff: st.rows.map(r => r.staff_id), equipment: eq.rows.map(r => r.equipment_id) };
  } catch (e) {
    if (e.code === '42P01') return { staff: [], equipment: [] };   // defaults tables not created: no suggestions
    throw e;
  }
}

const SALE_SELECT = `
  SELECT s.sale_id, s.sale_type, s.sale_date, s.price, s.status,
         c.customer_id, c.name AS customer_name, sv.service_id, sv.name AS service,
         b.outdoor, b.time_of_day, b.event_date, b.venue
  FROM sale s
  JOIN customer c  ON c.customer_id = s.customer_id
  JOIN service  sv ON sv.service_id = s.service_id
  LEFT JOIN booking b ON b.sale_id  = s.sale_id`;

// Dropdown data for the form
router.get('/lookups', async (req, res) => {
  try {
    const [customers, services, staff, equipment] = await Promise.all([
      pool.query('SELECT customer_id, name, number FROM customer ORDER BY name'),
      pool.query('SELECT service_id, name FROM service ORDER BY name'),
      pool.query(`SELECT st.staff_id, st.name, st.staff_type FROM staff st ORDER BY st.name`),
      pool.query('SELECT equipment_id, equipment_name FROM equipment ORDER BY equipment_name'),
    ]);
    res.json({ customers: customers.rows, services: services.rows,
               staff: staff.rows, equipment: equipment.rows });
  } catch (err) { fail(res, err); }
});

// READ: list sales (optional search and type filter)
router.get('/', async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const type = req.query.type || '';
    // Sales page shows active sales; Sales History asks for completed ones
    const status = req.query.status === 'completed' ? 'completed' : 'active';
    const { rows } = await pool.query(`
      SELECT x.*,
        (SELECT COUNT(*) FROM sale_staff     WHERE sale_id = x.sale_id)::int AS staff_count,
        (SELECT COUNT(*) FROM sale_equipment WHERE sale_id = x.sale_id)::int AS equipment_count,
        (SELECT COUNT(*) FROM picture        WHERE sale_id = x.sale_id)::int AS picture_count
      FROM (${SALE_SELECT}) x
      WHERE ($1 = '' OR x.customer_name ILIKE $2 OR x.service ILIKE $2 OR x.sale_id::text = $1)
        AND ($3 = '' OR x.sale_type = $3)
        AND x.status = $4
      ORDER BY x.sale_id DESC`, [search, `%${search}%`, type, status]);
    res.json(rows);
  } catch (err) { fail(res, err); }
});

// READ: one sale with its staff, equipment and pictures
router.get('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const sale = await pool.query(`${SALE_SELECT} WHERE s.sale_id = $1`, [id]);
    if (sale.rowCount === 0) return res.status(404).json({ error: 'Sale not found' });
    const staff = await pool.query(
      `SELECT st.staff_id, st.name, st.staff_type FROM sale_staff ss
       JOIN staff st ON st.staff_id = ss.staff_id WHERE ss.sale_id = $1 ORDER BY st.name`, [id]);
    const equipment = await pool.query(
      `SELECT e.equipment_id, e.equipment_name FROM sale_equipment se
       JOIN equipment e ON e.equipment_id = se.equipment_id WHERE se.sale_id = $1 ORDER BY e.equipment_name`, [id]);
    const pictures = await pool.query(
      'SELECT picture_id, image_location FROM picture WHERE sale_id = $1 ORDER BY picture_id', [id]);
    const defaults = await getDefaults(sale.rows[0].service_id);
    res.json({ sale: sale.rows[0], staff: staff.rows, equipment: equipment.rows, pictures: pictures.rows, defaults });
  } catch (err) { fail(res, err); }
});

// CREATE: walk-in or booking sale (calls the stored procedures)
router.post('/', async (req, res) => {
  try {
    const b = req.body;
    let result;
    if (b.sale_type === 'walk-in') {
      result = await pool.query('CALL create_walkin_sale($1, $2, $3, NULL)',
        [b.customer_id, b.service_id, b.price]);
    } else if (b.sale_type === 'booking') {
      result = await pool.query('CALL create_booking_sale($1, $2, $3, $4, $5, $6, $7, NULL)',
        [b.customer_id, b.service_id, b.price, b.outdoor === true, b.time_of_day, b.event_date, b.venue]);
    } else {
      return res.status(400).json({ error: 'Choose walk-in or booking' });
    }
    res.status(201).json({ sale_id: result.rows[0].p_sale_id });
  } catch (err) { fail(res, err); }
});

// UPDATE: sale details, and booking details if it is a booking (one transaction)
router.put('/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  const b = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const s = await client.query(
      'UPDATE sale SET customer_id = $1, service_id = $2, price = $3 WHERE sale_id = $4 RETURNING sale_type',
      [b.customer_id, b.service_id, b.price, id]);
    if (s.rowCount === 0) throw { status: 404, message: 'Sale not found' };
    if (s.rows[0].sale_type === 'booking') {
      await client.query(
        `UPDATE booking SET outdoor = $1, time_of_day = $2, event_date = $3, venue = $4 WHERE sale_id = $5`,
        [b.outdoor === true, b.time_of_day, b.event_date, b.venue, id]);
      // Changing date/time can clash with staff or equipment already assigned
      const clash = await client.query(`
        SELECT st.name AS who FROM sale_staff a
          JOIN sale_staff o ON o.staff_id = a.staff_id AND o.sale_id <> a.sale_id
          JOIN booking bo ON bo.sale_id = o.sale_id
          JOIN booking bn ON bn.sale_id = a.sale_id
          JOIN staff st ON st.staff_id = a.staff_id
        WHERE a.sale_id = $1 AND bo.event_date = bn.event_date AND bo.time_of_day = bn.time_of_day
        UNION ALL
        SELECT e.equipment_name FROM sale_equipment a
          JOIN sale_equipment o ON o.equipment_id = a.equipment_id AND o.sale_id <> a.sale_id
          JOIN booking bo ON bo.sale_id = o.sale_id
          JOIN booking bn ON bn.sale_id = a.sale_id
          JOIN equipment e ON e.equipment_id = a.equipment_id
        WHERE a.sale_id = $1 AND bo.event_date = bn.event_date AND bo.time_of_day = bn.time_of_day`, [id]);
      if (clash.rowCount > 0)
        throw { status: 409, message: `${clash.rows[0].who} is already booked at that date and time` };
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    fail(res, err);
  } finally { client.release(); }
});

// COMPLETE: move a sale to Sales History
router.put('/:id/complete', async (req, res) => {
  try {
    const r = await pool.query("UPDATE sale SET status = 'completed' WHERE sale_id = $1",
      [parseInt(req.params.id)]);
    if (r.rowCount === 0) return res.status(404).json({ error: 'Sale not found' });
    res.json({ ok: true });
  } catch (err) { fail(res, err); }
});

// DELETE: sale (its booking, pictures and assignments are removed by ON DELETE CASCADE)
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM sale WHERE sale_id = $1', [parseInt(req.params.id)]);
    res.json({ ok: true });
  } catch (err) { fail(res, err); }
});

// Assign / remove staff (trigger blocks double booking)
router.post('/:id/staff', async (req, res) => {
  try {
    await pool.query('CALL assign_staff($1, $2)', [parseInt(req.params.id), req.body.staff_id]);
    res.status(201).json({ ok: true });
  } catch (err) { fail(res, err); }
});
router.delete('/:id/staff/:staffId', async (req, res) => {
  try {
    await pool.query('DELETE FROM sale_staff WHERE sale_id = $1 AND staff_id = $2',
      [parseInt(req.params.id), parseInt(req.params.staffId)]);
    res.json({ ok: true });
  } catch (err) { fail(res, err); }
});

// Assign / remove equipment (trigger blocks double booking)
router.post('/:id/equipment', async (req, res) => {
  try {
    await pool.query('CALL assign_equipment($1, $2)', [parseInt(req.params.id), req.body.equipment_id]);
    res.status(201).json({ ok: true });
  } catch (err) { fail(res, err); }
});
router.delete('/:id/equipment/:equipmentId', async (req, res) => {
  try {
    await pool.query('DELETE FROM sale_equipment WHERE sale_id = $1 AND equipment_id = $2',
      [parseInt(req.params.id), parseInt(req.params.equipmentId)]);
    res.json({ ok: true });
  } catch (err) { fail(res, err); }
});

// Pictures: save and remove picture links
router.post('/:id/pictures', async (req, res) => {
  try {
    const loc = (req.body.image_location || '').trim();
    if (!loc) return res.status(400).json({ error: 'Enter a picture location' });
    await pool.query('INSERT INTO picture (sale_id, image_location) VALUES ($1, $2)',
      [parseInt(req.params.id), loc]);
    res.status(201).json({ ok: true });
  } catch (err) { fail(res, err); }
});
router.delete('/:id/pictures/:pictureId', async (req, res) => {
  try {
    await pool.query('DELETE FROM picture WHERE picture_id = $1 AND sale_id = $2',
      [parseInt(req.params.pictureId), parseInt(req.params.id)]);
    res.json({ ok: true });
  } catch (err) { fail(res, err); }
});

module.exports = router;
