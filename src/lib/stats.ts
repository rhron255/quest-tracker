import type { Completion } from '../types';
import type { Records } from './balance';
import { startOfDay } from './dates';

export interface QuestStats {
  approvedCount: number;
  paidCents: number;
  rejectedCount: number;
  /** submittedAt of the latest approved completion */
  lastDoneAt: number | null;
}

/** Per-quest totals, computed from completions (nothing extra is stored). */
export function questStats(questId: string, completions: Completion[]): QuestStats {
  let approvedCount = 0;
  let paidCents = 0;
  let rejectedCount = 0;
  let lastDoneAt: number | null = null;
  for (const c of completions) {
    if (c.questId !== questId) continue;
    if (c.status === 'approved') {
      approvedCount++;
      paidCents += Number(c.rewardCents) || 0;
      if (lastDoneAt === null || c.submittedAt > lastDoneAt) lastDoneAt = c.submittedAt;
    } else if (c.status === 'rejected') {
      rejectedCount++;
    }
  }
  return { approvedCount, paidCents, rejectedCount, lastDoneAt };
}

/** Sunday 00:00 local time of the week containing `now`. */
export function startOfWeek(now = Date.now()): number {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() - d.getDay());
  return d.getTime();
}

export interface WeekStats {
  /** Σ earned per day, Sunday → Saturday */
  days: number[];
  earnedCents: number;
  spentCents: number;
}

/**
 * This week's activity for one kid (weeks run Sunday → Saturday, local time).
 * Earned = approved completions (dated when approved) + adjustments, the same
 * definition as "Earned all time". Spent = redemptions.
 */
export function weekStats(kidUid: string, r: Records, now = Date.now()): WeekStats {
  const start = startOfWeek(now);
  const days = [0, 0, 0, 0, 0, 0, 0];
  const add = (t: number, cents: number) => {
    if (t < start) return;
    const day = Math.floor((startOfDay(t) - start) / 86400000 + 0.5); // +0.5 absorbs DST shifts
    if (day >= 0 && day < 7) days[day] += cents;
  };
  for (const c of r.completions) {
    if (c.kidUid === kidUid && c.status === 'approved') add(c.reviewedAt ?? c.submittedAt, Number(c.rewardCents) || 0);
  }
  for (const a of r.adjustments) {
    if (a.kidUid === kidUid) add(a.createdAt, Number(a.amountCents) || 0);
  }
  let spentCents = 0;
  for (const x of r.redemptions) {
    if (x.kidUid === kidUid && x.createdAt >= start && x.createdAt < start + 7 * 86400000) spentCents += Number(x.amountCents) || 0;
  }
  return { days, earnedCents: days.reduce((a, b) => a + b, 0), spentCents };
}
