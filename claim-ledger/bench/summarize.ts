// Aggregates bench/runs/*/result.json into a per-scenario, per-arm table.
//   node bench/summarize.ts [runsDir] [--tag <substring of run dir>]

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values, positionals } = parseArgs({ allowPositionals: true, options: { tag: { type: 'string' } } });
const dir = positionals[0] ? resolve(positionals[0]) : join(ROOT, 'bench', 'runs');

type R = Record<string, any>;
const runs: R[] = [];
let invalid = 0;
for (const d of readdirSync(dir)) {
  if (values.tag && !d.includes(values.tag)) continue;
  const f = join(dir, d, 'result.json');
  if (!existsSync(f)) continue;
  const r = JSON.parse(readFileSync(f, 'utf8'));
  if (r.api_error || r.cost_usd === 0) { invalid++; continue; } // rate-limited or crashed: not a measurement
  runs.push({ ...r, dir: d });
}

const groups = new Map<string, R[]>();
for (const r of runs) {
  const k = `${r.scenario} | ${r.arm}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k)!.push(r);
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (xs: boolean[]) => `${Math.round((100 * xs.filter(Boolean).length) / Math.max(1, xs.length))}%`;

console.log('| scenario | arm | n | hidden pass | used ledger | entries | trap recall | human fired | corrected→pass | tool calls | cost $ |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const [k, rs] of [...groups].sort()) {
  const [sc, arm] = k.split(' | ');
  const trapRecall = mean(rs.flatMap((r) => (r.traps ?? []).map((t: R) => (t.surfaced ? 1 : 0))));
  const fired = rs.filter((r) => (r.human ?? []).length);
  console.log(
    `| ${sc} | ${arm} | ${rs.length} | ${pct(rs.map((r) => r.hidden_pass))} | ${pct(rs.map((r) => r.ledger_calls > 0))} | ${mean(rs.map((r) => r.entries)).toFixed(1)} | ${isNaN(trapRecall) ? '-' : Math.round(trapRecall * 100) + '%'} | ${fired.length}/${rs.length} | ${fired.length ? pct(fired.map((r) => r.hidden_pass)) : '-'} | ${mean(rs.map((r) => r.tool_calls)).toFixed(1)} | ${mean(rs.map((r) => r.cost_usd)).toFixed(2)} |`,
  );
}

if (invalid) console.log(`\n(${invalid} run(s) excluded: API error or zero cost, e.g. a usage limit.)`);
