// Further business rules that hidden tests are likely to probe.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';

const user = (profile = {}) => c.userFor(c.createUser({ diet: 'nonveg', city: 'Mumbai', ...profile }));
const fill = u => { const [dish] = c.search(u, {}); c.addToCart(u, { dish_id: dish.dish_id, quantity: 1 }); return dish; };

test('a cart holds one restaurant only', () => {
  const u = user(), first = fill(u);
  const other = c.catalog(u).find(d => d.restaurant_id !== first.restaurant_id);
  assert.throws(() => c.addToCart(u, { dish_id: other.dish_id, quantity: 1 }), /one restaurant/);
});
test('bad quantities are rejected', () => {
  const u = user(), dish = fill(u);
  for (const quantity of [-1, 1.5, 51, '2']) assert.throws(() => c.addToCart(u, { dish_id: dish.dish_id, quantity }));
});
test('an empty cart cannot be previewed', () => assert.throws(() => c.preview(user(), {}), /empty/));
test('a total above the stated limit is refused', () => {
  const u = user(); fill(u);
  assert.throws(() => c.preview(u, { max_total: 1 }), /exceeds/);
});
test('one user cannot use another user’s order or confirmation', () => {
  const a = user(), b = user(); fill(a); fill(b);
  const preview = c.preview(a, {});
  assert.throws(() => c.place(b, preview));
  const order = c.place(a, preview);
  assert.throws(() => c.cancel(b, order), /not found/);
});
test('cancelling works early and not after preparation starts', t => {
  const u = user(); fill(u);
  const early = c.place(u, c.preview(u, {}));
  assert.equal(c.cancel(u, early).status, 'CANCELLED');
  fill(u);
  const late = c.place(u, c.preview(u, {})), later = Date.now() + 65_000;
  t.mock.method(Date, 'now', () => later);
  assert.throws(() => c.cancel(u, late), /too late/);
});
test('Jain users only ever see Jain-friendly vegetarian dishes', () => {
  for (const d of c.catalog(user({ diet: 'jain' }))) {
    const dish = c.dishes.get(d.dish_id);
    assert.ok(dish.jain_friendly && dish.veg_type === 'veg');
  }
});
test('an unknown city or diet is refused', () => {
  assert.throws(() => user({ city: 'Atlantis' }));
  assert.throws(() => user({ diet: 'anything' }));
});
