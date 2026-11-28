const MINUS = '−';

/** 1250 → "$12.50"; -500 → "−$5.00" */
export function formatCents(cents: number): string {
  const abs = Math.abs(Math.round(cents));
  const s = '$' + (abs / 100).toFixed(2);
  return cents < 0 ? MINUS + s : s;
}

/** Always shows a sign: 50 → "+$0.50", -500 → "−$5.00" */
export function formatSigned(cents: number): string {
  return cents < 0 ? formatCents(cents) : '+' + formatCents(cents);
}

/**
 * Parses user input like "5", "5.5", "$0.75", "-0.50" into integer cents.
 * Returns null if it isn't a valid amount with at most two decimals.
 */
export function parseDollars(input: string, { allowNegative = false } = {}): number | null {
  let s = input.trim().replace(MINUS, '-');
  let neg = false;
  if (s.startsWith('-')) {
    neg = true;
    s = s.slice(1).trim();
  }
  if (s.startsWith('$')) s = s.slice(1);
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m || (m[1] === '' && !m[2])) return null;
  if (neg && !allowNegative) return null;
  const cents = Number(m[1] || '0') * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return neg ? -cents : cents;
}

/** 1250 → "12.50" for prefilling inputs */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}
