// The MCP server: seven small tools over stdio.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Ledger, errorText, statusLabel, type Ctx } from './ledger.ts';
import { compactView, fullView, changesBlock } from './format.ts';
import { detectScope, projectDir } from './scope.ts';
import { KINDS, STATUSES, IMPORTANCE, type EntryFilter, type Kind, type Status } from './types.ts';
import { VERSION } from './version.ts';

export const INSTRUCTIONS = `Claim ledger: a shared, human-editable record of what you are assuming, what you verified, and what you conclude.
- assume: log a load-bearing belief you are acting on without having checked it.
- fact: log something you checked (needs source + verdict). To verify an existing assumption, use ledger_update on it instead.
- claim: log a conclusion you tell the user, with depends_on.
- ledger_declare: before your first code change, if you have nothing to log, say so in one line (it is required before editing).
- A human may mark entries false, confirm them, or add notes at any time. Their changes appear in tool results and hook messages prefixed with "!". Treat them as overriding your beliefs: re-plan, and say in one line what changed.`;

function text(t: string, isError = false) {
  return { content: [{ type: 'text' as const, text: t }], ...(isError ? { isError: true } : {}) };
}

const sourceDesc = 'Where you checked it: "path/to/file.ts:42", a command ("npm test -- auth"), a test name, or a URL.';

export function buildServer(ledger: Ledger, ctxFn: () => Ctx): McpServer {
  const server = new McpServer({ name: 'claim-ledger', version: VERSION }, { instructions: INSTRUCTIONS });

  /** Append undelivered human changes to any tool result, so corrections land on the next ledger call. */
  async function withChanges(ctx: Ctx, body: string): Promise<string> {
    const changes = await ledger.takeChanges(ctx.scope.project);
    return changes.length ? `${body}\n${changesBlock(changes).join('\n')}` : body;
  }

  async function run(fn: (ctx: Ctx) => Promise<string>) {
    const ctx = ctxFn();
    try {
      return text(await withChanges(ctx, await fn(ctx)));
    } catch (err) {
      return text(await withChanges(ctx, errorText(err)), true);
    }
  }

  server.registerTool(
    'assume',
    {
      description:
        'Log a load-bearing assumption: something you are acting on without having verified it (how code "probably" works, which reading of the request you chose, an unchecked environment detail). Returns its id. One atomic statement per call.',
      inputSchema: {
        text: z.string().describe('One short, checkable statement (aim for under 120 characters; max 280). No reasons here: put them in basis.'),
        importance: z.enum(IMPORTANCE).optional().describe('critical = the task breaks if this is wrong.'),
        basis: z.string().optional().describe('Why you believe it, in a few words (shown to the reviewer). Keep reasons here, not in text.'),
        depends_on: z.array(z.string()).optional().describe('Ids of entries this rests on.'),
        paths: z.array(z.string()).optional().describe('Files this concerns.'),
      },
    },
    async ({ basis, ...a }) => run(async (ctx) => (await ledger.create({ kind: 'assumption', ...a, evidence: basis }, ctx)).message),
  );

  server.registerTool(
    'fact',
    {
      description:
        'Log a statement you checked against a source (file read, command output, test run, docs). verdict=true if it holds, false if you found it does not. Refused without a source: use assume instead. To verify an existing assumption, call ledger_update on it rather than logging a new fact.',
      inputSchema: {
        text: z.string().describe('The statement, at most 280 characters.'),
        source: z.string().describe(sourceDesc),
        verdict: z.boolean().describe('true = the statement holds; false = it does not.'),
        evidence: z.string().optional().describe('Short excerpt or summary of what you saw.'),
        depends_on: z.array(z.string()).optional(),
        paths: z.array(z.string()).optional(),
      },
    },
    async (a) => run(async (ctx) => (await ledger.create({ kind: 'fact', ...a }, ctx)).message),
  );

  server.registerTool(
    'claim',
    {
      description:
        'Log a conclusion you are reporting to the user (a root cause, "this is safe", "done because tests pass"), with depends_on pointing at the facts and assumptions it rests on. If any of those is later refuted, the claim becomes stale.',
      inputSchema: {
        text: z.string().describe('The conclusion, at most 280 characters.'),
        depends_on: z.array(z.string()).min(1).describe('Ids of its basis, e.g. ["F2", "A4"].'),
        importance: z.enum(IMPORTANCE).optional(),
      },
    },
    async (a) => run(async (ctx) => (await ledger.create({ kind: 'claim', ...a }, ctx)).message),
  );

  server.registerTool(
    'ledger_view',
    {
      description:
        "Read the current ledger for this project: open and critical entries first, then stale, refuted and confirmed, plus any human changes you have not seen. Call it at the start of a task, after context compaction, and before an irreversible step or a final report.",
      inputSchema: {
        filter: z
          .object({
            kind: z.array(z.enum(KINDS)).optional(),
            status: z.array(z.enum(STATUSES)).optional(),
            paths: z.array(z.string()).optional(),
            since: z.string().optional().describe('ISO time; only entries updated since then.'),
            include_retracted: z.boolean().optional(),
          })
          .optional(),
        format: z.enum(['compact', 'full']).optional(),
      },
    },
    async ({ filter, format }) => {
      const ctx = ctxFn();
      try {
        const f: EntryFilter = {
          kind: filter?.kind as Kind[] | undefined,
          status: filter?.status as Status[] | undefined,
          paths: filter?.paths,
          since: filter?.since ? Date.parse(filter.since) || undefined : undefined,
        };
        const entries = await ledger.list(ctx, f);
        const changes = await ledger.takeChanges(ctx.scope.project);
        const opts = {
          project: ctx.scope.project,
          branch: ctx.scope.branch,
          showRetracted: filter?.include_retracted || filter?.status?.includes('retracted'),
          filtered: !!filter,
        };
        return text(format === 'full' ? fullView(entries, changes, opts) : compactView(entries, changes, opts));
      } catch (err) {
        return text(errorText(err), true);
      }
    },
  );

  server.registerTool(
    'ledger_update',
    {
      description:
        'Change an entry: promote an assumption you verified (status confirmed + source), refute one you found false (status refuted + source/evidence), retract one that no longer matters, reword it, or add evidence. Refuting or retracting makes everything that depends on it stale. You cannot override a status a human set.',
      inputSchema: {
        id: z.string().describe('Entry id, e.g. "A3".'),
        status: z.enum(['open', 'confirmed', 'refuted', 'retracted']).optional(),
        text: z.string().optional(),
        evidence: z.string().optional(),
        source: z.string().optional().describe(sourceDesc),
        importance: z.enum(IMPORTANCE).optional(),
      },
    },
    async (a) => run(async (ctx) => (await ledger.update(a, ctx)).message),
  );

  server.registerTool(
    'ledger_check',
    {
      description:
        'Before logging, look for entries that already say the same thing or the opposite. Returns the closest matches with their status. Cheap; use it when unsure whether something is already in the ledger.',
      inputSchema: { text: z.string().describe('The statement you are about to log.') },
    },
    async ({ text: t }) =>
      run(async (ctx) => {
        const matches = await ledger.check(t, ctx);
        if (!matches.length) return 'No similar entries.';
        return matches
          .map((m) => `${m.entry.id} [${statusLabel(m.entry)}] ${m.entry.text}  (similarity ${m.similarity.toFixed(2)}${m.contradiction ? ', possible contradiction' : ''})`)
          .join('\n');
      }),
  );

  server.registerTool(
    'ledger_declare',
    {
      description:
        'Call this before your first code change when you have nothing to log. Say in one line what the change relies on, or "nothing load-bearing". Cheap; it also returns any corrections a person has made. Not needed if you already logged an entry this session.',
      inputSchema: { note: z.string().max(280).optional().describe('One line: what this change relies on, or "nothing load-bearing".') },
    },
    async ({ note }) =>
      run(async (ctx) => {
        await ledger.declare(ctx.scope.project);
        return `Recorded${note?.trim() ? `: ${note.trim()}` : ''}. Nothing was added to the ledger.`;
      }),
  );

  return server;
}

export async function runMcp(ledger: Ledger): Promise<void> {
  const dir = projectDir();
  // Re-detect each call (cheap) so a branch switch mid-task is picked up.
  const server = buildServer(ledger, () => ({ scope: detectScope(dir), actor: { actor: 'agent', name: 'claude' } }));
  await server.connect(new StdioServerTransport());
}
