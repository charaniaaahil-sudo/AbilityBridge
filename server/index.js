// AbilityBridge server: serves the website (public/) and the API (/api/...).
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

// ---- 1. Supabase connection (keys come from the .env file) ----
const url = process.env.SUPABASE_URL || 'https://example.supabase.co';
const authClient = createClient(url, process.env.SUPABASE_ANON_KEY || 'missing');            // checks logins
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY || 'missing', {            // reads/writes data
  auth: { persistSession: false },
});
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn('Supabase keys are missing. Copy .env.example to .env and fill them in.');
}

// ---- 2. Express setup ----
const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.FRONTEND_URL || true }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('tiny'));
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---- 3. Helpers ----
// Runs before any route that needs a logged-in user.
async function requireUser(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Please sign in first.' });
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user) return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    req.user = data.user;
    next();
  } catch (e) { next(e); }
}

async function getProfile(userId) {
  const { data, error } = await db.from('profiles').select('*').eq('id', userId).single();
  if (error) throw error;
  return data;
}

// ---- 4. Public routes ----
// Open /api/health in your browser to check that the keys were added on the server.
app.get('/api/health', (req, res) => res.json({
  status: 'ok',
  SUPABASE_URL: !!process.env.SUPABASE_URL,
  SUPABASE_ANON_KEY: !!process.env.SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
}));

app.get('/api/services', async (req, res, next) => {
  try {
    const { data, error } = await db.from('service_catalog').select('*').eq('active', true)
      .order('category').order('sort_order');
    if (error) throw error;
    res.json(data);
  } catch (e) { next(e); }
});

app.get('/api/listings', async (req, res, next) => {
  try {
    let q = db.from('listings')
      .select('id,title,description,category,price,price_unit,city,created_at,profiles(full_name)')
      .eq('status', 'active').order('created_at', { ascending: false });
    if (req.query.category) q = q.eq('category', req.query.category);
    if (req.query.search) q = q.ilike('title', `%${String(req.query.search).slice(0, 80)}%`);
    const { data, error } = await q.limit(100);
    if (error) throw error;
    res.json(data);
  } catch (e) { next(e); }
});

// ---- 5. Logged-in routes: profile ----
app.get('/api/me', requireUser, async (req, res, next) => {
  try { res.json(await getProfile(req.user.id)); } catch (e) { next(e); }
});

app.patch('/api/me', requireUser, async (req, res, next) => {
  try {
    const { full_name, phone, city, bio } = req.body;   // only these fields can be changed
    const { data, error } = await db.from('profiles')
      .update({ full_name, phone, city, bio }).eq('id', req.user.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (e) { next(e); }
});

// ---- 6. Logged-in routes: seller listings ----
app.get('/api/my/listings', requireUser, async (req, res, next) => {
  try {
    const { data, error } = await db.from('listings').select('*')
      .eq('owner_id', req.user.id).neq('status', 'removed').order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (e) { next(e); }
});

app.post('/api/listings', requireUser, async (req, res, next) => {
  try {
    const profile = await getProfile(req.user.id);
    if (!['seller', 'admin'].includes(profile.account_type)) {
      return res.status(403).json({ error: 'Only seller accounts can publish listings.' });
    }
    const { title, description, category, price, price_unit, city } = req.body;
    const okCategory = ['product', 'service', 'performance'].includes(category);
    if (!title || !description || !okCategory || !(Number(price) >= 0)) {
      return res.status(400).json({ error: 'Please fill in title, description, type and a valid price.' });
    }
    const { data, error } = await db.from('listings').insert({
      owner_id: req.user.id,
      title: String(title).trim().slice(0, 120),
      description: String(description).trim().slice(0, 3000),
      category, price: Number(price),
      price_unit: price_unit || 'per project',
      city: city || null,
    }).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) { next(e); }
});

// Pause, resume or remove your own listing.
app.patch('/api/listings/:id/status', requireUser, async (req, res, next) => {
  try {
    if (!['active', 'paused', 'removed'].includes(req.body.status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    const { data, error } = await db.from('listings').update({ status: req.body.status })
      .eq('id', req.params.id).eq('owner_id', req.user.id).select().single();
    if (error || !data) return res.status(404).json({ error: 'Listing not found.' });
    res.json(data);
  } catch (e) { next(e); }
});

// ---- 7. Logged-in routes: service enquiries ----
app.post('/api/service-requests', requireUser, async (req, res, next) => {
  try {
    const { service_id, requirements } = req.body;
    if (!service_id || !requirements || String(requirements).trim().length < 5) {
      return res.status(400).json({ error: 'Please describe what you need (at least 5 characters).' });
    }
    const { data: service } = await db.from('service_catalog')
      .select('id,price_pkr').eq('id', service_id).eq('active', true).single();
    if (!service) return res.status(404).json({ error: 'Service not found.' });

    const { data, error } = await db.from('service_requests').insert({
      customer_id: req.user.id,
      service_id: service.id,
      requirements: String(requirements).trim().slice(0, 3000),
      starting_price_pkr: service.price_pkr,
    }).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) { next(e); }
});

app.get('/api/my/service-requests', requireUser, async (req, res, next) => {
  try {
    const { data, error } = await db.from('service_requests')
      .select('*, service_catalog(title,category)')
      .eq('customer_id', req.user.id).order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (e) { next(e); }
});

// ---- 8. Logged-in routes: orders ----
app.post('/api/orders', requireUser, async (req, res, next) => {
  try {
    const { listing_id, requirements } = req.body;
    const quantity = Number(req.body.quantity || 1);
    if (!listing_id || !Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({ error: 'Choose a listing and a valid quantity.' });
    }
    const { data: listing } = await db.from('listings')
      .select('id,owner_id,price').eq('id', listing_id).eq('status', 'active').single();
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });
    if (listing.owner_id === req.user.id) return res.status(400).json({ error: 'You cannot order your own listing.' });

    const { data, error } = await db.from('orders').insert({
      buyer_id: req.user.id,
      seller_id: listing.owner_id,
      listing_id,
      quantity,
      total_price: Number(listing.price) * quantity,
      requirements: requirements || null,
      status: 'requested',
    }).select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) { next(e); }
});

app.get('/api/my/orders', requireUser, async (req, res, next) => {
  try {
    const { data, error } = await db.from('orders')
      .select('*, listings(title,category), buyer:profiles!orders_buyer_id_fkey(full_name), seller:profiles!orders_seller_id_fkey(full_name)')
      .or(`buyer_id.eq.${req.user.id},seller_id.eq.${req.user.id}`)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (e) { next(e); }
});

// Only the seller of an order can change its status.
app.patch('/api/orders/:id/status', requireUser, async (req, res, next) => {
  try {
    if (!['accepted', 'in_progress', 'completed', 'cancelled'].includes(req.body.status)) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }
    const { data, error } = await db.from('orders').update({ status: req.body.status })
      .eq('id', req.params.id).eq('seller_id', req.user.id).select().single();
    if (error || !data) return res.status(403).json({ error: 'Only the seller can update this order.' });
    res.json(data);
  } catch (e) { next(e); }
});

// ---- 9. Fallback and errors ----
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

// On your computer (or Render) the server starts here. On Vercel it is started by api/index.js.
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`AbilityBridge running on http://localhost:${port}`));
}
module.exports = app;
