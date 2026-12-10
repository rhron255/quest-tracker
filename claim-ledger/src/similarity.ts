// Cheap text similarity for ledger_check: near-duplicates and likely
// contradictions (same content words, opposite negation). No embeddings in v1.

const STOP = new Set(
  'a an the is are was were be been being of to in on at by for with from and or as that this these those it its into than then so if we our you your i use uses used using has have had do does did can will would should could there their they them which who what when where how all any each also just only very per via'.split(
    ' ',
  ),
);
const NEGATIONS = new Set(['not', 'no', 'never', 'none', 'without', 'cannot', 'nothing', 'neither', 'nor', 'false', 'isnt', 'arent', 'doesnt', 'dont', 'didnt', 'wont', 'cant', 'wasnt', 'werent', 'hasnt', 'havent', 'lacks', 'missing']);

function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('es') && /(ss|sh|ch|x)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export interface Tokens {
  words: Set<string>;
  negated: boolean;
}

export function tokenize(text: string): Tokens {
  const raw = text
    .toLowerCase()
    .replace(/n't\b/g, 'nt')
    .replace(/[`'"]/g, '')
    .split(/[^a-z0-9_.\-/]+/)
    .map((w) => w.replace(/^[.\-/]+|[.\-/]+$/g, ''))
    .filter(Boolean);
  let neg = 0;
  const words = new Set<string>();
  for (const w of raw) {
    if (NEGATIONS.has(w)) {
      neg++;
      continue;
    }
    if (STOP.has(w)) continue;
    words.add(stem(w));
  }
  return { words, negated: neg % 2 === 1 };
}

export function similarity(a: Tokens, b: Tokens): number {
  if (!a.words.size || !b.words.size) return 0;
  let inter = 0;
  for (const w of a.words) if (b.words.has(w)) inter++;
  // Overlap relative to the smaller statement: a short restatement of a long
  // entry still counts as a near-duplicate.
  const jaccard = inter / (a.words.size + b.words.size - inter);
  const overlap = inter / Math.min(a.words.size, b.words.size);
  return Math.max(jaccard, overlap * 0.85);
}

export interface Match {
  similarity: number;
  contradiction: boolean;
}

export function compare(a: string, b: string): Match {
  const ta = tokenize(a);
  const tb = tokenize(b);
  const s = similarity(ta, tb);
  return { similarity: s, contradiction: s >= 0.5 && ta.negated !== tb.negated };
}
