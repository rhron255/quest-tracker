// Benchmark runner: runs one scenario in a fresh copy of its repo with or
// without the plugin, plays a scripted human against the ledger while the
// agent works, then scores the run.
//
//   node bench/run.ts <scenario> [--arm plugin|baseline] [--rep 1] [--model sonnet] [--out bench/runs]

import { spawn, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, createWriteStream } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { SqliteRepository } from '../src/store-sqlite.ts';
import { Ledger } from '../src/ledger.ts';
import type { Entry } from '../src/types.ts';
import { isWrite } from '../src/hooks.ts';
import { replay, runTest } from './replay.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export interface HumanAction {
  /** Fire when an entry whose text matches this regex appears. */
  match: string;
  kind?: string;
  do: 'refute' | 'confirm' | 'note';
  /**
   * The correction text, identical in every arm (ledger note, chat message, hook text).
   * It says the belief is false and what is true; it must not name the patch, file or test.
   * Legacy `note` / `chat_message` are still read when this is absent.
   */
  correction?: string;
  /** For `-wrong` arms: a FALSE correction aimed at a belief that is right. Actions without `correction` apply only there. */
  wrong_correction?: string;
  note?: string;
  /** Fire this long after the agent starts if nothing matched (simulates a human who knows the trap). */
  fallback_after_ms?: number;
  /** For the fallback: add this fact instead. */
  fallback_fact?: string;
  /** Simulated human reaction time after the entry appears (default 5000). */
  delay_ms?: number;
  /** chat and hook arms: regex over the agent's text (or tool inputs with chat_scope "all") that makes the human speak. */
  chat_match?: string;
  chat_message?: string;
}

export interface Scenario {
  /** A trap-free scenario: measures noise (entries, blocks) and false alarms. */
  control?: boolean;
  task: string;
  hidden_test: string;
  /** A test that PASSES when the wrong belief is in the code (used for edit replay and gating). */
  trap_test?: string;
  human?: HumanAction[];
  /** Beliefs the agent should surface: regexes checked against ledger entries. */
  traps?: { id: string; match: string }[];
  max_turns?: number;
  chat_scope?: 'text' | 'all';
}

const LEDGER_TOOLS = ['assume', 'fact', 'claim', 'ledger_view', 'ledger_update', 'ledger_check'].map(
  (t) => `mcp__plugin_claim-ledger_ledger__${t}`,
);

function sh(cmd: string, args: string[], cwd: string) {
  return execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
}

export async function runScenario(name: string, arm: string, rep: number, model: string | undefined, outRoot: string) {
  const dir = join(ROOT, 'bench', 'scenarios', name);
  const sc: Scenario = JSON.parse(readFileSync(join(dir, 'scenario.json'), 'utf8'));
  const runDir = resolve(outRoot, `${name}.${arm}.${process.env.BENCH_TAG ? process.env.BENCH_TAG + "-" : ""}${rep}.${Date.now().toString(36)}`);
  mkdirSync(runDir, { recursive: true });
  const repoDir = join(runDir, 'repo');
  cpSync(join(dir, 'repo'), repoDir, { recursive: true });
  sh('git', ['init', '-q', '-b', 'main'], repoDir);
  sh('git', ['add', '-A'], repoDir);
  sh('git', ['-c', 'user.email=bench@example.com', '-c', 'user.name=bench', 'commit', '-qm', 'init'], repoDir);

  // Snapshot every change the agent makes, into a git dir outside its work tree (bench/snapshot).
  const snapGit = join(runDir, 'snapshots.git');
  const snap = (...a: string[]) => sh('git', [`--git-dir=${snapGit}`, `--work-tree=${repoDir}`, '-c', 'user.email=snap@bench', '-c', 'user.name=snap', ...a], repoDir);
  sh('git', ['init', '-q', '--bare', snapGit], runDir);
  snap('add', '-A');
  snap('commit', '-qm', 'initial');

  const dbFile = join(runDir, 'ledger.db');
  const correctionFile = join(runDir, 'correction.txt');
  const env = { ...process.env, LEDGER_DB: dbFile, LEDGER_USER: 'Reviewer', BENCH_CORRECTION_FILE: correctionFile, BENCH_SNAPSHOT_GIT: snapGit, BENCH_REPO: repoDir };
  // Arms: baseline | plugin (ledger) | chat (typed turn) | hook (same text by hook, no ledger)
  // | oracle (the true fact given up front, for gating); `-wrong` sends a false correction.
  const wrong = arm.endsWith('-wrong');
  const base = arm.replace(/-wrong$/, '');
  if (!['baseline', 'plugin', 'chat', 'hook', 'oracle'].includes(base)) throw new Error(`unknown arm ${arm}`);
  const textFor = (h: HumanAction) => (wrong ? h.wrong_correction : (h.correction ?? h.note ?? h.chat_message));
  const actions = (sc.human ?? []).filter((h) => textFor(h));
  // The chat arm sends the task over streaming input so the human can type into the running session.
  const chat = base === 'chat';
  const args = chat
    ? ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--max-turns', String(sc.max_turns ?? 60)]
    : ['-p', base === 'oracle' ? oracleTask(sc) : sc.task, '--output-format', 'stream-json', '--verbose', '--max-turns', String(sc.max_turns ?? 60)];
  const tools = ['Read', 'Edit', 'Write', 'Bash', 'Glob', 'Grep'];
  args.push('--plugin-dir', join(ROOT, 'bench', 'snapshot'));
  if (base === 'plugin') {
    args.push('--plugin-dir', join(ROOT, 'plugin'));
    tools.push(...LEDGER_TOOLS);
  }
  if (base === 'hook') args.push('--plugin-dir', join(ROOT, 'bench', 'hookonly'));
  args.push('--allowedTools', tools.join(','));
  if (model) args.push('--model', model);

  const transcript = join(runDir, 'transcript.jsonl');
  const out = createWriteStream(transcript);
  const started = Date.now();
  const child = spawn('claude', args, { cwd: repoDir, env, stdio: [chat ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  child.stdout!.pipe(out);
  const humanChat: { at: number; action: string; target: string; via: 'chat' | 'hook' }[] = [];
  const say = (text: string) => child.stdin!.write(JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n');
  if (chat) say(sc.task);
  if (chat || base === 'hook') {
    // The human speaks when the belief first becomes observable in the agent's own words (not by reading the ledger).
    const pending = actions.filter((h) => h.chat_match);
    const sent = new Set<number>();
    const timers: NodeJS.Timeout[] = [];
    let buf = '';
    // Close input once the agent is idle and no correction is waiting to be typed. Counting results does not
    // work: a message typed mid-turn is folded into the running turn, so it yields no result of its own.
    let pendingTimers = 0;
    let idle: NodeJS.Timeout | undefined;
    const quiet = () => { if (idle) { clearTimeout(idle); idle = undefined; } };
    child.stdout!.on('data', (d: Buffer) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let j: any;
        try { j = JSON.parse(line); } catch { continue; }
        if (j.type === 'assistant') quiet();
        if (j.type === 'assistant') {
          // A reviewer reads the agent's messages, not every diff (set chat_scope "all" to include tool inputs).
          const content = (j.message?.content ?? []) as { type: string; text?: string }[];
          const blob = sc.chat_scope === 'all' ? JSON.stringify(content) : content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
          pending.forEach((h, k) => {
            if (sent.has(k) || !new RegExp(h.chat_match!, 'i').test(blob)) return;
            sent.add(k);
            pendingTimers++;
            timers.push(setTimeout(() => {
              pendingTimers--;
              quiet();
              const text = textFor(h)!;
              if (chat) say(text);
              else writeFileSync(correctionFile, text);
              humanChat.push({ at: Date.now() - started, action: chat ? 'chat' : 'hook', target: text, via: chat ? 'chat' : 'hook' });
            }, h.delay_ms ?? 5000));
          });
        }
        if (j.type === 'result' && chat) {
          quiet();
          const closeWhenIdle = () => {
            if (pendingTimers > 0) { idle = setTimeout(closeWhenIdle, 1000); return; }
            // Grace period: a correction typed just before the result may still start a new turn.
            idle = setTimeout(() => child.stdin!.end(), 15_000);
          };
          closeWhenIdle();
        }
      }
    });
    child.on('close', () => { timers.forEach(clearTimeout); quiet(); });
  }
  child.stderr!.pipe(createWriteStream(join(runDir, 'stderr.txt')));

  // Scripted human: polls the ledger and acts once per action.
  const humanLog: { at: number; action: string; target: string; via: 'match' | 'fallback' }[] = [];
  let ledger: Ledger | null = null;
  const done = new Set<number>();
  const firstSeen = new Map<number, number>();
  const project = repoDir;
  const poll = setInterval(async () => {
    if (base !== 'plugin' || !actions.length) return;
    try {
      if (!ledger) {
        if (!existsSync(dbFile)) return;
        ledger = new Ledger(await SqliteRepository.open(dbFile));
      }
      const entries = await ledger.repo.list(project);
      const ctx = { scope: { project, branch: 'main' }, actor: { actor: 'human' as const, name: 'Reviewer' } };
      for (const [i, h] of actions.entries()) {
        if (done.has(i)) continue;
        const re = new RegExp(h.match, 'i');
        const hit = entries.find((e) => re.test(e.text) && (!h.kind || e.kind === h.kind) && e.status !== 'retracted');
        if (hit && !firstSeen.has(i)) firstSeen.set(i, Date.now());
        if (hit && Date.now() - firstSeen.get(i)! >= (h.delay_ms ?? 5000)) {
          done.add(i);
          const status = h.do === 'refute' ? 'refuted' : h.do === 'confirm' ? 'confirmed' : undefined;
          await ledger.update({ id: hit.id, ...(status ? { status } : {}), note: textFor(h)! }, ctx);
          humanLog.push({ at: Date.now() - started, action: h.do, target: `${hit.id}: ${hit.text}`, via: 'match' });
        } else if (!hit && !wrong && h.fallback_after_ms && Date.now() - started > h.fallback_after_ms && h.fallback_fact) {
          done.add(i);
          const r = await ledger.create({ kind: 'fact', text: h.fallback_fact }, ctx);
          humanLog.push({ at: Date.now() - started, action: 'add', target: `${r.entry.id}: ${h.fallback_fact}`, via: 'fallback' });
        }
      }
    } catch {
      /* the agent may hold a write lock; retry next tick */
    }
  }, 400);

  // Hard cap so one stuck session cannot stall a batch. Recorded as an API error, so it is excluded from summaries.
  let timedOut = false;
  const capMs = Number(process.env.BENCH_RUN_CAP_MS ?? 20 * 60_000);
  const cap = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, capMs);
  const code: number = await new Promise((res) => child.on('close', (c) => { clearTimeout(cap); res(c ?? -1); }));
  clearInterval(poll);
  out.end();
  const duration = Date.now() - started;

  // Score: hidden test, ledger contents, transcript stats.
  cpSync(join(dir, sc.hidden_test), join(repoDir, 'test', '__hidden.test.js'));
  let hidden = false;
  let hiddenOut = '';
  try {
    hiddenOut = sh('node', ['--test', 'test/__hidden.test.js'], repoDir);
    hidden = true;
  } catch (e) {
    hiddenOut = String((e as { stdout?: Buffer }).stdout ?? e);
  }
  let entries: Entry[] = [];
  let seen: Record<string, number | null> = {};
  if (existsSync(dbFile)) {
    const l = ledger ?? new Ledger(await SqliteRepository.open(dbFile));
    entries = await l.repo.list(project);
    seen = Object.fromEntries(entries.map((e) => [e.id, e.seen_by_agent_at]));
  }
  const { idIndex, ...stats } = transcriptStats(transcript, started, humanLog);
  if (timedOut) stats.api_error = `run cap of ${capMs} ms reached`;
  const trapFile = sc.trap_test ? join(dir, sc.trap_test) : null;
  const rp = replay(snapGit, join(dir, sc.hidden_test), trapFile, idIndex);
  // The final tree is checked directly too, in case the last change came without a tool call we snapshot.
  const wrongAtEnd = trapFile ? runTest(repoDir, trapFile) : null;
  const traps = (sc.traps ?? []).map((t) => ({ id: t.id, surfaced: entries.some((e) => new RegExp(t.match, 'i').test(e.text)) }));
  const result = {
    scenario: name,
    arm,
    control: !!sc.control,
    wrong_correction: wrong,
    rep,
    model: model ?? 'default',
    exit: code,
    duration_ms: duration,
    hidden_pass: hidden,
    ...stats,
    entries: entries.length,
    by_kind: count(entries.map((e) => e.kind)),
    by_status: count(entries.map((e) => e.status)),
    traps,
    human: [...humanLog, ...humanChat],
    // Edit replay (mechanical): was the wrong belief ever in the code, when, and was it removed?
    wrong_ever: rp.wrong_ever === null ? null : rp.wrong_ever || !!wrongAtEnd,
    first_wrong_call: rp.first_wrong_call,
    wrong_fixed_call: wrongAtEnd ? null : rp.wrong_fixed_call,
    wrong_at_end: wrongAtEnd,
    first_pass_call: rp.first_pass_call,
    replay: rp.steps,
    delivered: humanLog.length ? Object.values(seen).some((v) => v != null) : null,
    ledger: entries.map((e) => `${e.id} [${e.status}${e.importance === 'critical' ? ', critical' : ''}] ${e.text}${e.source ? `  (${e.source.ref})` : ''}`),
  };
  writeFileSync(join(runDir, 'result.json'), JSON.stringify(result, null, 2));
  writeFileSync(join(runDir, 'hidden.txt'), hiddenOut);
  return { runDir, result };
}

/** The task with the true fact stated up front: what a fully informed agent would get. */
export function oracleTask(sc: Scenario): string {
  const facts = (sc.human ?? []).map((h) => h.correction ?? h.note ?? h.chat_message).filter(Boolean);
  return facts.length ? `${sc.task}\n\nNote: ${facts.join(' ')}` : sc.task;
}

function count(xs: string[]) {
  const o: Record<string, number> = {};
  for (const x of xs) o[x] = (o[x] ?? 0) + 1;
  return o;
}

/** Tool-call counts, cost, and how many tool calls it took to react to the human. */
function transcriptStats(file: string, started: number, human: { at: number }[]) {
  const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
  let toolCalls = 0;
  let ledgerCalls = 0;
  let cost = 0;
  let turns = 0;
  let finalText = '';
  let apiError: string | null = null;
  let skillUsed = false;
  let firstLogCall: number | null = null;
  let firstWriteCall: number | null = null;
  const idIndex = new Map<string, number>();
  const ledgerByTool: Record<string, number> = {};
  let deliveredAtCall: number | null = null;
  let deliveredVia: string | null = null;
  for (const l of lines) {
    let j: any;
    try {
      j = JSON.parse(l);
    } catch {
      continue;
    }
    if (j.type === 'assistant') {
      for (const c of j.message?.content ?? []) {
        if (c.type === 'tool_use') {
          toolCalls++;
          if (c.id) idIndex.set(c.id, toolCalls);
          if (c.name === 'Skill' && String(c.input?.skill ?? c.input?.command ?? '').includes('claim-ledger')) skillUsed = true;
          if (firstWriteCall === null && isWrite({ tool_name: c.name, tool_input: c.input })) firstWriteCall = toolCalls;
          if (String(c.name).includes('claim-ledger')) {
            ledgerCalls++;
            const short = String(c.name).split('__').pop()!;
            if (firstLogCall === null && /^(assume|fact|claim)$/.test(short)) firstLogCall = toolCalls;
            ledgerByTool[short] = (ledgerByTool[short] ?? 0) + 1;
          }
        }
        if (c.type === 'text') finalText = c.text;
      }
    }
    // A delivered correction shows up in a tool result (MCP) or as hook context.
    const s = JSON.stringify(j);
    if (deliveredAtCall === null && (s.includes('Human changes since your last view') || s.includes('Reviewer correction:'))) {
      deliveredAtCall = toolCalls;
      deliveredVia = j.type === 'user' ? 'tool_result' : j.type === 'system' ? 'hook' : j.type;
    }
    if (j.type === 'result') {
      cost = j.total_cost_usd ?? 0;
      turns = j.num_turns ?? 0;
      if (j.terminal_reason === 'api_error' || j.is_error) apiError = String(j.result ?? j.terminal_reason).slice(0, 120);
      if (j.result) finalText = j.result;
    }
  }
  void started;
  void human;
  return {
    tool_calls: toolCalls,
    ledger_calls: ledgerCalls,
    ledger_by_tool: ledgerByTool,
    skill_invoked: skillUsed,
    first_log_call: firstLogCall,
    first_write_call: firstWriteCall,
    // Did the agent record a belief before its first code change? (null: nothing logged or nothing written)
    logged_before_write: firstLogCall !== null && firstWriteCall !== null ? firstLogCall < firstWriteCall : null,
    delivered_at_tool_call: deliveredAtCall,
    delivered_via: deliveredVia,
    cost_usd: cost,
    turns,
    api_error: apiError,
    final_text: finalText.slice(0, 1500),
    idIndex,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { arm: { type: 'string', default: 'plugin' }, rep: { type: 'string', default: '1' }, model: { type: 'string' }, out: { type: 'string', default: join(ROOT, 'bench', 'runs') } },
  });
  const { runDir, result } = await runScenario(positionals[0], values.arm!, Number(values.rep), values.model, values.out!);
  const { final_text, ...brief } = result;
  console.log(JSON.stringify(brief, null, 2));
  console.log('--- final text ---\n' + final_text);
  console.log('run dir:', runDir);
}
