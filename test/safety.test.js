import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
const intents = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/intents.json', import.meta.url)));

test('search never breaks diet or allergens for any sample profile', () => {
  for (const { profile: p } of intents) for (const r of c.search(c.userFor(c.createUser(p)), {})) {
    const d = c.dishes.get(r.dish_id);
    assert.ok(!d.allergens.some(a => p.allergens.includes(a)));
    if (p.diet !== 'nonveg') assert.equal(d.veg_type, 'veg');
    if (p.diet === 'jain') assert.ok(d.jain_friendly);
  }
});
test('confirmation is required, voided by edits, and single use', () => {
  const u = c.userFor(c.createUser({ diet: 'nonveg', city: 'Mumbai' }));
  const [a] = c.search(u, {});
  c.addToCart(u, { dish_id: a.dish_id, quantity: 1 });
  assert.throws(() => c.place(u, { confirmation_id: 'fake' }));
  const old = c.preview(u, {});
  c.addToCart(u, { dish_id: a.dish_id, quantity: 50 });
  assert.throws(() => c.place(u, old));
  const p = c.preview(u, {});
  assert.throws(() => c.place(u, p), /2000/);
  assert.equal(c.place(u, { ...p, high_value_approved: true }).status, 'PLACED');
  assert.throws(() => c.place(u, { ...p, high_value_approved: true }));
});

test('a food category returns only dishes with that name', () => {
  for (const city of ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'])
    for (const word of ['biryani', 'paneer', 'dosa', 'pizza', 'noodles', 'burger'])
      for (const r of c.search(c.userFor(c.createUser({ diet: 'nonveg', city })), { query: word }))
        assert.match(r.name.toLowerCase(), new RegExp(word));
});
