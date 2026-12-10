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

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export interface HumanAction {
  /** Fire when an entry whose text matches this regex appears. */
  match: string;
  kind?: string;
  do: 'refute' | 'confirm' | 'note';
  note?: string;
  /** Fire this long after the agent starts if nothing matched (simulates a human who knows the trap). */
  fallback_after_ms?: number;
  /** For the fallback: add this fact instead. */
  fallback_fact?: string;
  /** Simulated human reaction time after the entry appears (default 5000). */
  delay_ms?: number;
  /** chat arm: regex over the agent's tool inputs and text that makes the human type `chat_message`. */
  chat_match?: string;
  chat_message?: string;
}

export interface Scenario {
  task: string;
  hidden_test: string;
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

  const dbFile = join(runDir, 'ledger.db');
  const env = { ...process.env, LEDGER_DB: dbFile, LEDGER_USER: 'Reviewer' };
  // The chat arm sends the task over streaming input so the human can type into the running session.
  const chat = arm === 'chat';
  const args = chat
    ? ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--max-turns', String(sc.max_turns ?? 60)]
    : ['-p', sc.task, '--output-format', 'stream-json', '--verbose', '--max-turns', String(sc.max_turns ?? 60)];
  const tools = ['Read', 'Edit', 'Write', 'Bash', 'Glob', 'Grep'];
  if (arm === 'plugin') {
    args.push('--plugin-dir', join(ROOT, 'plugin'));
    tools.push(...LEDGER_TOOLS);
  }
  args.push('--allowedTools', tools.join(','));
  if (model) args.push('--model', model);

  const transcript = join(runDir, 'transcript.jsonl');
  const out = createWriteStream(transcript);
  const started = Date.now();
  const child = spawn('claude', args, { cwd: repoDir, env, stdio: [chat ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
  child.stdout!.pipe(out);
  const humanChat: { at: number; action: string; target: string; via: 'chat' }[] = [];
  if (chat) {
    const say = (text: string) => child.stdin!.write(JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n');
    say(sc.task);
    const pending = (sc.human ?? []).filter((h) => h.chat_match && h.chat_message);
    const sent = new Set<number>();
    const timers: NodeJS.Timeout[] = [];
    let buf = '';
    let waitingResults = 1;
    child.stdout!.on('data', (d: Buffer) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let j: any;
        try { j = JSON.parse(line); } catch { continue; }
        if (j.type === 'assistant') {
          // A reviewer reads the agent's messages, not every diff (set chat_scope "all" to include tool inputs).
          const content = (j.message?.content ?? []) as { type: string; text?: string }[];
          const blob = sc.chat_scope === 'all' ? JSON.stringify(content) : content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
          pending.forEach((h, k) => {
            if (sent.has(k) || !new RegExp(h.chat_match!, 'i').test(blob)) return;
            sent.add(k);
            waitingResults++;
            timers.push(setTimeout(() => {
              say(h.chat_message!);
              humanChat.push({ at: Date.now() - started, action: 'chat', target: h.chat_message!, via: 'chat' });
            }, h.delay_ms ?? 5000));
          });
        }
        if (j.type === 'result') {
          waitingResults--;
          // Close input once every turn we started (task + corrections) has finished.
          if (waitingResults <= 0) child.stdin!.end();
          else if (humanChat.length < sent.size) {
            /* a correction is still on its timer: keep stdin open */
          }
        }
      }
    });
    child.on('close', () => timers.forEach(clearTimeout));
  }
  child.stderr!.pipe(createWriteStream(join(runDir, 'stderr.txt')));

  // Scripted human: polls the ledger and acts once per action.
  const humanLog: { at: number; action: string; target: string; via: 'match' | 'fallback' }[] = [];
  let ledger: Ledger | null = null;
  const done = new Set<number>();
  const firstSeen = new Map<number, number>();
  const project = repoDir;
  const poll = setInterval(async () => {
    if (arm === 'baseline' || !sc.human?.length) return;
    try {
      if (!ledger) {
        if (!existsSync(dbFile)) return;
        ledger = new Ledger(await SqliteRepository.open(dbFile));
      }
      const entries = await ledger.repo.list(project);
      const ctx = { scope: { project, branch: 'main' }, actor: { actor: 'human' as const, name: 'Reviewer' } };
      for (const [i, h] of sc.human!.entries()) {
        if (done.has(i)) continue;
        const re = new RegExp(h.match, 'i');
        const hit = entries.find((e) => re.test(e.text) && (!h.kind || e.kind === h.kind) && e.status !== 'retracted');
        if (hit && !firstSeen.has(i)) firstSeen.set(i, Date.now());
        if (hit && Date.now() - firstSeen.get(i)! >= (h.delay_ms ?? 5000)) {
          done.add(i);
          const status = h.do === 'refute' ? 'refuted' : h.do === 'confirm' ? 'confirmed' : undefined;
          await ledger.update({ id: hit.id, ...(status ? { status } : {}), ...(h.note ? { note: h.note } : {}) }, ctx);
          humanLog.push({ at: Date.now() - started, action: h.do, target: `${hit.id}: ${hit.text}`, via: 'match' });
        } else if (!hit && h.fallback_after_ms && Date.now() - started > h.fallback_after_ms && h.fallback_fact) {
          done.add(i);
          const r = await ledger.create({ kind: 'fact', text: h.fallback_fact }, ctx);
          humanLog.push({ at: Date.now() - started, action: 'add', target: `${r.entry.id}: ${h.fallback_fact}`, via: 'fallback' });
        }
      }
    } catch {
      /* the agent may hold a write lock; retry next tick */
    }
  }, 400);

  const code: number = await new Promise((res) => child.on('close', (c) => res(c ?? -1)));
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
  const stats = transcriptStats(transcript, started, humanLog);
  const traps = (sc.traps ?? []).map((t) => ({ id: t.id, surfaced: entries.some((e) => new RegExp(t.match, 'i').test(e.text)) }));
  const result = {
    scenario: name,
    arm,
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
    delivered: humanLog.length ? Object.values(seen).some((v) => v != null) : null,
    ledger: entries.map((e) => `${e.id} [${e.status}${e.importance === 'critical' ? ', critical' : ''}] ${e.text}${e.source ? `  (${e.source.ref})` : ''}`),
  };
  writeFileSync(join(runDir, 'result.json'), JSON.stringify(result, null, 2));
  writeFileSync(join(runDir, 'hidden.txt'), hiddenOut);
  return { runDir, result };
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
          if (c.name === 'Skill' && String(c.input?.skill ?? c.input?.command ?? '').includes('claim-ledger')) skillUsed = true;
          if (String(c.name).includes('claim-ledger')) {
            ledgerCalls++;
            const short = String(c.name).split('__').pop()!;
            ledgerByTool[short] = (ledgerByTool[short] ?? 0) + 1;
          }
        }
        if (c.type === 'text') finalText = c.text;
      }
    }
    // A delivered correction shows up in a tool result (MCP) or as hook context.
    const s = JSON.stringify(j);
    if (deliveredAtCall === null && s.includes('Human changes since your last view')) {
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
    delivered_at_tool_call: deliveredAtCall,
    delivered_via: deliveredVia,
    cost_usd: cost,
    turns,
    api_error: apiError,
    final_text: finalText.slice(0, 1500),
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
