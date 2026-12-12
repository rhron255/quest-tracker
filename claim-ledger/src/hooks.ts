// `ledger hook <event>`: reads the hook payload on stdin, prints context for
// Claude only when there is something new, and never fails the session.

import type { Ledger } from './ledger.ts';
import { sessionSummary, changesBlock, compactLine, sortForView } from './format.ts';
import { detectScope } from './scope.ts';

export interface HookInput {
  session_id?: string;
  cwd?: string;
  hook_event_name?: string;
  source?: string; // SessionStart: startup | resume | clear | compact
  tool_name?: string;
  stop_hook_active?: boolean;
  trigger?: string;
}

export interface HookOutput {
  /** JSON to print on stdout, or plain text, or nothing. */
  json?: Record<string, unknown>;
  text?: string;
}

const MAX_LINES = 40;

function clip(lines: string[]): string {
  if (lines.length <= MAX_LINES) return lines.join('\n');
  return [...lines.slice(0, MAX_LINES - 1), `… (${lines.length - MAX_LINES + 1} more lines; call ledger_view)`].join('\n');
}

function context(event: string, lines: string[]): HookOutput {
  return { json: { hookSpecificOutput: { hookEventName: event, additionalContext: clip(lines) } } };
}

export const STANDING =
  'Claim ledger is active for this project. Log load-bearing beliefs BEFORE you build on them, not in your final message: `assume` for something unverified you are acting on (importance "critical" if the task breaks when it is wrong), `fact` for something you checked (needs source and verdict), `claim` for a conclusion you report (needs depends_on). A person may correct entries while you work; corrections arrive as lines starting with "!" and override your beliefs, so re-plan and say in one line what changed. Your first code change is blocked until you make one ledger call: log an `assume`, or call `ledger_declare` with note "nothing load-bearing". Read the ledger with `ledger_view`. If the tools (MCP server "ledger") are not loaded yet, load them first with ToolSearch ("claim-ledger").';

export const GATE_DENY =
  'Claim ledger: before your first code change, make one ledger call. Log what this change relies on with `assume` (importance "critical" if the task breaks when it is wrong), or, if nothing is load-bearing, call `ledger_declare` with note "nothing load-bearing". Then repeat this edit. (If the ledger tools are not loaded, load them with ToolSearch "claim-ledger".)';

export const EDIT_NUDGE =
  'Claim ledger: you are about to change code and have not logged anything this session. If this change rests on something you have not verified (how code you have not read behaves, which reading of an ambiguous request you chose, an environment or data detail), log it now with `assume` (importance "critical" if the task breaks when it is wrong), so the user can correct it while you work. Skip this if nothing is load-bearing.';

const WRITE_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit)$/;
// Bash commands that modify files: redirects, in-place edits, scripted writes.
const WRITE_CMD = /(^|[^>&0-9])>>?\s*[^&\s]|\bsed\s+-i|\btee\b|\bwriteFileSync\b|\.write\(|open\([^)]*['"][wa]|\bperl\s+-[a-z]*i|\bpatch\b|\bgit\s+apply\b/;

export function isWrite(input: HookInput & { tool_input?: { command?: string } }): boolean {
  const name = input.tool_name ?? '';
  if (WRITE_TOOLS.test(name)) return true;
  if (name === 'Bash') {
    const cmd = String(input.tool_input?.command ?? '').replace(/2>&1|>\s*\/dev\/null|2>\s*\/dev\/null/g, '');
    return WRITE_CMD.test(cmd);
  }
  return false;
}

const REPLAN ='Before your next step: re-plan around these changes, do not rely on refuted or stale entries, and tell the user in one line what changed.';

export async function runHook(event: string, input: HookInput, ledger: Ledger, now = Date.now()): Promise<HookOutput> {
  const dir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const scope = detectScope(dir);
  const project = scope.project;
  const repo = ledger.repo;
  const sid = input.session_id || '';

  switch (event) {
    case 'session-start':
    case 'SessionStart': {
      const src = input.source || 'startup';
      if (sid && (src === 'startup' || src === 'clear' || !(await repo.getSession(sid)))) {
        await repo.saveSession({ session_id: sid, project, started_at: now, stop_nudged: null, last_post_tool_check: null });
      }
      const entries = await repo.list(project);
      const changes = await ledger.takeChanges(project);
      const text = sessionSummary(entries, changes, { project, branch: scope.branch, afterCompact: src === 'compact' });
      // Always on: the standing instructions go in even when the ledger is empty,
      // so the agent does not depend on the skill being triggered.
      if (process.env.LEDGER_STANDING === '0') return text ? context('SessionStart', text.split('\n')) : {};
      return context('SessionStart', [STANDING, ...(text ? text.split('\n') : [])]);
    }

    case 'user-prompt-submit':
    case 'UserPromptSubmit':
    case 'post-tool-use':
    case 'PostToolUse': {
      const isPost = event === 'post-tool-use' || event === 'PostToolUse';
      // The ledger's own tools already include pending changes in their results.
      if (isPost && input.tool_name && /claim-ledger|claim_ledger/.test(input.tool_name)) return {};
      if (isPost && sid) {
        const throttle = Number(process.env.LEDGER_POSTTOOL_THROTTLE_SECONDS ?? 0);
        if (throttle > 0) {
          const s = await repo.getSession(sid);
          if (s?.last_post_tool_check && now - s.last_post_tool_check < throttle * 1000) return {};
          await repo.saveSession({ ...(s ?? { session_id: sid, project, started_at: now, stop_nudged: null }), last_post_tool_check: now });
        }
      }
      const changes = await ledger.takeChanges(project);
      if (!changes.length) return {};
      return context(isPost ? 'PostToolUse' : 'UserPromptSubmit', ['Claim ledger:', ...changesBlock(changes), REPLAN]);
    }

    case 'pre-edit':
    case 'PreToolUse': {
      // Mode: deny (default) blocks the first code change until the agent has made a ledger call;
      // nudge only adds a one-time reminder; off does nothing.
      const mode = process.env.LEDGER_GATE ?? (process.env.LEDGER_EDIT_NUDGE === '0' ? 'off' : 'deny');
      if (mode === 'off' || !sid) return {};
      if (!isWrite(input)) return {};
      const session = (await repo.getSession(sid)) ?? { session_id: sid, project, started_at: now, stop_nudged: null, last_post_tool_check: null };
      const mine = (await repo.list(project)).filter((e) => e.created_by.actor === 'agent' && e.created_at >= session.started_at);
      if (mine.length || (await ledger.declaredAt(project)) >= session.started_at) return {};
      if (mode === 'nudge') {
        if (session.edit_nudged) return {};
        await repo.saveSession({ ...session, edit_nudged: now });
        return context('PreToolUse', [EDIT_NUDGE]);
      }
      // Never trap the agent: if the tools are unavailable it can still proceed after a few denials.
      const key = `gate:${sid}`;
      const denied = Number((await repo.getMeta(key)) ?? 0);
      if (denied >= Number(process.env.LEDGER_GATE_MAX ?? 3)) return {};
      await repo.setMeta(key, String(denied + 1));
      return { json: { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: GATE_DENY } } };
    }

    case 'pre-compact':
    case 'PreCompact': {
      // PreCompact cannot add context; its stdout steers the compaction summary.
      const live = (await repo.list(project)).filter((e) => e.status !== 'retracted');
      if (!live.length) return {};
      return {
        text:
          'This session uses a claim ledger (MCP tools assume, fact, claim, ledger_view, ledger_update). In the summary, keep the ledger ids (like A3, F7, C2) next to any belief, decision or conclusion they refer to, keep every human correction to the ledger verbatim, and end with: "Call ledger_view before continuing."',
      };
    }

    case 'stop':
    case 'Stop': {
      if (input.stop_hook_active) return {};
      if (process.env.LEDGER_STOP_CHECK === '0') return {};
      const changes = await ledger.takeChanges(project);
      if (changes.length) {
        return {
          json: {
            decision: 'block',
            reason: clip([
              'Claim ledger: a human changed the ledger while you were working. Check whether this changes your result before you finish:',
              ...changesBlock(changes),
              'If it does, fix the work; either way tell the user in one line how you took it into account.',
            ]),
          },
        };
      }
      if (!sid) return {};
      const session = await repo.getSession(sid);
      const since = session?.started_at ?? 0;
      const open = sortForView(
        (await repo.list(project, { status: ['open'] })).filter((e) => e.importance === 'critical' && e.kind !== 'fact' && e.created_at >= since),
      );
      if (!open.length) return {};
      const key = open.map((e) => e.id).join(',');
      if (session?.stop_nudged === key) return {};
      await repo.saveSession({ ...(session ?? { session_id: sid, project, started_at: since, last_post_tool_check: null }), stop_nudged: key });
      return {
        json: {
          decision: 'block',
          reason: clip([
            'Claim ledger: these critical assumptions are still unverified:',
            ...open.map(compactLine),
            'Verify each one now (then ledger_update it with a source), or state it to the user as an unverified assumption in your final answer.',
          ]),
        },
      };
    }

    default:
      return {};
  }
}

export async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}
