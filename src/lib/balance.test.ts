import { describe, expect, it } from 'vitest';
import { balanceFor, breakdownFor, findIssues } from './balance';
import type { Adjustment, Completion, Redemption } from '../types';

const c = (id: string, rewardCents: number, status: Completion['status'], kidUid = 'sam'): Completion => ({
  id, questId: 'q', questTitle: 'Q', rewardCents, kidUid, kidName: 'Sam', status, submittedAt: 0,
});
const r = (id: string, amountCents: number, kidUid = 'sam'): Redemption => ({ id, kidUid, amountCents, createdAt: 0 });
const a = (id: string, amountCents: number, kidUid = 'sam'): Adjustment => ({ id, kidUid, amountCents, reason: '', by: 'ron', createdAt: 0 });

const records = {
  completions: [c('1', 100, 'approved'), c('2', 75, 'pending'), c('3', 25, 'rejected'), c('4', 50, 'approved'), c('5', 999, 'approved', 'other')],
  redemptions: [r('r1', 500), r('r2', 100, 'other')],
  adjustments: [a('a1', 500), a('a2', -50)],
};

describe('breakdownFor', () => {
  it('counts only approved completions, plus adjustments, minus redemptions', () => {
    const b = breakdownFor('sam', records);
    expect(b.approvedCents).toBe(150);
    expect(b.approvedCount).toBe(2);
    expect(b.adjustmentsCents).toBe(450);
    expect(b.redeemedCents).toBe(500);
    expect(b.redeemedCount).toBe(1);
    expect(b.balanceCents).toBe(100);
  });
  it('earned − spent always equals the balance', () => {
    const b = breakdownFor('sam', records);
    expect(b.earnedCents).toBe(600);
    expect(b.spentCents).toBe(500);
    expect(b.earnedCents - b.spentCents).toBe(b.balanceCents);
    expect(balanceFor('sam', records)).toBe(b.balanceCents);
  });
  it('is zero with no records', () => {
    expect(balanceFor('nobody', records)).toBe(0);
  });
});

describe('findIssues', () => {
  it('is empty for clean data', () => {
    expect(findIssues('sam', records)).toEqual([]);
  });
  it('flags bad amounts and negative balances', () => {
    const issues = findIssues('sam', { ...records, completions: [c('x', 1.5, 'approved')], redemptions: [r('y', 900)] });
    expect(issues).toContain('Completion x has an invalid reward');
    expect(issues).toContain('Balance is negative');
  });
});
