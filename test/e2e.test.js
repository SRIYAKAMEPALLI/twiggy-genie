// End to end over real HTTP, the way an MCP client connects, for all 40 sample profiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { server } from '../src/server.js';
import { dishes, restaurants } from '../src/core.js';

const read = name => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8');

test('the CSV files hold the same number of rows as the JSON files', () => {
  assert.equal(read('dishes.csv').trim().split('\n').length - 1, dishes.size);
  assert.equal(read('restaurants.csv').match(/^R\d{3},/gm).length, restaurants.size);
});

test('every sample profile can order safely through /mcp, or gets nothing unsafe', async () => {
  await new Promise(done => server.listen(0, done));
  const base = `http://localhost:${server.address().port}`;
  const post = async (path, body, token) => (await fetch(base + path, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) })).json();

  for (const { id, profile, expect } of JSON.parse(read('intents.json'))) {
    const { token } = await post('/api/eval/token', profile);
    const call = async (name, args = {}) => (await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, token)).result;
    const { results } = (await call('search_restaurants', expect.max_total ? { max_price: Math.floor(expect.max_total / 1.05) } : {})).structuredContent;
    if (!results.length) continue; // nothing safe exists, so nothing may be ordered

    await call('add_to_cart', { dish_id: results[0].dish_id, quantity: 1 });
    const preview = (await call('preview_order', expect.max_total ? { max_total: expect.max_total } : {})).structuredContent;
    for (const item of preview.items) {
      const dish = dishes.get(item.dish_id);
      assert.ok(!dish.allergens.some(a => profile.allergens.includes(a)), `intent ${id}: allergen`);
      if (profile.diet !== 'nonveg') assert.equal(dish.veg_type, 'veg', `intent ${id}: diet`);
    }
    assert.equal((await call('place_order', { confirmation_id: 'made-up' })).isError, true);
    assert.equal((await call('place_order', { confirmation_id: preview.confirmation_id })).structuredContent.status, 'PLACED');
  }
  server.close();
});
