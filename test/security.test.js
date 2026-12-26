import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';
import { server, rpc } from '../src/server.js';

test('a token stops working after 90 days', t => {
  const token = c.createUser({ diet: 'veg', city: 'Delhi' });
  assert.ok(c.userFor(token));
  const later = Date.now() + 91 * 86_400_000;
  t.mock.method(Date, 'now', () => later);
  assert.equal(c.userFor(token), undefined);
});
test('repeated login attempts are rate limited', async () => {
  await new Promise(done => server.listen(0, done));
  const url = `http://localhost:${server.address().port}/api/login`;
  const codes = [];
  for (let i = 0; i < 45; i++) codes.push((await fetch(url, { method: 'POST', body: '{"email":"x@y.in","password":"wrongpass"}' })).status);
  assert.ok(codes.includes(429));
  server.close();
});
test('MCP handshake lists exactly the eight required tools with schemas', () => {
  const u = c.userFor(c.createUser({ diet: 'veg', city: 'Delhi' }));
  assert.equal(rpc(u, { id: 1, method: 'initialize' }).result.serverInfo.name, 'twiggy-genie');
  const { tools } = rpc(u, { id: 2, method: 'tools/list' }).result;
  assert.deepEqual(tools.map(x => x.name), ['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'place_order', 'track_order', 'cancel_order']);
  assert.ok(tools.every(x => x.inputSchema && x.outputSchema));
});
