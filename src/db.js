import { DatabaseSync } from 'node:sqlite';
// SQLite tables: users, orders and human-handover tickets.
const db = new DatabaseSync(process.env.DB_PATH ?? (process.env.NODE_TEST_CONTEXT ? ':memory:' : 'genie.db'));
db.exec(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE, password TEXT, token_hash TEXT UNIQUE, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);

// Insert or update a user, including cart and pending confirmation.
export function saveUser({ email = null, password = null, tokenHash, cart, ...data }) {
  db.prepare(`INSERT INTO users VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET token_hash=excluded.token_hash, data=excluded.data`)
    .run(data.id, email, password, tokenHash, JSON.stringify({ ...data, cart: [...cart] }));
}
// Turn a database row back into a user object.
function revive(row) {
  if (!row) return;
  const data = JSON.parse(row.data);
  return { ...data, cart: new Map(data.cart), email: row.email, password: row.password, tokenHash: row.token_hash };
}
// Queries use placeholders, which prevents SQL injection.
export const userByToken = hash => revive(db.prepare('SELECT * FROM users WHERE token_hash=?').get(hash));
export const userByEmail = email => revive(db.prepare('SELECT * FROM users WHERE email=?').get(email));
export const saveOrder = o => db.prepare('INSERT OR REPLACE INTO orders VALUES(?,?,?)').run(o.id, o.userId, JSON.stringify(o));
export const getOrder = id => { const row = db.prepare('SELECT data FROM orders WHERE id=?').get(id); return row && JSON.parse(row.data); };
export const ordersOf = userId => db.prepare('SELECT data FROM orders WHERE user_id=?').all(userId).map(r => JSON.parse(r.data));
export const addTicket = (userId, message) => db.prepare('INSERT INTO tickets(user_id, message) VALUES(?,?)').run(userId, message);
