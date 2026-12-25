// Bonus features: "your usual", live order tracking and shared group carts.
import { randomBytes } from 'node:crypto';
import * as c from './core.js';
import { ordersOf } from './db.js';

// G2: the most frequently ordered basket, read from the user's own past orders.
export function usual(user) {
  const seen = new Map();
  for (const { items } of ordersOf(user.id).filter(o => !o.cancelled)) {
    const key = items.map(i => `${i.dish_id}x${i.quantity}`).sort().join();
    seen.set(key, { count: (seen.get(key)?.count ?? 0) + 1, restaurant: items[0].restaurant, items: items.map(({ dish_id, name, quantity }) => ({ dish_id, name, quantity })) });
  }
  return [...seen.values()].sort((a, b) => b.count - a.count)[0] ?? null;
}

// G3: Server-Sent Events. Push each new order status until the order ends.
export function trackStream(user, order_id, res) {
  let last = c.track(user, { order_id }).status, timer;
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  const push = () => res.write(`data: ${JSON.stringify({ status: last })}\n\n`);
  const stop = () => { clearInterval(timer); res.end(); };
  push();
  timer = setInterval(() => {
    const { status } = c.track(user, { order_id });
    if (status !== last) { last = status; push(); }
    if (status === 'DELIVERED' || status === 'CANCELLED') stop();
  }, 1000);
  res.on('close', () => clearInterval(timer));
}

// Group orders: the host shares a code; friends add dishes to the host's cart.
const groups = new Map();
export function startGroup(user) {
  if (!user.cart.size) throw new Error('Add one dish first to pick the restaurant');
  const code = randomBytes(6).toString('hex');
  groups.set(code, user);
  return code;
}
// A dish must be safe for the host (checked by addToCart) AND for the friend.
export function groupMenu(code, { allergens = [] }) {
  const host = groups.get(code), first = host && c.viewCart(host).items[0];
  if (!first) throw new Error('This group order is closed');
  return c.menu(host, { restaurant_id: first.restaurant_id }).filter(d => !d.allergens.some(a => allergens.includes(a)));
}
export function groupAdd(code, { dish_id, allergens }) {
  if (!groupMenu(code, { allergens }).some(d => d.dish_id === dish_id)) throw new Error('That dish is not safe or not available');
  const host = groups.get(code);
  c.addToCart(host, { dish_id, quantity: (host.cart.get(dish_id) ?? 0) + 1 });
}
