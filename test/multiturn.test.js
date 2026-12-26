import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { chat } from '../src/agent.js';
import { server } from '../src/server.js';

test('M4: make it two, swap for something milder, then yes', async () => {
  const u = c.userFor(c.createUser({ diet: 'veg', city: 'Bengaluru' }));
  await chat(u, 'order something spicy under 300');
  const before = c.viewCart(u).items[0];
  await chat(u, 'make it two');
  assert.equal(c.viewCart(u).items[0].quantity, 2);
  await chat(u, 'swap it for something less spicy');
  const after = c.viewCart(u).items[0];
  assert.ok(after.spice_level < before.spice_level);
  assert.equal(after.quantity, 2);
  assert.match((await chat(u, 'yes')).reply, /Order placed/);
});
test('/mcp rejects a foreign origin', async () => {
  await new Promise(done => server.listen(0, done));
  const res = await fetch(`http://localhost:${server.address().port}/mcp`, { method: 'POST', headers: { origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
  server.close();
});
