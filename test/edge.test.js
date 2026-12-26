import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { quickSearch } from '../src/quick.js';

test('profile spellings are normalised and stay enforced', () => {
  const u = c.userFor(c.createUser({ diet: 'VEG', allergens: ['Peanuts', 'tree nut', 'Milk'], city: 'bangalore', budget: '500' }));
  assert.deepEqual(u.allergens, ['peanut', 'tree_nut', 'dairy']);
  assert.ok(c.catalog(u).every(d => !d.allergens.some(a => u.allergens.includes(a))));
  const unsafe = [...c.dishes.values()].find(d => d.allergens.includes('peanut'));
  assert.throws(() => c.addToCart(u, { dish_id: unsafe.id, quantity: 1 }));
});
test('budget traps: commas, currency words and zero', () => {
  const u = c.userFor(c.createUser({ diet: 'nonveg', city: 'Mumbai' }));
  assert.equal(quickSearch(u, 'something under ₹1,000').maxPrice, 1000);
  assert.equal(quickSearch(u, 'spicy food less than Rs 250').maxPrice, 250);
  assert.equal(c.search(u, { max_price: 0 }).length, 0);
});
