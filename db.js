// Connects the app to PostgreSQL.
// The login details come from the .env file, so each teammate can use their own.
require('dotenv').config({ quiet: true });
const { Pool, types } = require('pg');

// Return DATE columns as plain text like '2026-12-12' (stops dates shifting by timezone)
types.setTypeParser(1082, value => value);

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

module.exports = pool;
