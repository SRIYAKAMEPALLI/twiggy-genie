import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { chat } from '../src/agent.js';

test('agent cannot order without a yes, and needs two above 2000', async () => {
  const u = c.userFor(c.createUser({ diet: 'nonveg', city: 'Mumbai' }));
  c.addToCart(u, { dish_id: c.search(u, {})[0].dish_id, quantity: 50 });
  const { confirmation_id } = c.preview(u, {});
  const eager = () => { let n = 0; return async () => ({ tokens: 0, message: n++ ? { role: 'assistant', content: 'ok?' }
    : { role: 'assistant', tool_calls: [{ id: 'x', function: { name: 'place_order', arguments: JSON.stringify({ confirmation_id, high_value_approved: true }) } }] } }); };
  const say = async text => { const seen = []; await chat(u, text, e => seen.push(e.result), eager()); return seen[0]; };
  assert.match(await say('order it'), /say yes/);
  assert.match(await say('yes'), /second yes/);
  assert.match(await say('yes'), /PLACED/);
});

test('an allergy said in chat is enforced', async () => {
  const u = c.userFor(c.createUser({ diet: 'veg', city: 'Pune' }));
  await chat(u, 'no peanuts please, I have a soy allergy', () => {}, async () => ({ tokens: 0, message: { role: 'assistant', content: 'ok' } }));
  assert.deepEqual([...u.allergens].sort(), ['peanut', 'soy']);
});
