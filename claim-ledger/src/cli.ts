// `ledger`: one binary for the MCP server, hooks, side views and scripting.

import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { SqliteRepository } from './store-sqlite.ts';
import { Ledger, errorText } from './ledger.ts';
import { compactView, fullView } from './format.ts';
import { detectScope, dbPath, humanName, projectDir, projectLabel } from './scope.ts';
import { runHook, readStdin, type HookInput } from './hooks.ts';
import { KINDS, STATUSES, type Kind, type Status } from './types.ts';
import { VERSION } from './version.ts';

const HELP = `ledger ${VERSION} · a human-editable ledger of an agent's assumptions and facts

Side view (for people):
  ledger tui                     live terminal view (run in a split pane)
  ledger web [--port 7357]       local web page at http://localhost:7357
  ledger view [--full]           print the compact view for this project
  ledger false <id> [note]       mark an entry false (refuted)
  ledger confirm <id> [note]     confirm an entry
  ledger retract <id>            retract (delete) an entry
  ledger note <id> <text>        attach a note for the agent
  ledger add [--kind fact] <text>  tell the agent something
  ledger projects                list projects in the store
  ledger reset [--yes]           delete this project's ledger

Plumbing (used by the plugin):
  ledger mcp                     MCP server over stdio
  ledger hook <event>            hook handler (session-start, user-prompt-submit,
                                 post-tool-use, pre-compact, stop); reads JSON on stdin

Options: --project <dir> (default: current git repo), --db <file> (default ~/.claude-ledger/ledger.db
or $LEDGER_DB), --as <name> (human name; default git user.name or $LEDGER_USER).`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      project: { type: 'string' },
      db: { type: 'string' },
      as: { type: 'string' },
      port: { type: 'string' },
      kind: { type: 'string' },
      full: { type: 'boolean' },
      deliver: { type: 'boolean' },
      yes: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  const [cmd, ...rest] = positionals;
  if (values.version) return void console.log(VERSION), 0;
  if (!cmd || values.help || cmd === 'help') return void console.log(HELP), 0;

  if (values.db) process.env.LEDGER_DB = String(values.db);
  const dir = values.project ? resolve(String(values.project)) : projectDir();

  // Hooks must never break the session: any error means "say nothing".
  if (cmd === 'hook') {
    try {
      const raw = await readStdin();
      const input: HookInput = raw.trim() ? JSON.parse(raw) : {};
      if (values.project) input.cwd = dir;
      const repo = await SqliteRepository.open(dbPath());
      const out = await runHook(rest[0] ?? '', input, new Ledger(repo));
      repo.close();
      if (out.json) process.stdout.write(JSON.stringify(out.json));
      else if (out.text) process.stdout.write(out.text);
    } catch (err) {
      if (process.env.LEDGER_DEBUG) console.error(err);
    }
    return 0;
  }

  const repo = await SqliteRepository.open(dbPath());
  const ledger = new Ledger(repo);
  const scope = detectScope(dir);
  const user = values.as ? String(values.as) : humanName(dir);
  const human = { scope, actor: { actor: 'human' as const, name: user } };

  switch (cmd) {
    case 'mcp': {
      const { runMcp } = await import('./mcp.ts');
      await runMcp(ledger);
      return -1; // keep running
    }
    case 'view': {
      const entries = await ledger.list(human);
      const changes = values.deliver ? await ledger.takeChanges(scope.project) : [];
      const opts = { project: scope.project, branch: scope.branch };
      console.log(values.full ? fullView(entries, changes, opts) : compactView(entries, changes, opts));
      return 0;
    }
    case 'false':
    case 'refute':
    case 'confirm':
    case 'retract':
    case 'reopen': {
      const [id, ...note] = rest;
      if (!id) throw new Error(`usage: ledger ${cmd} <id> [note]`);
      const status: Status = cmd === 'confirm' ? 'confirmed' : cmd === 'retract' ? 'retracted' : cmd === 'reopen' ? 'open' : 'refuted';
      const r = await ledger.update({ id, status, ...(note.length ? { note: note.join(' ') } : {}) }, human);
      console.log(r.message);
      return 0;
    }
    case 'note': {
      const [id, ...note] = rest;
      if (!id || !note.length) throw new Error('usage: ledger note <id> <text>');
      console.log((await ledger.update({ id, note: note.join(' ') }, human)).message);
      return 0;
    }
    case 'add': {
      const kind = (values.kind && (KINDS as readonly string[]).includes(String(values.kind)) ? values.kind : 'fact') as Kind;
      if (!rest.length) throw new Error('usage: ledger add [--kind fact|assumption] <text>');
      console.log((await ledger.create({ kind, text: rest.join(' ') }, human)).message);
      return 0;
    }
    case 'set': {
      // Generic scripted update: ledger set <id> status=refuted note="..."
      const [id, ...kv] = rest;
      const patch: Record<string, string> = {};
      for (const p of kv) {
        const i = p.indexOf('=');
        if (i > 0) patch[p.slice(0, i)] = p.slice(i + 1);
      }
      if (patch.status && !(STATUSES as readonly string[]).includes(patch.status)) throw new Error('bad status');
      console.log((await ledger.update({ id, ...(patch as object) }, human)).message);
      return 0;
    }
    case 'projects': {
      const ps = await repo.projects();
      if (values.json) console.log(JSON.stringify(ps));
      else for (const p of ps) console.log(`${projectLabel(p.project).padEnd(24)} ${String(p.entries).padStart(4)} entries  ${p.project}`);
      return 0;
    }
    case 'export': {
      console.log(JSON.stringify({ project: scope.project, entries: await ledger.list(human), events: await repo.eventsAfter(scope.project, 0) }, null, 2));
      return 0;
    }
    case 'reset': {
      if (!values.yes) {
        console.log(`This deletes every entry and event for ${scope.project}. Re-run with --yes to confirm.`);
        return 1;
      }
      console.log(`Deleted ${await repo.resetProject(scope.project)} entries for ${scope.project}.`);
      return 0;
    }
    case 'tui': {
      const { runTui } = await import('./tui.ts');
      await runTui(ledger, scope.project, user);
      return 0;
    }
    case 'web': {
      const { startWeb } = await import('./http.ts');
      const port = Number(values.port ?? process.env.LEDGER_PORT ?? 7357);
      await startWeb(ledger, { port, defaultProject: scope.project, user });
      console.log(`Claim ledger side view: http://localhost:${port}/  (project ${projectLabel(scope.project)}, Ctrl-C to stop)`);
      return -1;
    }
    default:
      console.error(`Unknown command: ${cmd}\n\n${HELP}`);
      return 2;
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    if (code >= 0) process.exitCode = code;
  },
  (err) => {
    console.error(errorText(err));
    process.exitCode = 1;
  },
);
