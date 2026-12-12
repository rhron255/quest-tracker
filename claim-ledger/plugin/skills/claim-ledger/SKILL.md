---
name: claim-ledger
description: Keep an explicit, human-correctable ledger of the load-bearing assumptions, verified facts and conclusions behind a coding task, using the claim-ledger MCP tools (assume, fact, claim, ledger_view, ledger_update, ledger_check, ledger_declare). Use when about to change code based on a guess, choose between readings of an ambiguous request, rely on an unchecked environment or data detail, or report a root cause or "done"; and whenever a tool result or hook shows human changes to the ledger (lines starting with "!").
---

# Claim ledger

A person watches this ledger in a side view and can mark entries false, confirm them, or add notes while you work. Their changes reach you in tool results and hook messages. Log a belief **before** you build on it: a guess logged early can be corrected in seconds, but one you only mention in your final message costs a rework.

## When to write

**`assume`**: before you act on something you have not checked.
- You are about to edit code based on how something "probably" works, without having read it.
- The request is ambiguous and you picked one reading (which key, which unit, inclusive or exclusive, which file). Log the reading you chose.
- You rely on an environment or data detail (version, config, format, units) that you have not seen.

Use `importance: "critical"` when the task breaks if the entry is wrong. Put the reason in `basis`, not in `text`.

**`fact`**: when a file read, command output, test run or doc settles something the task depends on. Give a `source` (`"src/auth.ts:42"`, `"npm test"`, a URL) and a `verdict` (true if the statement holds, false if not). If the fact settles an existing assumption, call `ledger_update` on that entry (`status: "confirmed"` or `"refuted"`, with `source`) rather than logging a new one.

**`claim`**: when you tell the user a conclusion (a root cause, "this is safe", "done"). Set `depends_on` to the ids it rests on, and log it before your final message.

## How to write an entry

One short statement that someone can judge true or false at a glance, such as `Failed logins are counted per client IP`. Do not write `I'll implement rate limiting using a map keyed by IP because...`. Aim for under 120 characters.

## When to read

Call `ledger_view` at the start of a task in a project that may already have entries, after context compaction, and before an irreversible step or your final report.

## When a human changes the ledger

Lines starting with `!` are a person's corrections, and they override your beliefs.
1. Re-plan before your next step. Entries marked stale depended on something refuted, so re-check them before you rely on them.
2. Log the corrected belief (for example `assume` "Failed logins are counted per username") and redo the affected work.
3. Tell the user in one line what changed and what you did about it.
4. Do not argue. If a correction looks mistaken (its note agrees with your entry, or it contradicts a fact you checked), follow the safer reading, say so in one line, and ask. If you have new evidence, log it as a `fact`.

## Do not log

Trivia, restatements of the user's words, plan steps, or anything the task does not rest on. A typical task has about 2–10 entries. For a trivial task, zero entries is fine, but your first code change is blocked until you make one ledger call: call `ledger_declare` with "nothing load-bearing" when there is nothing to log.
