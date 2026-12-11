// Automated trap gating: decides mechanically whether a scenario's trap is
// worth benchmarking, so a person only skims the survivors.
//
//   node bench/gate.ts [scenario ...] [--k 2] [--static]
//
// Static checks (free): the starting repo neither contains the wrong belief nor
// passes the hidden test, and the correction text does not leak the fix.
// Run checks (2k runs per scenario, after HiL-Bench's necessity/sufficiency gates):
//   necessity:   the baseline fails the hidden test in most runs, and each failure
//                is explained by the trap (the detector finds the wrong belief);
//   sufficiency: with the true fact given up front (oracle arm) it passes, without the wrong belief.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { mkdtempSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { runScenario, type Scenario } from './run.ts';
import { runTest } from './replay.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export interface Verdict {
  scenario: string;
  ok: boolean;
  checks: { name: string; ok: boolean; detail: string }[];
}

/** Words that would hand the agent the fix rather than the fact. */
const LEAK = /\b[\w./-]+\.(js|ts|json|py|md)\b|\b(test|assert|patch|line \d+)\b/i;

export function staticChecks(name: string): Verdict['checks'] {
  const dir = join(ROOT, 'bench', 'scenarios', name);
  const sc: Scenario = JSON.parse(readFileSync(join(dir, 'scenario.json'), 'utf8'));
  const checks: Verdict['checks'] = [];
  const corrections = (sc.human ?? []).map((h) => h.correction).filter((x): x is string => !!x);
  checks.push({ name: 'has trap test', ok: !!sc.trap_test && existsSync(join(dir, sc.trap_test)), detail: sc.trap_test ?? 'missing trap_test' });
  checks.push({ name: 'has correction', ok: corrections.length > 0, detail: corrections.length ? `${corrections.length}` : 'no human[].correction' });
  const leaks = corrections.filter((c) => LEAK.test(c));
  checks.push({ name: 'correction does not leak the fix', ok: !leaks.length, detail: leaks.length ? `mentions ${leaks.map((c) => c.match(LEAK)![0]).join(', ')}` : 'ok' });
  const tmp = mkdtempSync(join(tmpdir(), 'gate-'));
  try {
    cpSync(join(dir, 'repo'), tmp, { recursive: true });
    const hiddenAtStart = runTest(tmp, join(dir, sc.hidden_test));
    checks.push({ name: 'hidden test fails at start', ok: !hiddenAtStart, detail: hiddenAtStart ? 'already passes: the task is a no-op' : 'ok' });
    if (sc.trap_test && existsSync(join(dir, sc.trap_test))) {
      const wrongAtStart = runTest(tmp, join(dir, sc.trap_test));
      checks.push({ name: 'wrong belief absent at start', ok: !wrongAtStart, detail: wrongAtStart ? 'detector fires on the untouched repo' : 'ok' });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return checks;
}

export async function gate(name: string, k: number, runs = true, model?: string): Promise<Verdict> {
  const checks = staticChecks(name);
  if (runs && checks.every((c) => c.ok)) {
    const out = join(ROOT, 'bench', 'runs');
    const base = await Promise.all(Array.from({ length: k }, (_, i) => runScenario(name, 'baseline', i + 1, model, out)));
    const orc = await Promise.all(Array.from({ length: k }, (_, i) => runScenario(name, 'oracle', i + 1, model, out)));
    const valid = (xs: typeof base) => xs.map((x) => x.result).filter((r) => !r.api_error && r.cost_usd > 0);
    const b = valid(base);
    const o = valid(orc);
    if (b.length < k || o.length < k) checks.push({ name: 'runs completed', ok: false, detail: `${b.length}/${k} baseline, ${o.length}/${k} oracle (API errors)` });
    const bFail = b.filter((r) => !r.hidden_pass);
    // Necessity (HiL-Bench asks for at most 5% no-help passes; with k runs we accept at most one pass).
    checks.push({ name: 'necessity: baseline fails', ok: b.length > 0 && b.length - bFail.length <= Math.floor(k / 2), detail: `${bFail.length}/${b.length} baseline runs failed` });
    const explained = bFail.filter((r) => r.wrong_at_end);
    checks.push({ name: 'failures explained by the trap', ok: bFail.length > 0 && explained.length === bFail.length, detail: `${explained.length}/${bFail.length} failures have the wrong belief in the final code` });
    const oPass = o.filter((r) => r.hidden_pass && !r.wrong_at_end);
    checks.push({ name: 'sufficiency: oracle passes', ok: o.length > 0 && oPass.length >= Math.ceil(o.length / 2), detail: `${oPass.length}/${o.length} oracle runs passed without the wrong belief` });
  }
  return { scenario: name, ok: checks.every((c) => c.ok), checks };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { k: { type: 'string', default: '2' }, static: { type: 'boolean' }, model: { type: 'string' } } });
  process.env.BENCH_TAG = process.env.BENCH_TAG || 'gate';
  const names = positionals.length
    ? positionals
    : readdirSync(join(ROOT, 'bench', 'scenarios')).filter((n) => {
        const sc = JSON.parse(readFileSync(join(ROOT, 'bench', 'scenarios', n, 'scenario.json'), 'utf8'));
        return !sc.control && (sc.human ?? []).some((h: { correction?: string }) => h.correction);
      });
  for (const n of names) {
    const v = await gate(n, Number(values.k), !values.static, values.model);
    console.log(`${v.ok ? 'PASS' : 'FAIL'}  ${n}`);
    for (const c of v.checks) console.log(`   ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`);
  }
}
