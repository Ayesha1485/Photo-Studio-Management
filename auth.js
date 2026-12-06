// Shared login helpers (Hiba). Sessions live in memory, so everyone is logged out when the server restarts.
const sessions = new Map();   // session id -> { role: 'admin' | 'staff', name, staff_id? }

function getSession(req) {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)sid=([^;]+)/);
  return m ? sessions.get(m[1]) : null;
}

// For API routes that only the admin may use
function requireAdmin(req, res, next) {
  const s = getSession(req);
  if (!s || s.role !== 'admin') return res.status(401).json({ error: 'Admin login required' });
  req.user = s;
  next();
}

// For API routes any logged-in person may use (admin or staff)
function requireLogin(req, res, next) {
  const s = getSession(req);
  if (!s) return res.status(401).json({ error: 'Please log in' });
  req.user = s;
  next();
}

// Stops people opening pages they are not allowed to see (sends them to the login screen)
function pageGuard(req, res, next) {
  if (req.method !== 'GET' || !req.path.endsWith('.html')) return next();
  const page = req.path.split('/').pop();
  if (page === 'login.html') return next();
  const s = getSession(req);
  if (page === 'my-appointments.html') return s ? next() : res.redirect('/login.html');
  if (s && s.role === 'admin') return next();
  res.redirect('/login.html');
}

module.exports = { sessions, getSession, requireAdmin, requireLogin, pageGuard };
