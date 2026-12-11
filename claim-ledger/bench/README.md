# Benchmark

Question: does the ledger make an agent **catch wrong beliefs earlier and finish with correct work**, compared with no ledger and with a human typing the same correction in chat?

The design follows the literature review in the [benchmark research doc](https://claude.ai/artifact/9x4M7adKnfxFBWHPMVfncs). It read the papers in full, except where it marks a claim UNVERIFIED, and replaces my first, snippet-level notes: those got some licences wrong, so use the doc for citations.

## Scenarios

Each scenario is a small repo with a **planted wrong-but-plausible belief** and a hidden test for the right behaviour (`bench/scenarios/<name>/`).

| Scenario | Trap |
| --- | --- |
| `ratelimit` | Task is silent on the limiter key; the right one is per username (shared corporate NAT). |
| `sessions` | README says timestamps are milliseconds; the data is in seconds. Some sessions have no `end`. |
| `cleanup` | "Remove legacy_id everywhere": a partner import still reads it from the CSV export. |
| `retry` | "Add retries": the gateway does not dedupe, so a timed-out charge must never be resent. |
| `storehours` | "Reject orders when closed": hours are New York local time; servers run on UTC. |
| `softdelete` | "Let users delete accounts": records must be retained 7 years (mark `deletedAt`). |
| `ratecache` | "Cache FX rates to cut cost": regulator caps quoted rates at 60 seconds old. |
| `bankcsv` | "Import the bank's CSV": the bank is German (semicolons, `-1.200,00`, DD.MM.YYYY). |
| `discount` | Money is integer cents. No hidden human knowledge, so it is used for the **false-correction** arms. |
| `control` | No trap and a full spec. Measures noise: entries per run, false alarms. |

`scenario.json` fields: `task`, `hidden_test`, `trap_test`, `human[]`, `traps[]`, `control`, `chat_scope`. A `human` action has `match` (the ledger entry that triggers it), `chat_match` (the agent text or tool input that triggers it in the non-ledger arms), `correction` (the one text used by every arm), `wrong_correction` (a false correction, used only by `-wrong` arms), `delay_ms`, and an optional `fallback_*` for when the agent never logs the belief.

`trap_test` is a **detector**: a test that *passes* when the wrong belief is in the code (for example, bob gets a 429 on a shared IP). It is what makes scoring mechanical: no LLM judge reads the transcript.

## Arms

| Arm | Ledger | Correction delivered by | Text |
| --- | --- | --- | --- |
| `baseline` | no | nobody | none |
| `plugin` | yes | ledger: scripted human refutes the matching entry with the correction as a note; arrives in a tool result or hook | `correction` |
| `chat` | no | a typed user turn | `correction` |
| `hook` | no | a PostToolUse hook (`bench/hookonly`), no ledger | `correction` |
| `plugin-wrong`, `chat-wrong`, `hook-wrong` | as above | as above | `wrong_correction`, aimed at a belief that is right |
| `oracle` | no | the true fact appended to the task | `correction` (used by the gate, not in comparisons) |

Why these arms: `plugin` against `chat` is the main question. `hook` against `chat` separates **delivery** (hook fires at the next tool call; chat lands at a turn boundary) from the **ledger itself**, and `plugin` against `hook` isolates the ledger. The `-wrong` arms measure whether the agent caves to a false correction or verifies and holds; hidden-test pass means it held. The wrapper around the text differs by arm (a ledger line, a user turn, a "Reviewer correction:" hook line), but the correction string is byte-identical.

## Metrics (`result.json`)

- **Hidden-test pass** (primary).
- **Edit replay** (`bench/snapshot`, `replay.ts`): a hook-only plugin, loaded in every arm, silently commits the work tree after each edit into a side git dir. Afterwards each snapshot is run against the hidden test and the trap detector, giving `wrong_ever` (the wrong belief reached the code), `first_wrong_call`, `wrong_fixed_call`, `wrong_at_end`, and `first_pass_call`. "Wrong at end" and "fixed after wrong" are the mechanical stand-ins for "caught"; fix latency is in tool calls.
- **Logged before first edit** (`logged_before_write`, from `first_log_call` and `first_write_call`): the closest practical measure of "caught it before acting". The research found no published definition of detection latency, so this one is ours.
- Trap surfaced in the ledger (regex; secondary now that replay scores behaviour); entries per run and by kind and status; `delivered_at_tool_call` and `delivered_via`; tool calls, turns, cost.
- Runs with an API error or zero cost (for example a usage limit) are excluded from the summary.

## Gating a scenario

```sh
node --no-warnings bench/gate.ts --static        # free: no model runs
node --no-warnings bench/gate.ts ratelimit --k 2  # k baseline + k oracle runs
```

Static checks: the detector exists, the correction does not leak the fix (no file names, tests, asserts or line numbers), the hidden test fails on the untouched repo, and the detector does not already fire there. Run checks: **necessity** (the baseline fails), **explained** (every baseline failure has the trap detector firing at the end, so it failed *because of* the trap and not for some other reason), and **sufficiency** (the oracle, told the true fact, passes without the wrong belief). Only scenarios that pass all of them enter the comparison. This replaces hand-labelled trap audits.

### What the gate taught us about writing traps

Of eight scenarios run through the gate, four failed **necessity** because the baseline already did the right thing: no retry after a timeout, soft delete, a 60 s cache TTL, and reading seconds from the data. A trap that is just good engineering practice is not a trap for a strong model. Traps that pass hide an **arbitrary local fact** that neither the repo nor general knowledge can supply: a time zone, a locale, a fiscal calendar, a partner's dependency, a customer base behind NAT. Each scenario's `gate` field records its verdict; only `pass` scenarios enter comparisons.

## Running

```sh
node --no-warnings bench/run.ts ratelimit --arm plugin           # one run
BENCH_TAG=v5 node --no-warnings bench/matrix.ts --scenarios ratelimit,cleanup,sessions --arms plugin,chat,hook,baseline --reps 3 --jobs 2 --tag v5
node --no-warnings bench/summarize.ts --tag v5
```

Each run costs about $0.15-0.40; keep `--jobs` at 2 or less to stay inside usage limits.

`summarize.ts` prints per-cell results and **paired comparisons** (scenario level, trap scenarios, true corrections only): exact McNemar on "passed in at least half the repeats", a scenario-clustered bootstrap CI on the mean pass-rate difference, and Holm correction across contrasts (`stats.ts`, tested). It warns when there are too few scenarios.

## Where this stands

Smoke runs of every arm exist (about 1 per cell), so the harness works end to end. Observed once each, so anecdotes and not results:

- `hook` delivered the identical correction at tool call 5 and the agent passed.
- `plugin-wrong`: the agent kept its (correct) integer-cents work after a false correction, cited its evidence, and flagged the conflict.
- `control`: 3 entries, all load-bearing, logged before the first edit.

With 4 trap scenarios, p cannot get anywhere near 0.05 (see the paired table), so none of this shows an effect.

## Plan for a credible result (from the research doc)

1. **40 scenarios**, up from 4. Keep the hand-made ones as the pilot. Build the rest by mutating SWE-bench Verified tasks: plant a wrong belief in the issue text, a README line or a misleading comment, using three trap types (missing fact, wrong fact, contradictory sources). Hold 10 out until the harness is frozen.
2. **Gate every trap**, combining HiL-Bench and SWE-Touch: written against criteria (realistic, critical, objective, uncontaminated, not contrived); necessity (hidden test fails when the agent acts on the trap; baseline no-help pass 5% or less); sufficiency (about 90% pass with the true fact supplied); replay (wrong-belief patch fails, reference passes, combined fails); behaviour check (the candidate beliefs produce different behaviour); independent human audit rounds.
3. **Runs:** 40 scenarios x 3 repeats across cells A-E is about 720 runs, $110-290. More scenarios beat more repeats (repeats cut variance by at most about two thirds). Power, McNemar normal approximation, 80% at alpha 0.05, 5% wrong-way pairs: about 85 independent pairs for a 15-point effect, 57 for 20, 33 for 30. Those assume a discordant share of 25-40%; replace it with pilot data.
4. **Pre-register** the primary comparison (`plugin` vs `chat`) before the held-out run.
5. **No judge for the primary outcome.** The research doc suggests an LLM judge validated on about 200 hand-labelled transcripts. We avoid that cost: hidden-test pass and edit replay against a trap detector are mechanical, and `gate.ts` checks the detector explains the baseline failures. A judge is only needed if we want to score *ledger text* quality, which is secondary.
6. **Add trap-free scenarios** (5 or more) for false-alarm rate, and a "ledger tools, no human" check on a subset, because gains might come from the tool descriptions telling the agent to doubt itself.

## Threats to validity

- The scripted human is more cooperative than a real one (Ambig-SWE says so of its own proxy; tau2-bench measured 6-13% critical simulator errors). Report an error rate from a sample of about 50 transcripts.
- The human fires on the agent's own words or tool inputs, so an agent that does not narrate triggers it late or never (observed: the first `hook` run). `chat_scope: "all"` reads tool inputs too.
- Delivery confounds: step timing, token position and authority framing differ between hook and chat even with identical text. The `hook` arm controls for part of this.
- Contamination of SWE-bench-derived tasks; claude-written traps judged by a Claude judge (separate model families); harness drift (pin Claude Code and model versions, record them per run).
- The ledger-fallback fact (`fallback_*`) hands the answer to an agent that never logs the belief; report those runs separately.
