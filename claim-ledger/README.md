# Claim Ledger

A Claude Code plugin that gives the agent a structured, human-editable record of its assumptions, verified facts and conclusions. The agent writes to it through MCP tools. You review it in a side view (terminal or browser), and when you mark an entry false, the correction reaches the agent on its next tool call, without you typing a message.

```
A1 [refuted by Reviewer, critical] Failed attempts are counted per client IP
   note: "Limit per username, not per IP. Customers sit behind a shared NAT."
F1 [confirmed] Session timestamps are epoch seconds  (logs/sessions.jsonl)
C1 [stale <- A1] Login rate limiting is done  <- A1, F1
```

## Install

Requires Node 22.5 or later (it uses the built-in `node:sqlite`; there are no native modules and no `npm install` at install time).

```sh
claude plugin marketplace add ./claim-ledger        # this folder: it holds .claude-plugin/marketplace.json
claude plugin install claim-ledger@claim-ledger
```

That's the whole setup, and it works in any repo with no config. To try it for one session without installing, run `claude --plugin-dir ./claim-ledger/plugin`.

## The side view

The store lives at `~/.claude-ledger/ledger.db` (override with `LEDGER_DB`). A ledger is keyed by the repository's normalized `origin` remote (`git@github.com:Org/Repo.git` and `https://github.com/org/repo` both become `github.com/org/repo`), so every clone and worktree of a repo shares one ledger. A repo with no remote is keyed by its top-level directory, and a folder outside git by the folder itself. Set `LEDGER_PROJECT` to force a key. Run the commands below from inside the project the agent is working in:

| Command | What it does |
| --- | --- |
| `ledger tui` | Live terminal view. Run it in a split pane or tmux. Keys: `f` mark false (then a note), `c` confirm, `x` retract, `n` note, `a` add a fact, `/` filter, `enter` details, `r` show retracted, `q` quit. |
| `ledger web` | The same view at http://localhost:7357, updated live. Binds to 127.0.0.1 only. |
| `ledger view` | Print the compact view. |
| `ledger false A3 "we use opaque tokens"` | Script the same actions: also `confirm`, `retract`, `note`, `add`. |
| `/ledger` | Inside Claude Code: show the ledger in the session. |

`ledger` lives at `claim-ledger/plugin/bin/ledger`. Claude Code adds it to the agent's PATH, but not to your shell, so for your own terminal either symlink it (`ln -s "$PWD/claim-ledger/plugin/bin/ledger" ~/.local/bin/ledger`) or run `node claim-ledger/plugin/dist/ledger.mjs <command>`.

Each of your actions is recorded with you as the actor, so the agent's writes can never overwrite it. Refuting or retracting an entry marks everything that depends on it as `stale`, and un-refuting it restores them.

## Reset a project's ledger

```sh
ledger reset --yes            # in the repo; or: ledger reset --project /path/to/repo --yes
```

To remove everything, delete `~/.claude-ledger/`.

## How it works

```
agent ──MCP (stdio)──> ledger mcp ──┐
                                    ├── SQLite (WAL) ~/.claude-ledger/ledger.db
you ── ledger tui / ledger web ─────┤      entries + append-only event log
hooks ── ledger hook <event> ───────┘      (reads human events after the agent's cursor)
```

| Piece | Where |
| --- | --- |
| Seven MCP tools: `assume`, `fact`, `claim`, `ledger_view`, `ledger_update`, `ledger_check`, `ledger_declare` | `src/mcp.ts` |
| Rules: facts need a source, cascading staleness, human decisions win, dedup, delivery | `src/ledger.ts` |
| Storage behind one `Repository` interface, ready for a Postgres implementation | `src/types.ts`, `src/store-sqlite.ts` |
| Hooks | `src/hooks.ts`, `plugin/hooks/hooks.json` |
| Side views | `src/tui.ts`, `src/http.ts`, `src/page.ts` |
| Skill | `plugin/skills/claim-ledger/SKILL.md` |

Hooks print nothing unless there is something new:

| Hook | What it does |
| --- | --- |
| SessionStart (startup, resume, clear) | **Always on.** A short standing instruction (log beliefs before building on them; corrections arrive as `!` lines; how to load the tools), then a summary of the project's ledger if it has entries: critical open entries, human corrections, recent refutations. `LEDGER_STANDING=0` turns the standing text off. |
| SessionStart (compact) | Tells the agent to call `ledger_view`, because context was compacted. |
| UserPromptSubmit, PostToolUse | Undelivered human changes, if any. |
| PreToolUse (code writes) | **A gate.** Until the agent has made one ledger call this session (logged an entry, or called `ledger_declare` with "nothing load-bearing"), code writes are denied with a message saying what to call. It gives up after 3 denials (`LEDGER_GATE_MAX`) so a missing tool never traps the agent. `LEDGER_GATE=nudge` restores the old one-time reminder; `LEDGER_GATE=off` disables it. |
| PreCompact | Tells the compaction summary to keep ledger ids and human corrections. |
| Stop | Blocks once if a human changed the ledger while the agent was finishing, or if critical assumptions from this session are still unverified. |

Every ledger tool result also carries any pending human changes, so a correction lands on whichever comes first, a ledger call or the next hook.

## Changes from the spec, and why

| Spec | Built | Why |
| --- | --- | --- |
| PreCompact hook injects "call `ledger_view` after compaction" | PreCompact steers the compaction summary; `SessionStart` with the `compact` matcher injects the reminder | PreCompact cannot add context to the conversation (current hooks reference). |
| PostToolUse throttled to once every 20 s | No throttle by default (`LEDGER_POSTTOOL_THROTTLE_SECONDS` to enable) | The check takes about 80 ms, and a throttle would break "correction reaches the agent within one tool call". |
| "Hook output adds nothing to context when the ledger has no changes" | SessionStart always injects one short paragraph, even for an empty ledger. Every other hook stays silent without news | Relying on the skill alone was not deterministic: agents did not log. The text states the rule and tells the agent to load the deferred MCP tools with ToolSearch. |
| (none) | PreToolUse gate (was a one-time nudge) at the first code write | In trials, the skill and MCP instructions alone produced 0 ledger entries: the agent stated its key assumption only in the final message, too late to correct. With the nudge, entries were logged and, in the ratelimit run, refuted mid-run and acted on (anecdotal: n is 1-2 per cell). |
| Side view shares one HTTP API on the MCP server's process | `ledger web` and `ledger tui` are their own processes, over the same `humanActions` code and the same store | Each Claude session starts its own stdio MCP server, so a port per server would collide. One store shared through SQLite WAL is simpler, and moving to the shared server needs only the HTTP transport. |
| View filtered to project and branch | Project-wide; each entry records its branch, and the header shows the current one | Agents often create a branch mid-task, and strict branch filtering made their own entries vanish. Branch scoping belongs with the shared-server rules (feature-branch entries hidden until confirmed on the default branch). |
| `seen_by_agent_at` per entry | Kept, plus a per-project delivery cursor over the event log | Exactly-once delivery across hooks and tool results, including several changes to one entry. |
| `assume(text, importance, depends_on, paths)` | Adds optional `basis` (stored as evidence) | Agents put their reasons in the statement, which made entries long and hard to judge. |

## Development

```sh
cd claim-ledger
npm install
npm run check        # typecheck, unit + integration tests, bundle into plugin/dist/ledger.mjs
claude plugin validate ./plugin
```

`plugin/dist/ledger.mjs` is committed, because installed plugins don't run a build. Rebuild it after changing `src/`.

## Benchmark

See [bench/README.md](bench/README.md): scenario repos with planted traps, five arms (baseline, ledger plugin, chat, hook-only control, false-correction variants) sharing one correction text, hidden tests, a "logged before first edit" metric, and paired statistics.
