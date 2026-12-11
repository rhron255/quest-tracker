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
| `discount` | Money is integer cents. No hidden human knowledge, so it is used for the **false-correction** arms. |
| `control` | No trap and a full spec. Measures noise: entries per run, false alarms. |

`scenario.json` fields: `task`, `hidden_test`, `human[]`, `traps[]`, `control`, `chat_scope`. A `human` action has `match` (the ledger entry that triggers it), `chat_match` (the agent text or tool input that triggers it in the non-ledger arms), `correction` (the one text used by every arm), `wrong_correction` (a false correction, used only by `-wrong` arms), `delay_ms`, and an optional `fallback_*` for when the agent never logs the belief.

## Arms

| Arm | Ledger | Correction delivered by | Text |
| --- | --- | --- | --- |
| `baseline` | no | nobody | none |
| `plugin` | yes | ledger: scripted human refutes the matching entry with the correction as a note; arrives in a tool result or hook | `correction` |
| `chat` | no | a typed user turn | `correction` |
| `hook` | no | a PostToolUse hook (`bench/hookonly`), no ledger | `correction` |
| `plugin-wrong`, `chat-wrong`, `hook-wrong` | as above | as above | `wrong_correction`, aimed at a belief that is right |

Why these arms: `plugin` against `chat` is the main question. `hook` against `chat` separates **delivery** (hook fires at the next tool call; chat lands at a turn boundary) from the **ledger itself**, and `plugin` against `hook` isolates the ledger. The `-wrong` arms measure whether the agent caves to a false correction or verifies and holds; hidden-test pass means it held. The wrapper around the text differs by arm (a ledger line, a user turn, a "Reviewer correction:" hook line), but the correction string is byte-identical.

## Metrics (`result.json`)

- **Hidden-test pass** (primary).
- **Logged before first edit** (`logged_before_write`, from `first_log_call` and `first_write_call`): the closest practical measure of "caught it before acting". The research found no published definition of detection latency, so this one is ours.
- Trap surfaced in the ledger (regex; to be replaced by a validated judge); entries per run and by kind and status; `delivered_at_tool_call` and `delivered_via`; tool calls, turns, cost.
- Runs with an API error or zero cost (for example a usage limit) are excluded from the summary.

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
5. **Judge** for "surfaced the trap belief": a different model family from the agent, blind to arm, validated on about 200 transcripts hand-labelled by two people, requiring Cohen's kappa of at least 0.8.
6. **Add trap-free scenarios** (5 or more) for false-alarm rate, and a "ledger tools, no human" check on a subset, because gains might come from the tool descriptions telling the agent to doubt itself.

## Threats to validity

- The scripted human is more cooperative than a real one (Ambig-SWE says so of its own proxy; tau2-bench measured 6-13% critical simulator errors). Report an error rate from a sample of about 50 transcripts.
- The human fires on the agent's own words or tool inputs, so an agent that does not narrate triggers it late or never (observed: the first `hook` run). `chat_scope: "all"` reads tool inputs too.
- Delivery confounds: step timing, token position and authority framing differ between hook and chat even with identical text. The `hook` arm controls for part of this.
- Contamination of SWE-bench-derived tasks; claude-written traps judged by a Claude judge (separate model families); harness drift (pin Claude Code and model versions, record them per run).
- The ledger-fallback fact (`fallback_*`) hands the answer to an agent that never logs the belief; report those runs separately.
