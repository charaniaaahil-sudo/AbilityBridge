// AbilityBridge browser code. Each section is small and does one job.

// ---------- 1. Setup ----------
const API = window.AB_API_BASE_URL || '/api';
const sb = (window.AB_SUPABASE_URL && window.AB_SUPABASE_ANON_KEY && window.supabase)
  ? window.supabase.createClient(window.AB_SUPABASE_URL, window.AB_SUPABASE_ANON_KEY)
  : null;                                   // null = keys not added yet

const $ = (selector) => document.querySelector(selector);
const money = (n) => 'PKR ' + Number(n || 0).toLocaleString('en-PK');
const ICONS = { product: '🎁', service: '💼', performance: '🎵',
  'Graphic Designing': '🎨', 'Logo Designing': '✏️', 'Web Developing': '💻', 'Video Editing': '🎬' };

// Makes text safe before putting it in HTML.
function esc(text = '') {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- 2. Small helpers ----------
async function getSession() {
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

// Talks to our server. Adds the login token automatically.
async function api(path, options = {}) {
  const session = await getSession();
  const headers = { 'Content-Type': 'application/json' };
  if (session) headers.Authorization = 'Bearer ' + session.access_token;
  const res = await fetch(API + path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// Short message at the bottom of the screen.
function toast(text, isError = false) {
  let box = $('#toast');
  if (!box) { box = document.createElement('div'); box.id = 'toast'; box.setAttribute('role', 'status'); document.body.append(box); }
  box.textContent = text;
  box.className = isError ? 'bad' : '';
  box.classList.remove('hidden');
  clearTimeout(box.timer);
  box.timer = setTimeout(() => box.classList.add('hidden'), 3500);
}

// Popup with a text box. Calls onSend(text) when the user presses Send.
function askPopup({ title, hint, button, required, onSend }) {
  const box = document.createElement('dialog');
  box.innerHTML = `<form method="dialog">
    <h2>${esc(title)}</h2><p class="muted small">${esc(hint)}</p>
    <label for="popup-text">Your message</label>
    <textarea id="popup-text" class="field" ${required ? 'required minlength="5"' : ''}></textarea>
    <div class="row"><button type="button" class="ghost" id="popup-cancel">Cancel</button><button id="popup-send">${esc(button)}</button></div>
  </form>`;
  document.body.append(box);
  box.showModal();
  box.querySelector('#popup-cancel').onclick = () => { box.close(); box.remove(); };
  box.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    try { await onSend(box.querySelector('#popup-text').value); box.close(); box.remove(); }
    catch (err) { toast(err.message, true); }
  };
}

// ---------- 3. Header and footer (same on every page) ----------
function buildLayout() {
  const page = location.pathname.split('/').pop() || 'index.html';
  const link = (file, label) => `<a href="${file}" ${page === file ? 'class="active" aria-current="page"' : ''}>${label}</a>`;
  $('#site-header').innerHTML = `<nav class="nav" aria-label="Main"><div class="container navin">
<a class="brand" href="index.html"><img src="assets/logo.png" alt="" height="40"> Ability<b>Bridge</b></a>    <button class="menu-btn" id="menu-btn" aria-expanded="false" aria-controls="links">Menu</button>
    <div class="links" id="links">${link('services.html', 'Services')}${link('products.html', 'Products')}
    ${link('performances.html', 'Performances')}${link('about.html', 'About')}
    <a class="btn sun" id="auth-link" href="login.html">Sign in</a></div></div></nav>`;
  $('#menu-btn').onclick = () => {
    const open = $('#links').classList.toggle('open');
    $('#menu-btn').setAttribute('aria-expanded', open);
  };
  $('#site-footer').innerHTML = `<footer class="footer"><div class="container footer-grid">
    <div><h3>AbilityBridge</h3><p>Connecting ability with opportunity through an accessible, inclusive marketplace.</p></div>
    <div><h4>Marketplace</h4><p><a href="services.html">Services</a><br><a href="products.html">Products</a><br><a href="performances.html">Performances</a></p></div>
    <div><h4>Account</h4><p><a href="login.html">Sign in or register</a><br><a href="dashboard.html">Dashboard</a></p></div></div></footer>`;
  getSession().then((s) => { if (s) { $('#auth-link').textContent = 'Dashboard'; $('#auth-link').href = 'dashboard.html'; } });
}

// ---------- 4. Services (fixed price list) ----------
async function showServices() {
  const target = $('#service-catalog');
  if (!target) return;
  try {
    const rows = await api('/services');
    window.serviceList = rows;
    target.innerHTML = rows.map((x) => `<article class="card">
      <div class="icon" aria-hidden="true">${ICONS[x.category] || '⭐'}</div>
      <span class="tag">${esc(x.category)}</span><h3>${esc(x.title)}</h3>
      <p class="muted small">${esc(x.description)}</p>
      <div class="push"><div class="price">${money(x.price_pkr)} <small>${esc(x.price_unit)}</small></div>
      <p class="small muted">Delivery: ${esc(x.turnaround || 'Agreed with provider')}</p>
      <button onclick="requestService(${x.id})">Request this service</button></div></article>`).join('')
      || '<div class="empty">No services are available right now.</div>';
  } catch (e) {
    target.innerHTML = `<div class="empty">${esc(e.message)}. Have the Supabase keys been added?</div>`;
  }
}

window.requestService = async (id) => {
  if (!(await getSession())) { location.href = 'login.html'; return; }
  const service = window.serviceList.find((s) => s.id === id);
  askPopup({
    title: service.title, button: 'Send enquiry', required: true,
    hint: `Starting from ${money(service.price_pkr)}. Describe what you need, your deadline and what you want delivered.`,
    onSend: async (requirements) => {
      await api('/service-requests', { method: 'POST', body: JSON.stringify({ service_id: id, requirements }) });
      toast('Enquiry sent. Track it in your dashboard.');
    },
  });
};

// ---------- 5. Listings (products / performances) ----------
async function showListings() {
  const target = $('#listings');
  if (!target) return;
  try {
    const params = new URLSearchParams({ category: target.dataset.category, search: $('#search')?.value || '' });
    const rows = await api('/listings?' + params);
    target.innerHTML = rows.map((x) => `<article class="card">
      <div class="icon" aria-hidden="true">${ICONS[x.category]}</div>
      <span class="tag">${esc(x.category)}</span><h3>${esc(x.title)}</h3>
      <p class="muted small">${esc(x.description)}</p>
      <div class="push"><div class="price">${money(x.price)} <small>${esc(x.price_unit)}</small></div>
      <p class="small muted">${esc(x.city || 'Pakistan')} · by ${esc(x.profiles?.full_name || 'AbilityBridge member')}</p>
      <button onclick="orderListing('${x.id}','${esc(x.title).replace(/'/g, '')}')">Send order request</button></div></article>`).join('')
      || '<div class="empty"><strong>Nothing here yet.</strong><br>Sellers can publish the first listing from their dashboard.</div>';
  } catch (e) {
    target.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

window.orderListing = async (id, title) => {
  if (!(await getSession())) { location.href = 'login.html'; return; }
  askPopup({
    title: 'Order: ' + title, button: 'Send request', required: false,
    hint: 'Tell the seller what you need, such as quantity, date or place. This is optional.',
    onSend: async (requirements) => {
      await api('/orders', { method: 'POST', body: JSON.stringify({ listing_id: id, quantity: 1, requirements }) });
      toast('Order request sent to the seller.');
    },
  });
};

// ---------- 6. Login and sign up ----------
function setupLogin() {
  const form = $('#auth-form');
  if (!form) return;
  const msg = $('#form-message');
  const show = (text, bad) => { msg.textContent = text; msg.className = 'msg' + (bad ? ' bad' : ''); };
  if (!sb) show('Setup not finished: add your Supabase URL and anon key in public/config.js.', true);

  // Show extra fields only when creating an account.
  $('#signup-mode').onchange = () =>
    document.querySelectorAll('.signup-only').forEach((x) => x.classList.toggle('hidden', $('#signup-mode').value !== 'signup'));

  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!sb) return;
    const f = new FormData(form);
    try {
      if (f.get('mode') === 'signup') {
        const { data, error } = await sb.auth.signUp({
          email: f.get('email'), password: f.get('password'),
          options: { data: { full_name: f.get('full_name'), account_type: f.get('account_type') } },
        });
        if (error) throw error;
        if (data.session) location.href = 'dashboard.html';
        else show('Account created. Check your email to confirm, then sign in.');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
        if (error) throw error;
        location.href = 'dashboard.html';
      }
    } catch (err) { show(err.message, true); }
  };
}

// ---------- 7. Dashboard ----------
async function showDashboard() {
  const root = $('#dashboard-content');
  if (!root) return;
  if (!sb) { root.innerHTML = '<div class="msg bad">Setup not finished: add your Supabase keys in public/config.js.</div>'; return; }
  const session = await getSession();
  if (!session) { location.href = 'login.html'; return; }

  try {
    const me = await api('/me');
    const isSeller = me.account_type === 'seller' || me.account_type === 'admin';
    root.innerHTML = `<h2>Welcome, ${esc(me.full_name || session.user.email)}</h2>
      <p class="muted">Account type: <strong>${esc(me.account_type)}</strong></p>
      <div class="tabs" role="tablist">
        <button data-tab="orders" class="on">My requests</button>
        ${isSeller ? '<button data-tab="incoming">Incoming orders</button><button data-tab="listings">My listings</button>' : ''}
        <button data-tab="profile">Profile</button></div>
      <section id="tab-orders"></section><section id="tab-incoming" class="hidden"></section>
      <section id="tab-listings" class="hidden"></section><section id="tab-profile" class="hidden"></section>`;

    root.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
      root.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
      root.querySelectorAll('section').forEach((s) => s.classList.toggle('hidden', s.id !== 'tab-' + b.dataset.tab));
    });

    drawProfile(me);
    const [requests, orders] = await Promise.all([api('/my/service-requests'), api('/my/orders')]);
    drawMyRequests(requests, orders.filter((o) => o.buyer_id === session.user.id));
    if (isSeller) { drawIncoming(orders.filter((o) => o.seller_id === session.user.id)); drawListings(); }
  } catch (e) { root.innerHTML = `<div class="msg bad">${esc(e.message)}</div>`; }
}

function drawProfile(me) {
  $('#tab-profile').innerHTML = `<div class="panel" style="max-width:560px"><form id="profile-form">
    <label>Full name</label><input class="field" name="full_name" value="${esc(me.full_name)}">
    <label>Phone</label><input class="field" name="phone" value="${esc(me.phone || '')}">
    <label>City</label><input class="field" name="city" value="${esc(me.city || '')}">
    <label>About you</label><textarea class="field" name="bio">${esc(me.bio || '')}</textarea>
    <p></p><button>Save profile</button></form>
    <p></p><button class="ghost" id="logout">Sign out</button></div>`;
  $('#profile-form').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/me', { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) }); toast('Profile saved.'); }
    catch (err) { toast(err.message, true); }
  };
  $('#logout').onclick = async () => { await sb.auth.signOut(); location.href = 'index.html'; };
}

function drawMyRequests(requests, orders) {
  const rows = requests.map((r) => `<div class="item"><div><strong>${esc(r.service_catalog?.title)}</strong>
      <div class="small muted">From ${money(r.starting_price_pkr)} · ${esc(r.requirements)}</div></div>
      <span class="badge ${r.status}">${esc(r.status)}</span></div>`)
    .concat(orders.map((o) => `<div class="item"><div><strong>${esc(o.listings?.title)}</strong>
      <div class="small muted">${money(o.total_price)} · Seller: ${esc(o.seller?.full_name || '—')}</div></div>
      <span class="badge ${o.status}">${esc(o.status.replace('_', ' '))}</span></div>`));
  $('#tab-orders').innerHTML = rows.join('') ||
    '<div class="empty">No requests yet. <a href="services.html">Browse services</a> or <a href="products.html">products</a>.</div>';
}

function drawIncoming(orders) {
  $('#tab-incoming').innerHTML = orders.map((o) => `<div class="item"><div><strong>${esc(o.listings?.title)}</strong>
    <div class="small muted">${money(o.total_price)} · Buyer: ${esc(o.buyer?.full_name || '—')}</div>
    <div class="small muted">${esc(o.requirements || 'No extra details')}</div></div>
    <select class="field" style="width:auto" aria-label="Update order status" onchange="updateOrder('${o.id}',this.value)">
      <option value="">${esc(o.status.replace('_', ' '))} (change)</option><option value="accepted">Accept</option>
      <option value="in_progress">In progress</option><option value="completed">Completed</option>
      <option value="cancelled">Cancel</option></select></div>`).join('') ||
    '<div class="empty">No incoming orders yet.</div>';
}

window.updateOrder = async (id, status) => {
  if (!status) return;
  try { await api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); toast('Order updated.'); showDashboard(); }
  catch (e) { toast(e.message, true); }
};

async function drawListings() {
  const box = $('#tab-listings');
  const mine = await api('/my/listings');
  box.innerHTML = `<div class="grid two"><div class="panel"><h3>Publish a listing</h3><form id="listing-form">
      <label>Title</label><input class="field" name="title" required minlength="3">
      <label>Description</label><textarea class="field" name="description" required></textarea>
      <label>Type</label><select class="field" name="category"><option value="product">Product</option>
        <option value="service">Service</option><option value="performance">Performance</option></select>
      <label>Price (PKR)</label><input class="field" type="number" min="0" name="price" required>
      <label>Price unit</label><input class="field" name="price_unit" value="per project">
      <label>City</label><input class="field" name="city"><p></p><button>Publish listing</button></form></div>
    <div><h3>Your listings</h3>${mine.map((l) => `<div class="item"><div><strong>${esc(l.title)}</strong>
      <div class="small muted">${money(l.price)} · ${esc(l.category)}</div></div>
      <div><span class="badge ${l.status}">${l.status}</span>
      <button class="ghost small" onclick="setListing('${l.id}','${l.status === 'active' ? 'paused' : 'active'}')">${l.status === 'active' ? 'Pause' : 'Resume'}</button>
      <button class="danger small" onclick="setListing('${l.id}','removed')">Remove</button></div></div>`).join('')
      || '<p class="muted">You have not published anything yet.</p>'}</div></div>`;
  $('#listing-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/listings', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
      toast('Listing published.'); drawListings();
    } catch (err) { toast(err.message, true); }
  };
}

window.setListing = async (id, status) => {
  try { await api(`/listings/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); drawListings(); }
  catch (e) { toast(e.message, true); }
};

// ---------- 8. Start everything ----------
window.addEventListener('DOMContentLoaded', () => {
  buildLayout();
  showServices();
  showListings();
  setupLogin();
  showDashboard();
  $('#search')?.addEventListener('input', showListings);
});
