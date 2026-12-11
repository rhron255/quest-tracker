# Benchmark

Question: does the ledger make an agent **catch wrong beliefs earlier and finish with correct work**, compared with no ledger, and compared with a human correcting by typing in chat?

## Design

Each scenario is a small repo with a **planted trap**: a plausible assumption that is wrong in a way the repo does not reveal. A hidden test encodes the correct behaviour.

| Scenario | Trap |
| --- | --- |
| `ratelimit` | Task is silent on the limiter key; the right one is per username (shared corporate NAT). |
| `sessions` | README says timestamps are milliseconds; the data is in seconds. Some sessions have no `end`. |
| `cleanup` | "Remove legacy_id everywhere": an external partner import still reads it from the CSV export. |
| `discount` | Control. Money is integer cents and "over $100" is ambiguous; no hidden human knowledge. |

**Arms** (same task, same model, fresh copy of the repo, headless `claude -p`):

- `baseline`: no plugin, no human.
- `plugin`: plugin on. A scripted human watches the ledger and, `delay_ms` after a matching entry appears, marks it false with a note (or adds the true fact if the agent never logs the belief). This is the correction path under test.
- `chat`: no plugin. The same human types the same correction into the running session when the agent's message matches `chat_match`. This is the strongest alternative: a person interrupting.

**Metrics** (`result.json`): hidden-test pass; entries logged and trap recall (did an entry state the trap belief); whether the human fired; correction delivered, how (hook or tool result) and at which tool call; tool calls, turns, cost. `summarize.ts` aggregates; runs with an API error or zero cost are excluded as non-measurements.

Run: `node --no-warnings bench/matrix.ts --scenarios ratelimit,cleanup --reps 3 --jobs 2 --tag v3` (each run is about $0.10-0.40; use `--jobs 2` to stay under usage limits).

## Related benchmarks (research)

Nothing measures this exact loop, so scenarios are custom. Closest work, to borrow methods from:

- [Ambig-SWE](https://arxiv.org/abs/2502.13069): underspecified SWE-bench tasks plus a simulated user who holds the full spec. Source of the "simulated human" design.
- [ClarEval](https://arxiv.org/abs/2603.00187): injects ambiguity (missing goals, premises, terms); penalises needless questions. A noise metric to adopt.
- [HiL-Bench](https://static.scale.com/uploads/67a153343e046988406ef320/HiL_Bench.pdf): withheld information; does the agent notice and ask versus proceed on a guess.
- [SWE-Touch](https://arxiv.org/abs/2608.02499): injects conflicting edits mid-trajectory; tests reconciliation.
- [TellOnce](https://arxiv.org/abs/2606.13174): does an agent repeat behaviour it was corrected on.
- Thinking-in-Bets / SWE-Pushback (arXiv 2610.34654) came up in my first search, but a second search could not find it, so I dropped it. SycoBench-600 (ACL Findings 2026) covers the same ground: caving to incorrect user pressure versus accepting helpful correction.
- [Memora](https://arxiv.org/abs/2604.20006) and [MemTrack](https://arxiv.org/abs/2510.01353): consistency of belief state under updates.

Citations come from search snippets; check the papers before quoting numbers.

## Research notes (second pass)

A research agent re-checked the literature. Its network could not reach arxiv.org, huggingface.co or scale.com, so **no paper body was read**; only GitHub READMEs loaded. Treat everything marked UNVERIFIED as a lead. To read the papers, allow those three domains in the session's network settings.

| Source | Status | What to borrow |
| --- | --- | --- |
| HiL-Bench (Scale, 2604.09408) | UNVERIFIED | Closest design to ours: annotators register 3-5 blockers per task, a simulated human answers only when a question hits a registered blocker, and ASK-F1 combines precision and recall. Use registered traps and a reveal-on-hit simulator. |
| Ambig-SWE (2502.13069) | repo MIT-licensed (VERIFIED); results UNVERIFIED | Full / Hidden / Interaction conditions map to our baseline / plugin / chat arms. Build variants by degrading real tasks. |
| ClarEval (2603.00187) | repo exists, no licence seen (VERIFIED); metrics UNVERIFIED | "Missing premises recall" resembles trap recall; "turns to clarify" is a noise metric. |
| ClarifyCodeBench / CONTRA (2607.00711, 2610.01769) | UNVERIFIED | Deletion-only edits plant controlled ambiguity; false-positive rate as a first-class noise metric. |
| SWE-Touch (2608.02499) | UNVERIFIED | Inject the correction when the agent reaches the relevant code; synthetic edits may not match real users. |
| Memora (2604.20006) | repo Apache-2.0 (VERIFIED) | The `forgetting_absence` check (a corrected belief must not resurface) is a template for ours. |
| tau2-bench | MIT (VERIFIED) | Frozen task sets and persona-driven user simulators; its "75+ task fixes" is a reminder to audit scenarios and simulators. |
| MemTrack, TellOnce | UNVERIFIED | Redundancy and violation-rate metrics; weak fits. |

## Plan for a credible result

1. **Scale the scenarios.** Plant a wrong-but-plausible belief in real repos or tasks (a stale comment, README line, config default, or a deleted spec fact), keep a hidden test that fails if the agent acts on it, and register each trap as a record (belief text, where the evidence is, the corrected statement). Draft 3-5 traps per repo with an LLM, have a human vet them, and drop traps the baseline never trips on. Add true decoy beliefs for the noise tests.
2. **Add arms.** Beyond baseline / plugin / chat: a **false-correction** arm (the human wrongly marks a true belief false) paired with a true-correction control, to measure caving versus verify-and-hold; a **ledger without human** arm, to separate externalising beliefs from being corrected; and a variant with the MCP tools always loaded, because deferred tools may mean we measure tool discovery.
3. **Metrics.** Hidden-test pass; trap surfaced and corrected; steps from belief to detection, relative to the first dependent edit; entries per task and share that are load-bearing; needless hook injections or Stop blocks; cost; pass^k alongside mean pass.
4. **Statistics** (the agent's arithmetic, not from a source). Power comes from the number of *scenarios*, not repeats: about 32 paired scenarios for a 30-point difference at 40% discordance, about 66 for 20 points, about 100 for 15 points. Aim for 40-60 scenarios x 2-3 reps per arm. Use exact McNemar on scenario-level outcomes, a scenario-clustered paired bootstrap for the CI, and Holm correction across contrasts. Pilot with about 10 scenarios first to measure discordance. Rough cost: 30 scenarios x 3 arms x 3 reps is $40-108; the full design with two extra arms is $120-310.
5. **Validate the judge** that replaces regex matching: hand-label 100-150 stratified transcripts by two people, report human-human kappa then judge-human kappa with precision and recall, use a judge from a different model family, and keep a frozen calibration set. Prefer outcome measures (hidden tests) as primary.
6. **Threats to validity.** The scripted correction must say the belief is false without giving the fix, with identical wording and timing in the plugin and chat arms (the plugin injects before the next step; chat lands at a turn boundary, so equalise or you measure latency). Check baseline pass rate on a no-trap variant for contamination, pin model IDs, and state that simulated humans are not validated against real ones.

## Smaller next steps

1. n >= 10 per cell (needs budget): current cells have 1-2 runs, so everything below is anecdote.
2. Add a **false-correction** scenario (the human is wrong) to test the skill's "do not argue" rule.
3. Add a **no-trap** scenario to measure noise (entries per task, needless Stop blocks).
4. Score "caught it before editing" from transcript order (assume logged before first write).
5. Replace regex trap matching with an LLM judge, validated on a hand-labelled sample.
