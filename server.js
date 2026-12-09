// Starts the web server.
// - Pages (HTML, CSS, JS) are in the "public" folder.
// - Each table gets its own routes file in the "routes" folder.
require('dotenv').config({ quiet: true });
const express = require('express');
const { requireAdmin, pageGuard } = require('./auth');

const app = express();
app.use(express.json());           // lets routes read JSON sent from the pages

// ---- Pages: the app opens on the login screen, and pageGuard checks who may open each page ----
app.get('/', (req, res) => res.redirect('/login.html'));
app.use(pageGuard);                // must come before express.static
app.use(express.static('public')); // serves the HTML pages

// ---- Login routes (open to everyone) ----
app.use('/api/auth',   require('./routes/auth'));
app.use('/api/portal', require('./routes/staff-portal'));   // appointments (staff: own, admin: any)

// ---- Everything below this line is admin only ----
app.use('/api', requireAdmin);

// ---- API routes: add one line here for every new screen ----
app.use('/api/customers',   require('./routes/customers'));
app.use('/api/services',    require('./routes/services'));
app.use('/api/departments', require('./routes/departments'));
app.use('/api/equipment',   require('./routes/equipment'));
app.use('/api/staff',       require('./routes/staff'));
app.use('/api/dashboard',   require('./routes/dashboard'));
app.use('/api/sales',       require('./routes/sales'));

const pool = require('./db');
// Mark finished sales as completed now, and then every 10 minutes
const archive = () => pool.query('CALL complete_past_sales()').catch(e => console.error('Complete failed:', e.message));
archive();
setInterval(archive, 10 * 60 * 1000);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Photo Studios app running at http://localhost:${PORT}`));