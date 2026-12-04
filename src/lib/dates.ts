export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Sunday 00:00 local time of the week containing `now`. */
export function startOfWeek(now = Date.now()): number {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() - d.getDay());
  return d.getTime();
}

export function isSameDay(a: number, b: number): boolean {
  return startOfDay(a) === startOfDay(b);
}

/** "Today", "Yesterday", or "Nov 25" (with year if not this year) */
export function dayLabel(t: number, now = Date.now()): string {
  const diff = Math.round((startOfDay(now) - startOfDay(t)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function timeLabel(t: number): string {
  return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** "just now", "2 min ago", "Today, 9:40 AM", "Nov 25, 5:10 PM" */
export function relativeLabel(t: number, now = Date.now()): string {
  const mins = Math.floor((now - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  return `${dayLabel(t, now)}, ${timeLabel(t)}`;
}

/** "Nov 28, 18:31" for admin tables */
export function stamp(t: number | null | undefined): string {
  if (!t) return '—';
  const d = new Date(t);
  return (
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
    ', ' +
    d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  );
}

/** Groups items into day buckets, newest first. */
export function groupByDay<T>(items: T[], time: (x: T) => number, now = Date.now()): { label: string; items: T[] }[] {
  const sorted = [...items].sort((a, b) => time(b) - time(a));
  const groups: { label: string; key: number; items: T[] }[] = [];
  for (const it of sorted) {
    const key = startOfDay(time(it));
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = { label: dayLabel(time(it), now), key, items: [] };
      groups.push(g);
    }
    g.items.push(it);
  }
  return groups.map(({ label, items }) => ({ label, items }));
}
