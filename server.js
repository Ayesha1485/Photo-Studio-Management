// Starts the web server.
// - Pages (HTML, CSS, JS) are in the "public" folder.
// - Each table gets its own routes file in the "routes" folder.
require('dotenv').config({ quiet: true });
const express = require('express');

const app = express();
app.use(express.json());           // lets routes read JSON sent from the pages
app.use(express.static('public')); // serves the HTML pages

// ---- API routes: add one line here for every new screen ----
app.use('/api/customers',   require('./routes/customers'));
app.use('/api/services',    require('./routes/services'));
app.use('/api/departments', require('./routes/departments'));
app.use('/api/equipment',   require('./routes/equipment'));
app.use('/api/staff',       require('./routes/staff'));
app.use('/api/dashboard',   require('./routes/dashboard'));
// app.use('/api/sales',     require('./routes/sales'));      // Hiba

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Photo Studios app running at http://localhost:${PORT}`));