import type { Adjustment, Completion, Redemption } from '../types';

export interface BalanceBreakdown {
  approvedCents: number;
  approvedCount: number;
  adjustmentsCents: number;
  adjustmentsCount: number;
  redeemedCents: number;
  redeemedCount: number;
  /** approved + adjustments ("Earned all time") */
  earnedCents: number;
  /** redemptions ("Spent all time") */
  spentCents: number;
  /** earned − spent */
  balanceCents: number;
}

export interface Records {
  completions: Completion[];
  redemptions: Redemption[];
  adjustments: Adjustment[];
}

function sum<T>(xs: T[], f: (x: T) => number): number {
  return xs.reduce((n, x) => n + (Number(f(x)) || 0), 0);
}

export function breakdownFor(kidUid: string, r: Records): BalanceBreakdown {
  const approved = r.completions.filter((c) => c.kidUid === kidUid && c.status === 'approved');
  const adjustments = r.adjustments.filter((a) => a.kidUid === kidUid);
  const redemptions = r.redemptions.filter((x) => x.kidUid === kidUid);

  const approvedCents = sum(approved, (c) => c.rewardCents);
  const adjustmentsCents = sum(adjustments, (a) => a.amountCents);
  const redeemedCents = sum(redemptions, (x) => x.amountCents);
  const earnedCents = approvedCents + adjustmentsCents;
  return {
    approvedCents,
    approvedCount: approved.length,
    adjustmentsCents,
    adjustmentsCount: adjustments.length,
    redeemedCents,
    redeemedCount: redemptions.length,
    earnedCents,
    spentCents: redeemedCents,
    balanceCents: earnedCents - redeemedCents,
  };
}

export function balanceFor(kidUid: string, r: Records): number {
  return breakdownFor(kidUid, r).balanceCents;
}

/**
 * Data problems the Admin page flags: values that would make the computed
 * balance wrong or surprising. Empty array = "Matches".
 */
export function findIssues(kidUid: string, r: Records): string[] {
  const issues: string[] = [];
  const notCents = (n: unknown) => typeof n !== 'number' || !Number.isInteger(n);
  for (const c of r.completions) {
    if (c.kidUid !== kidUid) continue;
    if (notCents(c.rewardCents) || c.rewardCents < 0) issues.push(`Completion ${c.id} has an invalid reward`);
    if (!['pending', 'approved', 'rejected'].includes(c.status)) issues.push(`Completion ${c.id} has unknown status "${c.status}"`);
  }
  for (const x of r.redemptions) {
    if (x.kidUid !== kidUid) continue;
    if (notCents(x.amountCents) || x.amountCents <= 0) issues.push(`Redemption ${x.id} has an invalid amount`);
  }
  for (const a of r.adjustments) {
    if (a.kidUid !== kidUid) continue;
    if (notCents(a.amountCents)) issues.push(`Adjustment ${a.id} has an invalid amount`);
  }
  if (breakdownFor(kidUid, r).balanceCents < 0) issues.push('Balance is negative');
  return issues;
}
