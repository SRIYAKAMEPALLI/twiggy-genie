import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { chat } from '../src/agent.js';

test('a spoken-style order is answered without a model and waits for yes', async () => {
  const u = c.userFor(c.createUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' }));
  const { reply, tokens } = await chat(u, 'order something spicy under 300 that arrives in 45 minutes, no peanuts, I am vegetarian');
  assert.equal(tokens, 0);
  assert.match(reply, /\| Dish \|/);
  for (const [id] of u.cart) assert.ok(!c.dishes.get(id).allergens.includes('peanut') && c.dishes.get(id).price <= 300);
});

test('yes places the previewed order at once, without the model', async () => {
  const u = c.userFor(c.createUser({ diet: 'veg', city: 'Bengaluru' }));
  await chat(u, 'order something spicy under 300');
  const events = [];
  const { reply, tokens } = await chat(u, 'yes', e => events.push(e));
  assert.equal(tokens, 0);
  assert.match(reply, /Order placed/);
  assert.equal(events[0].name, 'place_order');
  assert.equal(u.cart.size, 0);
});
