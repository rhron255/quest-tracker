// Paired statistics for small agent evals: exact McNemar and a
// scenario-clustered bootstrap CI (Miller 2024: cluster by item, pair arms).

/** Two-sided exact McNemar p from discordant counts: b = A pass / B fail, c = A fail / B pass. */
export function exactMcNemar(b: number, c: number): number {
  const n = b + c;
  if (n === 0) return 1;
  const k = Math.min(b, c);
  // P(X <= k) for X ~ Binomial(n, 0.5), doubled and capped at 1. Computed in log space.
  let logC = 0; // log C(n, 0)
  let cdf = 0;
  for (let i = 0; i <= k; i++) {
    if (i > 0) logC += Math.log(n - i + 1) - Math.log(i);
    cdf += Math.exp(logC - n * Math.LN2);
  }
  return Math.min(1, 2 * cdf);
}

/** Small seeded PRNG so reports are reproducible. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 95% percentile-bootstrap CI for the mean of per-scenario paired differences.
 * `diffs` has one entry per scenario (already averaged over that scenario's repeats),
 * so resampling scenarios keeps repeats and arms together.
 */
export function clusterBootstrapCI(diffs: number[], reps = 10000, seed = 1): [number, number] {
  if (!diffs.length) return [NaN, NaN];
  const rand = rng(seed);
  const means: number[] = [];
  for (let r = 0; r < reps; r++) {
    let sum = 0;
    for (let i = 0; i < diffs.length; i++) sum += diffs[Math.floor(rand() * diffs.length)];
    means.push(sum / diffs.length);
  }
  means.sort((a, b) => a - b);
  return [means[Math.floor(0.025 * reps)], means[Math.min(reps - 1, Math.floor(0.975 * reps))]];
}

export interface PairedResult {
  scenarios: number;
  meanDiff: number;
  ci: [number, number];
  b: number;
  c: number;
  p: number;
}

/**
 * Compare arm A with arm B. Each input maps scenario -> pass outcomes of its repeats.
 * Only scenarios present in both arms count. The binary McNemar outcome is "passed in
 * at least half the repeats"; the CI uses the mean pass rate difference.
 */
export function pairedCompare(a: Map<string, boolean[]>, b: Map<string, boolean[]>): PairedResult {
  const rate = (xs: boolean[]) => xs.filter(Boolean).length / xs.length;
  const diffs: number[] = [];
  let bOnly = 0;
  let cOnly = 0;
  for (const [sc, xa] of a) {
    const xb = b.get(sc);
    if (!xb?.length || !xa.length) continue;
    const ra = rate(xa);
    const rb = rate(xb);
    diffs.push(ra - rb);
    if (ra >= 0.5 && rb < 0.5) bOnly++;
    if (ra < 0.5 && rb >= 0.5) cOnly++;
  }
  const meanDiff = diffs.length ? diffs.reduce((x, y) => x + y, 0) / diffs.length : NaN;
  return { scenarios: diffs.length, meanDiff, ci: clusterBootstrapCI(diffs), b: bOnly, c: cOnly, p: exactMcNemar(bOnly, cOnly) };
}

/** Holm-adjusted p-values, in the input order. */
export function holm(ps: number[]): number[] {
  const idx = ps.map((p, i) => ({ p, i })).sort((x, y) => x.p - y.p);
  const out = new Array<number>(ps.length);
  let running = 0;
  idx.forEach(({ p, i }, rank) => {
    running = Math.max(running, Math.min(1, p * (ps.length - rank)));
    out[i] = running;
  });
  return out;
}
