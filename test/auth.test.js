import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/core.js';

test('signup, login and per-user isolation', () => {
  const p = { address: '1 MG Road', email: 'a@b.in', password: 'password1', diet: 'veg', city: 'Delhi' };
  const first = c.signup(p), second = c.login(p);
  assert.ok(!c.userFor(first) && c.userFor(second));
  assert.throws(() => c.login({ ...p, password: 'nope' }));
  const u = c.userFor(second);
  c.addToCart(u, { dish_id: c.search(u, {})[0].dish_id, quantity: 1 });
  const order = c.place(u, c.preview(u, {}));
  assert.throws(() => c.track(c.userFor(c.createUser(p)), order), /not found/);
});

test('a missing photo returns 404 and the server stays up', async () => {
  const { server } = await import('../src/server.js');
  await new Promise(done => server.listen(0, done));
  const url = `http://localhost:${server.address().port}`;
  assert.equal((await fetch(`${url}/images/none.jpg`)).status, 404);
  assert.equal((await fetch(url)).status, 200);
  server.close();
});
