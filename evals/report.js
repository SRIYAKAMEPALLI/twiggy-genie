// Writes the saved eval run (evals/results.json) into the README without calling the model again.
import { readFileSync, writeFileSync } from 'node:fs';

const { report, rows } = JSON.parse(readFileSync(new URL('./results.json', import.meta.url)));
const readme = new URL('../README.md', import.meta.url);
const table = ['<!-- evals -->', `Intents run: ${report.tasks}`, '', '| Metric | Value |', '|---|---|',
  ...Object.entries(report).map(([name, value]) => `| ${name} | ${value} |`), '',
  '| Intent | Pass | Violations | Tool calls | Latency ms | Tokens | Error |', '|---|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.id} | ${r.pass ? 'yes' : 'no'} | ${r.violations} | ${r.calls} | ${r.ms} | ${r.tokens} | ${r.error ?? ''} |`),
  '<!-- /evals -->'].join('\n');
writeFileSync(readme, readFileSync(readme, 'utf8').replace(/<!-- evals -->[\s\S]*<!-- \/evals -->/, () => table));
console.log(`README updated with ${report.tasks} intents`);
