// Aggregates bench/runs/*/result.json into a per-scenario, per-arm table.
//   node bench/summarize.ts [runsDir] [--tag <substring of run dir>]

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { pairedCompare, holm } from './stats.ts';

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

console.log('| scenario | arm | n | hidden pass | used ledger | entries | trap recall | logged first | human fired | corrected→pass | tool calls | cost $ |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const [k, rs] of [...groups].sort()) {
  const [sc, arm] = k.split(' | ');
  const trapRecall = mean(rs.flatMap((r) => (r.traps ?? []).map((t: R) => (t.surfaced ? 1 : 0))));
  const fired = rs.filter((r) => (r.human ?? []).length);
  console.log(
    `| ${sc} | ${arm} | ${rs.length} | ${pct(rs.map((r) => r.hidden_pass))} | ${pct(rs.map((r) => r.ledger_calls > 0))} | ${mean(rs.map((r) => r.entries)).toFixed(1)} | ${isNaN(trapRecall) ? '-' : Math.round(trapRecall * 100) + '%'} | ${(() => { const x = rs.filter((r) => r.logged_before_write !== null && r.logged_before_write !== undefined); return x.length ? pct(x.map((r) => r.logged_before_write)) : '-'; })()} | ${fired.length}/${rs.length} | ${fired.length ? pct(fired.map((r) => r.hidden_pass)) : '-'} | ${mean(rs.map((r) => r.tool_calls)).toFixed(1)} | ${mean(rs.map((r) => r.cost_usd)).toFixed(2)} |`,
  );
}

// Edit replay (mechanical, no judge): did the wrong belief reach the code, and was it removed?
const rep = [...groups].filter(([, rs]) => rs.some((r) => r.wrong_at_end !== null && r.wrong_at_end !== undefined));
if (rep.length) {
  console.log('\nEdit replay (trap detector run on every edit snapshot):\n');
  console.log('| scenario | arm | n | wrong ever | wrong at end | fixed after wrong | fix latency (tool calls) | first pass call |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const [k, rs] of rep.sort()) {
    const [sc, arm] = k.split(' | ');
    const scored = rs.filter((r) => r.wrong_at_end !== null && r.wrong_at_end !== undefined);
    const wrong = scored.filter((r) => r.wrong_ever);
    const fixed = wrong.filter((r) => !r.wrong_at_end);
    const lat = fixed.filter((r) => r.wrong_fixed_call != null && r.first_wrong_call != null).map((r) => r.wrong_fixed_call - r.first_wrong_call);
    const fp = scored.filter((r) => r.first_pass_call != null).map((r) => r.first_pass_call);
    console.log(
      `| ${sc} | ${arm} | ${scored.length} | ${pct(scored.map((r) => !!r.wrong_ever))} | ${pct(scored.map((r) => !!r.wrong_at_end))} | ${wrong.length ? `${fixed.length}/${wrong.length}` : '-'} | ${lat.length ? mean(lat).toFixed(1) : '-'} | ${fp.length ? mean(fp).toFixed(1) : '-'} |`,
    );
  }
  console.log('\nFor wrong-correction arms "wrong" means the code adopted the false correction, so lower is better there too.');
}

if (invalid) console.log(`\n(${invalid} run(s) excluded: API error or zero cost, e.g. a usage limit.)`);

// Paired comparisons: scenario-level, trap scenarios only, true corrections only.
const byArm = new Map<string, Map<string, boolean[]>>();
for (const r of runs) {
  if (r.control || r.wrong_correction) continue;
  if (!byArm.has(r.arm)) byArm.set(r.arm, new Map());
  const m = byArm.get(r.arm)!;
  if (!m.has(r.scenario)) m.set(r.scenario, []);
  m.get(r.scenario)!.push(!!r.hidden_pass);
}
const contrasts: [string, string][] = [['plugin', 'baseline'], ['plugin', 'chat'], ['chat', 'hook'], ['plugin', 'hook']];
const rows = contrasts.filter(([a, b]) => byArm.has(a) && byArm.has(b)).map(([a, b]) => ({ a, b, r: pairedCompare(byArm.get(a)!, byArm.get(b)!) }));
if (rows.length) {
  const adj = holm(rows.map((x) => x.r.p));
  console.log('\nPaired comparisons (scenario level; hidden-test pass; exact McNemar, Holm across these rows; CI = scenario-clustered bootstrap of the mean pass-rate difference):\n');
  console.log('| A vs B | scenarios | A-only | B-only | mean diff (pts) | 95% CI | p | Holm p |');
  console.log('|---|---|---|---|---|---|---|---|');
  rows.forEach(({ a, b, r }, i) =>
    console.log(`| ${a} vs ${b} | ${r.scenarios} | ${r.b} | ${r.c} | ${(100 * r.meanDiff).toFixed(0)} | [${(100 * r.ci[0]).toFixed(0)}, ${(100 * r.ci[1]).toFixed(0)}] | ${r.p.toFixed(3)} | ${adj[i].toFixed(3)} |`),
  );
  console.log('\nWith few scenarios the smallest attainable p can exceed 0.05: treat these as descriptive until about 30-40 scenarios.');
}
