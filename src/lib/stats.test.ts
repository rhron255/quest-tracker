import { describe, expect, it } from 'vitest';
import { questStats, startOfWeek, weekStats } from './stats';
import type { Adjustment, Completion, Redemption } from '../types';

// Saturday Nov 28 2026, 3pm local. The week started Sunday Nov 22.
const now = new Date(2026, 10, 28, 15, 0).getTime();
const day = (d: number, h = 12) => new Date(2026, 10, d, h, 0).getTime();

const c = (over: Partial<Completion>): Completion => ({
  id: Math.random().toString(), questId: 'q1', questTitle: 'Q', rewardCents: 50, kidUid: 'sam', kidName: 'Sam',
  status: 'approved', submittedAt: day(27), reviewedAt: day(27), ...over,
});

describe('questStats', () => {
  it('counts approvals, pay, rejections and last done for one quest', () => {
    const s = questStats('q1', [
      c({ submittedAt: day(20) }),
      c({ submittedAt: day(27) }),
      c({ status: 'rejected' }),
      c({ status: 'pending' }),
      c({ questId: 'q2', rewardCents: 999 }),
    ]);
    expect(s).toEqual({ approvedCount: 2, paidCents: 100, rejectedCount: 1, lastDoneAt: day(27) });
  });
  it('is empty for an unused quest', () => {
    expect(questStats('nope', [c({})])).toEqual({ approvedCount: 0, paidCents: 0, rejectedCount: 0, lastDoneAt: null });
  });
});

describe('startOfWeek', () => {
  it('is Sunday midnight', () => {
    expect(startOfWeek(now)).toBe(new Date(2026, 10, 22, 0, 0).getTime());
    expect(startOfWeek(new Date(2026, 10, 22, 0, 0).getTime())).toBe(new Date(2026, 10, 22).getTime());
  });
});

describe('weekStats', () => {
  const adj = (createdAt: number, amountCents: number): Adjustment => ({ id: 'a', kidUid: 'sam', amountCents, reason: '', by: 'ron', createdAt });
  const red = (createdAt: number, amountCents: number): Redemption => ({ id: 'r', kidUid: 'sam', amountCents, createdAt });

  it('buckets approved earnings by the day they were approved, Sunday first', () => {
    const w = weekStats('sam', {
      completions: [
        c({ submittedAt: day(21, 23), reviewedAt: day(22, 8), rewardCents: 75 }), // submitted Sat before, approved Sun
        c({ reviewedAt: day(23), rewardCents: 100 }),
        c({ reviewedAt: day(28), rewardCents: 50 }),
        c({ reviewedAt: day(28), rewardCents: 25, status: 'pending' }),
        c({ reviewedAt: day(28), rewardCents: 25, status: 'rejected' }),
        c({ reviewedAt: day(20), rewardCents: 500 }), // last week
        c({ reviewedAt: day(28), rewardCents: 500, kidUid: 'other' }),
      ],
      adjustments: [adj(day(26), 200), adj(day(26), -50)],
      redemptions: [red(day(25), 500), red(day(15), 300)],
    }, now);
    expect(w.days).toEqual([75, 100, 0, 0, 150, 0, 50]);
    expect(w.earnedCents).toBe(375);
    expect(w.spentCents).toBe(500);
  });
});
