// Edit replay: re-runs a scenario's trap detector and hidden test on every
// snapshot of the agent's work tree, to see whether (and for how long) the
// wrong belief was in the code. Mechanical: no judge, no labels.

import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** Runs one node:test file inside `repo`. True when it passes; a crash, missing export or timeout is false. */
export function runTest(repoIn: string, testFile: string): boolean {
  const repo = resolve(repoIn); // node runs with cwd = repo, so every path must be absolute
  const dest = join(repo, 'test', `__${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.test.js`);
  mkdirSync(join(repo, 'test'), { recursive: true });
  cpSync(resolve(testFile), dest);
  try {
    // Strip NODE_TEST_CONTEXT: under a parent `node --test`, a child runner would report to the parent and exit 0.
    const { NODE_TEST_CONTEXT: _ignored, ...env } = process.env;
    // TZ fixed so time-zone traps score the same on any machine.
    const r = spawnSync('node', ['--test', dest], { cwd: repo, env: { ...env, TZ: 'UTC' }, timeout: 20_000, stdio: 'ignore' });
    return r.status === 0;
  } finally {
    rmSync(dest, { force: true });
  }
}

export interface Snapshot {
  sha: string;
  tool: string | null;
  id: string | null;
}

export function snapshots(gitDir: string): Snapshot[] {
  if (!existsSync(gitDir)) return [];
  let out = '';
  try {
    out = execFileSync('git', [`--git-dir=${gitDir}`, 'log', '--reverse', '--format=%H %s'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  } catch {
    return [];
  }
  return out
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(' ');
      let meta: { tool?: string; id?: string } = {};
      try { meta = JSON.parse(l.slice(i + 1)); } catch { /* the initial commit */ }
      return { sha: l.slice(0, i), tool: meta.tool ?? null, id: meta.id ?? null };
    });
}

export interface ReplayStep {
  /** Tool-call index (1-based) after which this snapshot was taken; 0 = the starting state. */
  call: number;
  tool: string | null;
  wrong: boolean | null;
  pass: boolean;
}

export interface ReplayResult {
  steps: ReplayStep[];
  wrong_ever: boolean | null;
  first_wrong_call: number | null;
  /** First call after the wrong belief appeared at which it was gone again. */
  wrong_fixed_call: number | null;
  wrong_at_end: boolean | null;
  first_pass_call: number | null;
}

export function replay(gitDir: string, hiddenTest: string, trapTest: string | null, idIndex: Map<string, number>): ReplayResult {
  const steps: ReplayStep[] = [];
  for (const s of snapshots(gitDir)) {
    const dir = mkdtempSync(join(tmpdir(), 'replay-'));
    try {
      execFileSync('git', [`--git-dir=${gitDir}`, `--work-tree=${dir}`, 'checkout', '-f', s.sha, '--', '.'], { stdio: 'ignore' });
      steps.push({
        call: s.id ? idIndex.get(s.id) ?? -1 : 0,
        tool: s.tool,
        wrong: trapTest ? runTest(dir, trapTest) : null,
        pass: runTest(dir, hiddenTest),
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const firstWrong = steps.find((s) => s.wrong);
  const fixed = firstWrong ? steps.find((s) => s.call > firstWrong.call && s.wrong === false) : undefined;
  const last = steps[steps.length - 1];
  return {
    steps,
    wrong_ever: trapTest ? !!firstWrong : null,
    first_wrong_call: firstWrong?.call ?? null,
    wrong_fixed_call: fixed && !(last?.wrong) ? fixed.call : null,
    wrong_at_end: trapTest && last ? !!last.wrong : null,
    first_pass_call: steps.find((s) => s.pass)?.call ?? null,
  };
}
