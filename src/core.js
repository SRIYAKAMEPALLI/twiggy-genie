import { readFileSync } from 'node:fs';
import { randomUUID, randomBytes, scryptSync, createHash, timingSafeEqual } from 'node:crypto';
import * as db from './db.js';

// Load the provided dataset once and index it by id.
const load = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
export const restaurants = new Map(load('restaurants').map(r => [r.id, r]));
export const dishes = new Map(load('dishes').map(d => [d.id, d]));
// Assumed 5% restaurant GST (not part of the dataset). It is added on the bill only; price limits and budget use dataset prices.
const GST_RATE = 0.05;
const ALLERGENS = new Set([...dishes.values()].flatMap(d => d.allergens));
// One rule per diet: may this user eat this dish?
const DIETS = { veg: d => d.veg_type === 'veg', jain: d => d.veg_type === 'veg' && d.jain_friendly,
  eggetarian: d => d.veg_type !== 'nonveg', nonveg: () => true };
const users = new Map();
const sha = t => createHash('sha256').update(String(t)).digest('hex');
export const save = u => db.saveUser(u);
const need = (ok, msg) => { if (!ok) throw new Error(msg); };

// Validate a profile; the location defaults to the centre of the user's city.
// Spellings people and test tools commonly send, mapped to the dataset's values.
const ALIASES = { peanuts: 'peanut', groundnut: 'peanut', milk: 'dairy', lactose: 'dairy', eggs: 'egg', soya: 'soy', wheat: 'gluten', prawn: 'shellfish', prawns: 'shellfish', tree_nuts: 'tree_nut' };
const CITIES = { bangalore: 'bengaluru', bombay: 'mumbai', madras: 'chennai', 'new delhi': 'delhi' };
const allergenKey = a => { const key = String(a).trim().toLowerCase().replace(/[ -]+/g, '_'); return ALIASES[key] ?? key; };
const cityName = value => { const key = String(value).trim().toLowerCase(); return [...restaurants.values()].find(r => r.city.toLowerCase() === (CITIES[key] ?? key))?.city; };

function newUser({ diet, allergens = [], city, budget = 500, lat, lng, address = '' } = {}) {
  diet = String(diet).trim().toLowerCase();
  budget = Number(budget);
  need(Object.hasOwn(DIETS, diet), 'invalid diet');
  need(Array.isArray(allergens), 'allergens must be a list');
  // "nuts" means both kinds. Unknown names are kept so the profile is never silently changed.
  allergens = [...new Set(allergens.flatMap(a => /^nuts?$/i.test(String(a).trim()) ? ['peanut', 'tree_nut'] : [allergenKey(a)]))];
  city = cityName(city);
  need(Number.isFinite(budget) && budget > 0, 'budget must be a positive number');
  const local = [...restaurants.values()].filter(r => r.city === city);
  need(local.length, 'unsupported city');
  const mean = k => local.reduce((s, r) => s + r[k], 0) / local.length;
  return { id: randomUUID(), diet, allergens, city, address, budget, lat: lat ?? mean('lat'), lng: lng ?? mean('lng'), cart: new Map() };
}
// Give the user a fresh bearer token. Only its hash is stored.
function issue(u) {
  const token = randomBytes(24).toString('hex');
  users.delete(u.tokenHash);
  u.tokenHash = sha(token);
  u.issued = Date.now();
  users.set(u.tokenHash, u);
  save(u);
  return token;
}
export const createUser = profile => issue(newUser(profile));
// Passwords are salted and hashed with scrypt.
export function signup({ email, password, ...profile }) {
  need(/^\S+@\S+\.\S+$/.test(email) && String(password).length >= 8, 'valid email and 8+ character password required');
  need(String(profile.address ?? '').trim(), 'delivery address required');
  need(!db.userByEmail(email.toLowerCase()), 'email already registered');
  const salt = randomBytes(16).toString('hex');
  return issue({ ...newUser(profile), email: email.toLowerCase(), password: `${salt}:${scryptSync(String(password), salt, 32).toString('hex')}` });
}
// Constant-time password check.
export function login({ email, password }) {
  const u = db.userByEmail(String(email).toLowerCase());
  const [salt, hash] = u?.password.split(':') ?? [];
  need(u && timingSafeEqual(Buffer.from(hash, 'hex'), scryptSync(String(password), salt, 32)), 'wrong email or password');
  users.delete(u.tokenHash);
  return issue(u);
}
// Find the user behind a token (memory first, then database).
export function userFor(token) {
  const hash = sha(token);
  if (!users.has(hash)) { const u = db.userByToken(hash); if (u) users.set(hash, u); }
  const found = users.get(hash);
  return found && Date.now() - found.issued < 90 * 86_400_000 ? found : undefined;
}

// Guardrail: diet and allergens. Every listing and cart change goes through it.
const safe = (u, d) => DIETS[u.diet](d) && !d.allergens.some(a => u.allergens.includes(a));
// Straight-line (haversine) distance turned into minutes.
function travel(u, r) {
  const rad = x => x * Math.PI / 180;
  const h = Math.sin(rad(r.lat - u.lat) / 2) ** 2 + Math.cos(rad(u.lat)) * Math.cos(rad(r.lat)) * Math.sin(rad(r.lng - u.lng) / 2) ** 2;
  return Math.ceil(12742 * Math.asin(Math.sqrt(h)) * 3); // 20 km/h
}
// Restaurant descriptions are deliberately never returned: untrusted text cannot reach the model.
const view = (u, d) => ({ dish_id: d.id, name: d.name, restaurant_id: d.restaurant_id, restaurant: restaurants.get(d.restaurant_id).name,
  veg_type: d.veg_type, cuisine: restaurants.get(d.restaurant_id).cuisine, restaurant_rating: restaurants.get(d.restaurant_id).rating,
  price_band: restaurants.get(d.restaurant_id).price_band, open_hours: restaurants.get(d.restaurant_id).open_hours,
  price: d.price, spice_level: d.spice_level, allergens: d.allergens, rating: d.rating,
  eta_minutes: d.prep_minutes + travel(u, restaurants.get(d.restaurant_id)) });
const open = (u, r) => r?.is_open && r.city === u.city;

// Search open restaurants in the user's city, with filters.
export function search(u, { query, cuisine, veg, max_price, min_rating = 0, max_eta, min_spice = 1, max_spice = 5 }) {
  const q = query?.toLowerCase();
  // Restaurant names are searched only when no dish anywhere has the word, so "biryani" returns biryanis alone.
  const byDish = q && [...dishes.values()].some(d => d.name.toLowerCase().includes(q));
  return [...dishes.values()].filter(d => {
    const r = restaurants.get(d.restaurant_id);
    return open(u, r) && safe(u, d) && (!veg || d.veg_type === 'veg') && (!cuisine || r.cuisine.toLowerCase() === cuisine.toLowerCase())
      && (!q || (byDish ? d.name : r.name).toLowerCase().includes(q)) && d.spice_level >= min_spice && d.spice_level <= max_spice
      && d.rating >= min_rating && (max_price === undefined || d.price <= max_price);
  }).map(d => view(u, d)).filter(d => max_eta === undefined || d.eta_minutes <= max_eta)
    .sort((a, b) => b.rating - a.rating || a.price - b.price).slice(0, 20);
}
// Open restaurants in the user's city, without their untrusted descriptions.
export const listRestaurants = u => [...restaurants.values()].filter(r => open(u, r))
  .map(({ id, name, city, cuisine, rating, open_hours, price_band }) => ({ id, name, city, cuisine, rating, open_hours, price_band }));

// Every safe dish from every open restaurant in the user's city (no result cap).
export const catalog = u => [...dishes.values()].filter(d => open(u, restaurants.get(d.restaurant_id)) && safe(u, d)).map(d => view(u, d));

// Every dataset dish name this user may eat, wherever it is sold.
export const safeNames = u => [...new Set([...dishes.values()].filter(d => safe(u, d)).map(d => d.name.replace(/ \(.*\)/, '')))];

// Safe dishes of one open restaurant.
export function menu(u, { restaurant_id }) {
  need(open(u, restaurants.get(restaurant_id)), 'restaurant unavailable');
  return [...dishes.values()].filter(d => d.restaurant_id === restaurant_id && safe(u, d)).map(d => view(u, d));
}
// Set a quantity; blocks unsafe dishes and mixed restaurants.
export function addToCart(u, { dish_id, quantity }) {
  const d = dishes.get(dish_id);
  need(d && open(u, restaurants.get(d.restaurant_id)), 'dish unavailable');
  need(Number.isInteger(quantity) && quantity >= 0 && quantity <= 50, 'quantity must be 0-50');
  if (quantity === 0) u.cart.delete(dish_id);
  else {
    need(safe(u, d), 'blocked: conflicts with your diet or allergens');
    need([...u.cart.keys()].every(id => dishes.get(id).restaurant_id === d.restaurant_id), 'one restaurant per cart');
    u.cart.set(dish_id, quantity);
  }
  u.pending = null; // any edit voids the confirmation
  save(u);
  return viewCart(u);
}
// Cart lines and the bill.
export function viewCart(u) {
  const items = [...u.cart].map(([id, quantity]) => ({ ...view(u, dishes.get(id)), quantity }));
  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const gst = Math.round(subtotal * GST_RATE);
  return { items, total: subtotal, gst, to_pay: subtotal + gst, eta_minutes: Math.max(0, ...items.map(i => i.eta_minutes)) };
}
// Step 1 of ordering: a 5 minute, single use confirmation id.
export function preview(u, { max_total, max_eta }) {
  const cart = viewCart(u);
  need(cart.items.length, 'cart is empty');
  need(max_total === undefined || cart.total <= max_total, `total ${cart.total} exceeds limit ${max_total}`);
  need(max_eta === undefined || cart.eta_minutes <= max_eta, `delivery takes ${cart.eta_minutes} min, over the ${max_eta} min limit`);
  u.pending = { id: randomUUID(), expires: Date.now() + 300_000, high: cart.to_pay > 2000 };
  save(u);
  return { ...cart, confirmation_id: u.pending.id, over_budget: cart.total > u.budget, needs_high_value_approval: u.pending.high,
    next: 'Show this to the user and wait for an explicit yes before place_order.' };
}
// Step 2: order only with a matching, unexpired confirmation.
export function place(u, { confirmation_id, high_value_approved }) {
  const p = u.pending;
  need(p && p.id === confirmation_id && Date.now() < p.expires, 'invalid or expired confirmation_id; call preview_order');
  // Above 2000 the first attempt is always refused, so the user has to be asked again.
  if (p.high && !(p.asked && high_value_approved === true)) {
    p.asked = true;
    save(u);
    need(false, 'total is above 2000: ask for a second yes, then call place_order again with high_value_approved');
  }
  const cart = viewCart(u);
  need(cart.items.every(i => safe(u, dishes.get(i.dish_id))), 'cart conflicts with your diet or allergens');
  need(cart.items.every(i => open(u, restaurants.get(i.restaurant_id))), 'restaurant closed');
  const order = { id: randomUUID(), userId: u.id, total: cart.total, items: cart.items, placedAt: Date.now() };
  db.saveOrder(order);
  u.cart.clear(); u.pending = null;
  save(u);
  return status(order);
}
// Order lifecycle simulator: one stage every 30 seconds.
const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const status = o => ({ order_id: o.id, total: o.total, status: o.cancelled ? 'CANCELLED' : STAGES[Math.min(4, Math.floor((Date.now() - o.placedAt) / 30_000))] });
const own = (u, id) => { const o = db.getOrder(id); need(o?.userId === u.id, 'order not found'); return o; };
export const track = (u, { order_id }) => status(own(u, order_id));
// Cancel only before preparation starts.
export function cancel(u, { order_id }) {
  const o = own(u, order_id);
  need(['PLACED', 'ACCEPTED'].includes(status(o).status), 'too late to cancel');
  o.cancelled = true;
  db.saveOrder(o);
  return status(o);
}
