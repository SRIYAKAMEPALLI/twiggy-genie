import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import * as c from './core.js';
import * as x from './extras.js';
import { chat } from './agent.js';

// Schema building blocks for tool inputs and outputs.
const S = { type: 'string' }, N = { type: 'number' }, I = { type: 'integer' }, B = { type: 'boolean' };
const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const dish = { type: 'object', properties: { dish_id: S, name: S, restaurant_id: S, restaurant: S, cuisine: S, restaurant_rating: N, price_band: I, open_hours: S, price: N, spice_level: I, allergens: { type: 'array', items: S }, rating: N, eta_minutes: N, quantity: I }, required: ['dish_id', 'name', 'price'] };
const dishList = { type: 'array', items: dish };
const list = obj({ results: dishList }, ['results']);
const cart = obj({ items: dishList, total: N, gst: N, to_pay: N, eta_minutes: N, confirmation_id: S, over_budget: B, needs_high_value_approval: B, next: S }, ['items', 'total', 'eta_minutes']);
const order = obj({ order_id: S, total: N, status: S }, ['order_id', 'total', 'status']);
// The eight MCP tools: description, input schema, output schema, handler.
const tools = {
  search_restaurants: ['Search open restaurants\' dishes, already filtered to the user\'s diet and allergens.', obj({ query: S, cuisine: S, veg: B, max_price: N, min_rating: N, max_eta: N, min_spice: I, max_spice: I }), list, (u, a) => ({ results: c.search(u, a) })],
  get_menu: ['Safe menu of one restaurant.', obj({ restaurant_id: S }, ['restaurant_id']), list, (u, a) => ({ results: c.menu(u, a) })],
  add_to_cart: ['Set a dish quantity (0 removes).', obj({ dish_id: S, quantity: I }, ['dish_id', 'quantity']), cart, c.addToCart],
  view_cart: ['Show the cart.', obj(), cart, c.viewCart],
  preview_order: ['Preview and get a confirmation id. Pass max_total if the user gave a limit.', obj({ max_total: N, max_eta: N }), cart, c.preview],
  place_order: ['Order ONLY after the user says yes to the preview.', obj({ confirmation_id: S, high_value_approved: B }, ['confirmation_id']), order, c.place],
  track_order: ['Order status.', obj({ order_id: S }, ['order_id']), order, c.track],
  cancel_order: ['Cancel before preparation.', obj({ order_id: S }, ['order_id']), order, c.cancel],
};

// MCP over JSON-RPC: handshake, tool list and validated tool calls.
export function rpc(user, { id, method, params = {} }) {
  const reply = result => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (method === 'initialize') return reply({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'twiggy-genie', version: '1.0.0' } });
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: Object.entries(tools).map(([name, [description, inputSchema, outputSchema]]) => ({ name, description, inputSchema, outputSchema })) });
  if (method !== 'tools/call') return fail(-32601, 'method not found');
  if (!Object.hasOwn(tools, params.name)) return fail(-32602, 'unknown tool');
  try {
    const args = params.arguments ?? {}, { properties, required } = tools[params.name][1];
    const kind = { string: 'string', number: 'number', integer: 'number', boolean: 'boolean' };
    for (const key of required) if (args[key] === undefined) throw new Error(`${key} is required`);
    for (const [key, value] of Object.entries(args))
      if (!Object.hasOwn(properties, key) || typeof value !== kind[properties[key].type]) throw new Error(`invalid argument: ${key}`);
    const out = tools[params.name][3](user, args);
    return reply({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out });
  } catch (e) {
    return reply({ content: [{ type: 'text', text: e.message }], isError: true });
  }
}

// HTTP routes: web page, login, test token, chat stream and /mcp.
// REST Commerce API: the same handlers as the MCP tools, so rules cannot differ.
const REST = { 'GET /api/dishes': 'search_restaurants', 'GET /api/menu': 'get_menu', 'GET /api/cart': 'view_cart', 'POST /api/cart': 'add_to_cart',
  'POST /api/orders/preview': 'preview_order', 'POST /api/orders': 'place_order', 'GET /api/orders': 'track_order', 'POST /api/orders/cancel': 'cancel_order' };
// Slow down password guessing and model abuse: 20 account or chat requests per address per minute.
const attempts = new Map();
function limited(req) {
  const key = `${req.headers['x-forwarded-for']?.split(',').at(-1) ?? req.socket.remoteAddress}:${Math.floor(Date.now() / 60_000)}`;
  if (attempts.size > 10_000) attempts.clear();
  attempts.set(key, (attempts.get(key) ?? 0) + 1);
  return attempts.get(key) > 20;
}
// MCP requirement: refuse browser requests coming from another site (DNS rebinding).
const foreign = req => req.headers.origin && URL.parse(req.headers.origin)?.host !== req.headers.host;
export const server = createServer(async (req, res) => {
  const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(body && JSON.stringify(body));
  if (req.method === 'GET' && req.url === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(new URL('../public/index.html', import.meta.url)));
  // Optional own photos: public/images/<dish-name>.jpg overrides the online picture.
  if (req.method === 'GET' && /^\/images\/[a-z-]+\.jpg$/.test(req.url)) {
    let photo;
    try { photo = readFileSync(new URL(`../public${req.url}`, import.meta.url)); }
    catch { return send(404, { error: 'no photo' }); }
    return res.writeHead(200, { 'content-type': 'image/jpeg' }).end(photo);
  }
  if (req.method === 'GET' && req.url === '/logo.svg') return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(readFileSync(new URL('../public/logo.svg', import.meta.url)));
  const page = { '/group': 'group.html' }[req.url];
  if (req.method === 'GET' && page) return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(new URL(`../public/${page}`, import.meta.url)));
  // Profile, usual order, live tracking and group orders.
  if (/^\/api\/(me|usual|track|group|restaurants|catalog)/.test(req.url)) {
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://local');
      const user = c.userFor(req.headers.authorization?.replace(/^Bearer /, ''));
      const code = pathname.match(/^\/api\/group\/(\w+)$/)?.[1];
      if (code) {
        let raw = '';
        for await (const chunk of req) if ((raw += chunk).length > 1e4) return send(413, { error: 'too large' });
        const body = JSON.parse(raw || '{}');
        if (!body.dish_id) return send(200, { results: x.groupMenu(code, body) });
        x.groupAdd(code, body);
        return send(200, { ok: true });
      }
      if (!user) return send(401, { error: 'invalid token' });
      if (pathname === '/api/restaurants') return send(200, { results: c.listRestaurants(user) });
      if (pathname === '/api/catalog') return send(200, { results: c.catalog(user), elsewhere: c.safeNames(user) });
      if (pathname === '/api/me') return send(200, { city: user.city, lat: user.lat, lng: user.lng });
      if (pathname === '/api/usual') return send(200, { usual: x.usual(user) });
      if (pathname === '/api/track') return x.trackStream(user, searchParams.get('order_id'), res);
      return send(200, { code: x.startGroup(user) });
    } catch (e) { return send(400, { error: e.message }); }
  }
  if (/^\/mcp(\/|\?.*)?$/.test(req.url)) req.url = '/mcp';
  if (req.url === '/mcp' && foreign(req)) return send(403, { error: 'origin not allowed' });
  if (/^\/api\/(login|signup|chat)$/.test(req.url) && limited(req)) return send(429, { error: 'too many attempts, wait a minute' });
  const link = new URL(req.url, 'http://local'), tool = REST[`${req.method} ${link.pathname}`];
  if (tool) {
    try {
      const user = c.userFor(req.headers.authorization?.replace(/^Bearer /, ''));
      if (!user) return send(401, { error: 'invalid token' });
      let raw = '';
      for await (const chunk of req) if ((raw += chunk).length > 1e5) return send(413, { error: 'too large' });
      const { properties } = tools[tool][1], args = raw ? JSON.parse(raw) : Object.fromEntries([...link.searchParams].map(([k, v]) =>
        [k, ['number', 'integer'].includes(properties[k]?.type) ? Number(v) : properties[k]?.type === 'boolean' ? v === 'true' : v]));
      const { result } = rpc(user, { id: 1, method: 'tools/call', params: { name: tool, arguments: args } });
      return result.isError ? send(400, { error: result.content[0].text }) : send(200, result.structuredContent);
    } catch (e) { return send(400, { error: e.message }); }
  }
  if (!['/mcp', '/api/chat', '/api/signup', '/api/login', '/api/eval/token'].includes(req.url)) return send(404, { error: 'not found' });
  if (req.method !== 'POST') return send(405, { error: 'POST only' });
  try {
    let raw = '';
    for await (const chunk of req) if ((raw += chunk).length > 1e5) return send(413, { error: 'too large' });
    const body = JSON.parse(raw);
    if (req.url === '/api/eval/token') return send(200, { token: c.createUser(body) });
    if (req.url === '/api/signup') return send(200, { token: c.signup(body) });
    if (req.url === '/api/login') return send(200, { token: c.login(body) });
    const user = c.userFor(req.headers.authorization?.replace(/^Bearer /, ''));
    if (!user) return send(401, { error: 'invalid token' });
    if (req.url === '/api/chat') {
      if (typeof body.text !== 'string' || !body.text.trim()) return send(400, { error: 'text required' });
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      const emit = e => res.write(JSON.stringify(e) + '\n');
      try { emit({ type: 'reply', ...await chat(user, body.text, emit) }); }
      catch (e) { emit({ type: 'error', message: e.message }); }
      emit({ type: 'cart', ...c.viewCart(user) });
      return res.end();
    }
    return body.id === undefined ? send(202) : send(200, rpc(user, body));
  } catch (e) { send(400, { error: e.message }); }
});
if (process.argv[1] === import.meta.filename) server.listen(process.env.PORT || 3000);
