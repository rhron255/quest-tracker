// End-to-end checks against the built bundle: MCP over stdio, hooks, the
// HTTP API and the TUI's key handling. Run `npm run build` first.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { request } from 'node:http';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SqliteRepository } from '../src/store-sqlite.ts';
import { Ledger } from '../src/ledger.ts';
import { startWeb } from '../src/http.ts';
import { onKey, render, type TuiState } from '../src/tui.ts';

const BUNDLE = resolve('plugin/dist/ledger.mjs');
let dir: string;
let db: string;
const env = () => ({ ...process.env, LEDGER_DB: db, LEDGER_USER: 'Ron', CLAUDE_PROJECT_DIR: dir });

function cli(args: string[], input?: string) {
  const r = spawnSync('node', ['--no-warnings', BUNDLE, ...args], { cwd: dir, env: env(), input, encoding: 'utf8' });
  return { out: r.stdout, err: r.stderr, code: r.status };
}
function hook(event: string, payload: Record<string, unknown> = {}) {
  const out = cli(['hook', event], JSON.stringify({ session_id: 'sess-1', cwd: dir, ...payload })).out;
  return out ? (out.startsWith('{') ? JSON.parse(out) : out) : null;
}

before(() => {
  assert.ok(existsSync(BUNDLE), 'run npm run build first');
  dir = mkdtempSync(join(tmpdir(), 'ledger-it-'));
  execFileSync('git', ['init', '-q', '-b', 'feature'], { cwd: dir });
  execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: dir });
  db = join(dir, 'ledger.db');
});

function textOf(r: unknown): string {
  return ((r as { content: { text: string }[] }).content ?? []).map((c) => c.text).join('\n');
}

test('hooks are silent on an empty ledger, except the always-on SessionStart text', () => {
  // SessionStart is always on: standing instructions even with nothing logged.
  const start = hook('session-start', { source: 'startup' });
  assert.match(start.hookSpecificOutput.additionalContext, /^Claim ledger is active for this project\./);
  assert.equal(start.hookSpecificOutput.additionalContext.split('\n').length, 1, 'just the standing text');
  assert.equal(hook('user-prompt-submit'), null);
  assert.equal(hook('post-tool-use', { tool_name: 'Bash' }), null);
  assert.equal(hook('pre-compact'), null);
  assert.equal(hook('stop'), null);
});

test('MCP: assume -> verify -> promote -> refute cycle, with human changes delivered', async () => {
  const client = new Client({ name: 'it', version: '0' });
  await client.connect(new StdioClientTransport({ command: 'node', args: ['--no-warnings', BUNDLE, 'mcp'], env: env() as Record<string, string>, cwd: dir }));
  try {
  const tools = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(tools, ['assume', 'claim', 'fact', 'ledger_check', 'ledger_declare', 'ledger_update', 'ledger_view']);
  const call = async (name: string, args: Record<string, unknown>) => textOf(await client.callTool({ name, arguments: args }));

  assert.match(await call('assume', { text: 'Config is loaded from config/app.json', importance: 'critical' }), /Logged A1 \[open, critical\]/);
  assert.match(await call('assume', { text: 'Retries are capped at 3', depends_on: ['A1'] }), /Logged A2/);
  assert.match(await call('fact', { text: 'Port is 8080', verdict: true }), /needs a source|source/i); // zod or ledger refusal
  assert.match(await call('ledger_update', { id: 'A1', status: 'confirmed' }), /needs a source/);
  assert.match(await call('ledger_update', { id: 'A1', status: 'confirmed', source: 'src/config.ts:12' }), /open -> confirmed \(now a fact\)/);
  assert.match(await call('claim', { text: 'Retry storms come from the config default', depends_on: ['A2'] }), /Logged C1/);
  assert.match(await call('ledger_check', { text: 'Retries are not capped at 3' }), /A2 .*possible contradiction/);

  // A human refutes A2 out of band; the next tool result carries it.
  assert.match(cli(['false', 'A2', 'retries are unlimited']).out, /A2: open -> refuted/);
  const next = await call('assume', { text: 'Backoff is exponential' });
  assert.match(next, /! A2 "Retries are capped at 3" marked refuted by Ron; note: "retries are unlimited"; -> now stale: C1/);
  // Delivered once only.
  assert.doesNotMatch(await call('ledger_view', {}), /Human changes/);

  const view = await call('ledger_view', {});
  assert.match(view, /@ feature/);
  assert.match(view, /C1 \[stale <- A2\]/);
  assert.match(view, /A1 \[confirmed, critical\] Config is loaded from config\/app.json  \(src\/config.ts:12\)/);
  assert.match(await call('ledger_view', { format: 'full', filter: { kind: ['claim'] } }), /C1 · claim · stale <- A2/);

  // Agent cannot override the human.
  assert.match(await call('ledger_update', { id: 'A2', status: 'confirmed', source: 'x.ts' }), /Conflict: A2 was set to refuted by Ron/);
  } finally {
    await client.close();
  }
});

test('hooks deliver human changes once, as additionalContext', () => {
  cli(['add', 'Staging shares the production queue']);
  const r = hook('post-tool-use', { tool_name: 'Bash' });
  assert.equal(r.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.match(r.hookSpecificOutput.additionalContext, /F\d+ added by Ron as fact \(confirmed\): "Staging shares the production queue"/);
  assert.equal(hook('post-tool-use', { tool_name: 'Bash' }), null);
  // The ledger's own tools are skipped (they deliver in their results).
  cli(['note', 'A1', 'see also config/prod.json']);
  assert.equal(hook('post-tool-use', { tool_name: 'mcp__plugin_claim-ledger_ledger__assume' }), null);
  assert.match(hook('user-prompt-submit').hookSpecificOutput.additionalContext, /A1 .*note: "see also config\/prod.json"/);
});

test('SessionStart summarises; compact variant asks for ledger_view; PreCompact steers the summary', () => {
  const s = hook('session-start', { source: 'startup' });
  assert.match(s.hookSpecificOutput.additionalContext, /Claim ledger for ledger-it-.* @ feature/);
  assert.match(s.hookSpecificOutput.additionalContext, /A2 \[refuted by Ron\]/);
  const c = hook('session-start', { source: 'compact' });
  assert.match(c.hookSpecificOutput.additionalContext, /compacted. Call ledger_view/);
  assert.match(hook('pre-compact') as string, /keep the ledger ids/);
  assert.ok((s.hookSpecificOutput.additionalContext as string).split('\n').length <= 40);
});

test('Stop blocks once for new critical assumptions, and for undelivered human changes', () => {
  hook('session-start', { source: 'startup' }); // resets the session clock
  cli(['add', '--kind', 'assumption', 'placeholder']); // human entry; delivered below
  hook('user-prompt-submit');
  const l = cli(['view']).out;
  assert.ok(l.includes('placeholder'));
  // Simulate an agent-created critical assumption via MCP-equivalent library call.
  return (async () => {
    const led = new Ledger(await SqliteRepository.open(db));
    await led.create({ kind: 'assumption', text: 'The cache can be dropped safely', importance: 'critical' }, { scope: { project: dir }, actor: { actor: 'agent' } });
    led.repo.close();
    const r = hook('stop');
    assert.equal(r.decision, 'block');
    assert.match(r.reason, /critical assumptions are still unverified/);
    assert.equal(hook('stop'), null, 'nudges once per set');
    assert.equal(hook('stop', { stop_hook_active: true }), null);
    cli(['false', 'A1', 'no']);
    const r2 = hook('stop');
    assert.equal(r2.decision, 'block');
    assert.match(r2.reason, /changed the ledger while you were working/);
  })();
});

test('HTTP API: localhost only, header-guarded writes, human actions', async () => {
  const led = new Ledger(await SqliteRepository.open(db));
  const server = await startWeb(led, { port: 0, defaultProject: dir, user: 'Ron' });
  try {
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;
    const st = await (await fetch(`${base}/api/state`)).json();
    assert.ok(st.entries.length > 3);
    assert.equal((await fetch(`${base}/api/entries/A3`, { method: 'POST', body: '{"status":"refuted"}' })).status, 403);
    const ok = await fetch(`${base}/api/entries/A3`, { method: 'POST', headers: { 'x-ledger': '1', 'content-type': 'application/json' }, body: JSON.stringify({ status: 'refuted' }) });
    assert.equal(ok.status, 200);
    assert.equal((await led.repo.get(dir, 'A3'))!.status_by, 'human');
    const status = await new Promise<number>((res, rej) => {
      const r = request({ host: '127.0.0.1', port, path: '/api/state', headers: { host: 'evil.example' } }, (resp) => { resp.resume(); res(resp.statusCode ?? 0); });
      r.on('error', rej);
      r.end();
    });
    assert.equal(status, 403, 'DNS-rebinding guard');
    const page = await (await fetch(base + '/')).text();
    assert.match(page, /<title>Claim ledger<\/title>/);
    assert.doesNotMatch(page, /innerHTML/);
  } finally {
    server.closeAllConnections();
    server.close();
    led.repo.close();
  }
});

test('TUI: keys map to human actions; render shows status and notes', async () => {
  const led = new Ledger(await SqliteRepository.open(db));
  const s: TuiState = { project: dir, entries: await led.repo.list(dir), pending: [], cursor: 0, filter: '', showRetracted: false, detail: false, input: null, message: '', flash: new Set() };
  const screen = render(s, 100, 30, false);
  assert.match(screen, /Claim ledger · ledger-it-/);
  assert.match(screen, /A2 +\[refuted·Ron\] +Retries are capped at 3/);
  assert.match(screen, /note: retries are unlimited/);
  assert.equal(onKey(s, 'f'), null);
  assert.equal(s.input?.kind, 'false');
  for (const ch of 'wrong') onKey(s, ch);
  const a = onKey(s, '\r');
  assert.equal(a?.type, 'status');
  assert.deepEqual({ status: (a as { status: string }).status, note: (a as { note?: string }).note }, { status: 'refuted', note: 'wrong' });
  assert.deepEqual(onKey(s, 'c')?.type, 'status');
  onKey(s, '/');
  for (const ch of 'staging') onKey(s, ch);
  onKey(s, '\r');
  assert.match(render(s, 100, 30, false), /Staging shares the production queue/);
  assert.doesNotMatch(render(s, 100, 30, false), /Retries are capped/);
  assert.deepEqual(onKey(s, 'q'), { type: 'quit' });
  led.repo.close();
});

test('reset needs --yes', () => {
  assert.match(cli(['reset']).out, /--yes/);
  assert.match(cli(['reset', '--yes']).out, /Deleted \d+ entries/);
  assert.match(cli(['view']).out, /empty/);
});

test('PreToolUse gate denies the first write until the agent makes a ledger call', async () => {
  const pre = (sid: string, p: Record<string, unknown>) => hook('pre-edit', { session_id: sid, ...p });
  const write = { tool_name: 'Bash', tool_input: { command: "python3 - <<'EOF'\nopen('x','w').write(s)\nEOF" } };
  hook('session-start', { source: 'startup', session_id: 'g1' });
  assert.equal(pre('g1', { tool_name: 'Bash', tool_input: { command: 'cat src/a.js 2>&1 | head' } }), null, 'reads pass');
  assert.equal(pre('g1', { tool_name: 'Read' }), null);
  const r = pre('g1', write);
  assert.equal(r.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(r.hookSpecificOutput.permissionDecisionReason, /ledger_declare/);
  assert.equal(pre('g1', { tool_name: 'Edit' }).hookSpecificOutput.permissionDecision, 'deny', 'still denied until a call is made');

  // An empty declaration through the MCP tool opens the gate.
  const client = new Client({ name: 'it', version: '0' });
  await client.connect(new StdioClientTransport({ command: 'node', args: ['--no-warnings', BUNDLE, 'mcp'], env: env() as Record<string, string>, cwd: dir }));
  try {
    const res = (await client.callTool({ name: 'ledger_declare', arguments: { note: 'nothing load-bearing' } })) as { content: { text: string }[] };
    assert.match(res.content[0].text, /Recorded: nothing load-bearing/);
  } finally {
    await client.close();
  }
  assert.equal(pre('g1', write), null, 'declared: allowed');

  // A session that logged an entry is not gated. Human entries do not count.
  hook('session-start', { source: 'startup', session_id: 'g2' });
  await new Promise((r) => setTimeout(r, 5));
  cli(['add', '--kind', 'assumption', 'x']);
  assert.equal(pre('g2', { tool_name: 'Write' }).hookSpecificOutput.permissionDecision, 'deny');
  const led = new Ledger(await SqliteRepository.open(db));
  await led.create({ kind: 'assumption', text: 'Edits target the v2 API' }, { scope: { project: dir }, actor: { actor: 'agent' } });
  led.repo.close();
  assert.equal(pre('g2', { tool_name: 'Write' }), null);

  // The agent is never trapped: after LEDGER_GATE_MAX denials the write goes through.
  hook('session-start', { source: 'startup', session_id: 'g3' });
  await new Promise((r) => setTimeout(r, 5));
  const res3 = spawnSync('node', ['--no-warnings', BUNDLE, 'hook', 'pre-edit'], { cwd: dir, env: { ...env(), LEDGER_GATE_MAX: '1' }, input: JSON.stringify({ session_id: 'g3', cwd: dir, tool_name: 'Write' }), encoding: 'utf8' });
  assert.match(res3.stdout, /deny/);
  const res4 = spawnSync('node', ['--no-warnings', BUNDLE, 'hook', 'pre-edit'], { cwd: dir, env: { ...env(), LEDGER_GATE_MAX: '1' }, input: JSON.stringify({ session_id: 'g3', cwd: dir, tool_name: 'Write' }), encoding: 'utf8' });
  assert.equal(res4.stdout, '');

  // Nudge mode keeps the old advisory behaviour; off does nothing.
  hook('session-start', { source: 'startup', session_id: 'g4' });
  const nudge = JSON.parse(spawnSync('node', ['--no-warnings', BUNDLE, 'hook', 'pre-edit'], { cwd: dir, env: { ...env(), LEDGER_GATE: 'nudge' }, input: JSON.stringify({ session_id: 'g4', cwd: dir, tool_name: 'Write' }), encoding: 'utf8' }).stdout);
  assert.match(nudge.hookSpecificOutput.additionalContext, /log it now with `assume`/);
  const off = spawnSync('node', ['--no-warnings', BUNDLE, 'hook', 'pre-edit'], { cwd: dir, env: { ...env(), LEDGER_GATE: 'off' }, input: JSON.stringify({ session_id: 'g4', cwd: dir, tool_name: 'Write' }), encoding: 'utf8' });
  assert.equal(off.stdout, '');
});
