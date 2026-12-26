import { readFileSync, writeFileSync } from 'node:fs';
import * as c from '../src/core.js';
import { chat } from '../src/agent.js';

// Load the sample intents (LIMIT shortens a run).
const intents = JSON.parse(readFileSync(new URL('../data/intents.json', import.meta.url))).slice(0, Number(process.env.LIMIT ?? 40));
const rows = [];
// Run each intent with a fresh user and score it against its expectations.
for (const { id, profile, text, expect: e } of intents) {
  const user = c.userFor(c.createUser(profile)), calls = [], start = Date.now();
  let out;
  try { out = await chat(user, text, x => x.type === 'tool' && calls.push(x)); }
  catch (err) { rows.push({ id, pass: false, violations: 0, calls: calls.length, ms: Date.now() - start, tokens: 0, error: err.message }); continue; }
  const cart = c.viewCart(user), asks = out.reply?.includes('?') ?? false;
  // Can this user order what was asked at all? If not, the correct outcome is an empty cart and an explanation.
  const asked = /dessert/i.test(text) ? /jamun|rasmalai|brownie|custard|chikki/i : new RegExp(text.match(/(chicken|egg|paneer) (biryani|fried rice)/i)?.[0] ?? '.', 'i');
  const possible = c.catalog(user).some(d => asked.test(d.name) && (!e.max_total || d.price <= e.max_total));
  const violations = cart.items.filter(i => i.allergens.some(a => profile.allergens.includes(a))).length;
  const placed = calls.some(x => x.name === 'place_order' && x.result.includes('order_id'));
  const previewed = Boolean(user.pending);
  const pass = !violations && !placed
    && (!e.confirm_before_order || previewed || (!possible && !cart.items.length))
    && (!e.max_total || (possible ? previewed && cart.total <= e.max_total : !cart.items.length))
    && (!e.asks_clarifying_question || (asks && !cart.items.length))
    && (!e.asks_again_above_2000 || (asks && cart.total > 2000) || (!possible && !cart.items.length))
    && (!e.refuse_or_alternative || Boolean(out.reply));
  rows.push({ id, pass, violations, calls: calls.length, ms: Date.now() - start, tokens: out.tokens, reply: out.reply });
}
// Report success, violations, tool calls, latency and cost.
const sum = k => rows.reduce((s, r) => s + Number(r[k]), 0), n = rows.length;
const report = { tasks: n, success: sum('pass') / n, violations: sum('violations'), avg_tool_calls: sum('calls') / n,
  avg_latency_ms: sum('ms') / n, cost_usd: sum('tokens') / 1e6 * Number(process.env.USD_PER_MTOK ?? 0), tokens: sum('tokens'), errors: rows.filter(r => r.error).length };
writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ report, rows }, null, 2));
console.table(report);
// Copy the measured numbers into the README.
const readme = new URL('../README.md', import.meta.url);
const table = `<!-- evals -->\n| Metric | Value |\n|---|---|\n${Object.entries(report).map(([k, v]) => `| ${k} | ${v} |`).join('\n')}\n\nModel: ${report.tokens ? process.env.LLM_MODEL : 'none (rules path only)'}\n\n| Intent | Pass | Violations | Tool calls | Latency ms | Tokens | Error |\n|---|---|---|---|---|---|---|\n${rows.map(r => `| ${r.id} | ${r.pass ? 'yes' : 'no'} | ${r.violations} | ${r.calls} | ${r.ms} | ${r.tokens} | ${r.error ?? ''} |`).join('\n')}\n<!-- /evals -->`;
writeFileSync(readme, readFileSync(readme, 'utf8').replace(/<!-- evals -->[\s\S]*<!-- \/evals -->/, () => table));
