import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import * as x from '../src/extras.js';
import { llm } from '../src/agent.js';

test('G2 and group orders respect past orders and allergies', () => {
  const u = c.userFor(c.createUser({ diet: 'nonveg', city: 'Mumbai' }));
  c.addToCart(u, { dish_id: c.search(u, {})[0].dish_id, quantity: 1 });
  const code = x.startGroup(u);
  assert.ok(x.groupMenu(code, { allergens: ['dairy'] }).every(d => !d.allergens.includes('dairy')));
  c.place(u, c.preview(u, {}));
  assert.ok(x.usual(u).restaurant);
});
test('G1: streamed text and tool calls are rebuilt', async t => {
  process.env.LLM_API_KEY ||= 'test'; process.env.LLM_MODEL ||= 'test';
  const events = [{ content: 'Hi' }, { tool_calls: [{ index: 0, id: 'a', function: { name: 'view_cart', arguments: '{}' } }] }];
  t.mock.method(globalThis, 'fetch', async () => new Response(events.map(delta => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`).join('')));
  const words = [], { message } = await llm([], [], w => words.push(w));
  assert.deepEqual(words, ['Hi']);
  assert.equal(message.tool_calls[0].function.name, 'view_cart');
});
