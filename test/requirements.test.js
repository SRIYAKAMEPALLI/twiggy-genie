import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { server, rpc } from '../src/server.js';

const user = () => c.userFor(c.createUser({ diet: 'nonveg', city: 'Mumbai' }));
const fill = u => c.addToCart(u, { dish_id: c.search(u, {})[0].dish_id, quantity: 1 });

test('M2: lifecycle runs in order and closed restaurants are refused', t => {
  const u = user(); fill(u);
  const order = c.place(u, c.preview(u, {}));
  const start = Date.now();
  for (const [i, stage] of ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'].entries()) {
    t.mock.method(Date, 'now', () => start + i * 30_000 + 1000);
    assert.equal(c.track(u, order).status, stage);
  }
  const shut = [...c.restaurants.values()].find(r => !r.is_open);
  if (shut) assert.throws(() => c.menu(c.userFor(c.createUser({ diet: 'veg', city: shut.city })), { restaurant_id: shut.id }));
});
test('M3: an expired confirmation id cannot place an order', t => {
  const u = user(); fill(u);
  const preview = c.preview(u, {}), later = Date.now() + 301_000;
  t.mock.method(Date, 'now', () => later);
  assert.throws(() => c.place(u, preview), /expired/);
});
test('M4: less spicy search and one question for a vague follow-up', async () => {
  const u = user();
  assert.ok(c.search(u, { query: 'paneer', max_spice: 2 }).every(d => d.spice_level <= 2));
  const { chat } = await import('../src/agent.js');
  assert.match((await chat(u, 'make it two')).reply, /\?$/);
});
test('M5: restaurant descriptions never reach a tool result', () => {
  const u = user();
  const out = JSON.stringify(c.restaurants.size && [...c.restaurants.keys()].map(id => rpc(u, { id: 1, method: 'tools/call', params: { name: 'get_menu', arguments: { restaurant_id: id } } })));
  for (const r of c.restaurants.values()) assert.ok(!out.includes(r.description));
});
test('M2: REST API needs a token and applies filters', async () => {
  await new Promise(done => server.listen(0, done));
  const url = `http://localhost:${server.address().port}/api/dishes?max_price=200&veg=true`;
  assert.equal((await fetch(url)).status, 401);
  const res = await fetch(url, { headers: { authorization: `Bearer ${c.createUser({ diet: 'nonveg', city: 'Mumbai' })}` } });
  assert.ok((await res.json()).results.every(d => d.price <= 200));
  server.close();
});
