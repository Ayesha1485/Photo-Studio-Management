// Shared code used by every page.

// 1) The top menu. To add a new screen to the menu, add one line here.

const PAGES = [
  { file: 'index.html',       label: 'Dashboard' },
  { file: 'customers.html',   label: 'Customers' },
  { file: 'sales.html',     label: 'Sales' },      
  { file: 'services.html',    label: 'Services' },
  { file: 'departments.html', label: 'Departments' },
  { file: 'staff.html',       label: 'Staff' },
  { file: 'equipment.html',   label: 'Equipment' },
  { file: 'sales-history.html', label: 'Sales History' },
  { file: 'my-appointments.html', label: 'Staff Appointments' },
];

function drawMenu() {
  const current = location.pathname.split('/').pop() || 'index.html';
  const links = PAGES.map(p =>
    `<a href="${p.file}" class="${p.file === current ? 'active' : ''}">${p.label}</a>`
  ).join('');
  document.getElementById('menu').innerHTML =
    `<div class="brand">Photo Studios</div><nav>${links}</nav>`;
}

// 2) api(): sends a request to the server and returns the JSON answer.
//    If the database gives an error (like a trigger message), it throws it.
async function api(url, method = 'GET', body) {
  const options = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) options.body = JSON.stringify(body);
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

// 3) showMessage(): green box for success, red box for errors
function showMessage(text, isError = false) {
  const box = document.getElementById('message');
  box.textContent = text;
  box.className = isError ? 'message error' : 'message success';
  clearTimeout(box.timer);
  box.timer = setTimeout(() => (box.className = 'message'), 4000);
}

// 4) Small helpers for showing values nicely
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function formatDate(value) {           // '2026-12-12' -> '12/12/2026'
  if (!value) return '-';
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}
function formatPrice(value) {
  return 'Rs ' + Number(value).toLocaleString('en-PK');
}

drawMenu();

(function () {
  const bar = document.getElementById('menu');
  if (!bar) return;
  const b = document.createElement('button');
  b.textContent = 'Log out';
  b.className = 'secondary small';
  b.style.marginLeft = 'auto';
  b.onclick = async () => { await fetch('/api/auth/logout', { method: 'POST' }); location.href = 'login.html'; };
  bar.appendChild(b);
})();
