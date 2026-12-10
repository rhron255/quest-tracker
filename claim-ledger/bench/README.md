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
- [Thinking-in-Bets](https://arxiv.org/abs/2610.34654): sycophancy under pushback. Counterpart to "do not argue" in the skill: the agent should not cave to a wrong correction either.
- [Memora](https://arxiv.org/abs/2604.20006) and [MemTrack](https://arxiv.org/abs/2510.01353): consistency of belief state under updates.

Citations come from search snippets; check the papers before quoting numbers.

## Next steps for a credible result

1. n >= 10 per cell (needs budget): current cells have 1-2 runs, so everything below is anecdote.
2. Add a **false-correction** scenario (the human is wrong) to test the skill's "do not argue" rule.
3. Add a **no-trap** scenario to measure noise (entries per task, needless Stop blocks).
4. Score "caught it before editing" from transcript order (assume logged before first write).
5. Replace regex trap matching with an LLM judge, validated on a hand-labelled sample.
