import { useApp } from '../data/store';
import { Icon } from '../components/Icon';
import { Coin, EmptyState, OfflineBanner, SkeletonRows } from '../components/ui';
import { SignOutButton } from '../components/SignOutButton';
import { breakdownFor } from '../lib/balance';
import { groupByDay, timeLabel } from '../lib/dates';
import { formatCents, formatSigned } from '../lib/money';

type Item =
  | { kind: 'quest'; id: string; t: number; title: string; cents: number; status: 'pending' | 'approved' | 'rejected' }
  | { kind: 'redeem'; id: string; t: number; note?: string; cents: number }
  | { kind: 'adjust'; id: string; t: number; reason: string; cents: number };

export function KidHistory() {
  const { me, data, loaded, online } = useApp();
  const b = breakdownFor(me.uid, data);
  const items: Item[] = [
    ...data.completions.filter((c) => c.kidUid === me.uid).map((c): Item => ({ kind: 'quest', id: c.id, t: c.submittedAt, title: c.questTitle, cents: c.rewardCents, status: c.status })),
    ...data.redemptions.filter((r) => r.kidUid === me.uid).map((r): Item => ({ kind: 'redeem', id: r.id, t: r.createdAt, note: r.note, cents: r.amountCents })),
    ...data.adjustments.filter((a) => a.kidUid === me.uid).map((a): Item => ({ kind: 'adjust', id: a.id, t: a.createdAt, reason: a.reason, cents: a.amountCents })),
  ];
  const groups = groupByDay(items, (x) => x.t);

  return (
    <>
      <header className="topbar">
        <h1 className="t-h1">My History</h1>
        <span className="chip chip-gold num" style={{ height: 36, fontSize: 15, padding: '0 12px' }}><Coin size="sm" />{formatCents(b.balanceCents)}</span>
      </header>
      <OfflineBanner online={online} />
      <main className="content" style={{ gap: 8 }}>
        {!loaded ? (
          <SkeletonRows n={4} />
        ) : items.length === 0 ? (
          <EmptyState icon="history" title="Nothing here yet">Finish your first quest and it'll show up here.</EmptyState>
        ) : (
          <>
            <section aria-label="All-time totals" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginBottom: 4 }}>
              <div className="card" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 2, background: 'var(--success-soft)', borderColor: 'transparent', boxShadow: 'none' }}>
                <span className="t-cap" style={{ color: 'var(--success)' }}>Earned all time</span>
                <span className="t-h1 num">{formatCents(b.earnedCents)}</span>
                <span className="t-small muted">{b.approvedCount} {b.approvedCount === 1 ? 'quest' : 'quests'} done</span>
              </div>
              <div className="card" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 2, background: 'var(--gold-soft)', borderColor: 'transparent', boxShadow: 'none' }}>
                <span className="t-cap" style={{ color: 'var(--gold-text)' }}>Spent all time</span>
                <span className="t-h1 num">{formatCents(b.spentCents)}</span>
                <span className="t-small muted">{b.redeemedCount} {b.redeemedCount === 1 ? 'redemption' : 'redemptions'}</span>
              </div>
            </section>
            {groups.map((g) => (
              <section key={g.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h2 className="section-label">{g.label}</h2>
                <div className="list">
                  {g.items.map((it) => (
                    <HistoryRow key={it.id} it={it} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
        <SignOutButton />
      </main>
    </>
  );
}

function HistoryRow({ it }: { it: Item }) {
  const right = (amt: React.ReactNode, chip: React.ReactNode) => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>{amt}{chip}</div>
  );
  if (it.kind === 'redeem') {
    return (
      <div className="row">
        <div className="avatar" style={{ background: 'var(--gold-soft)', color: 'var(--gold-text)' }}><Icon name="gift" size={22} /></div>
        <div className="grow">
          <p className="t-h3">Redeemed</p>
          <p className="t-small muted">{it.note ? `“${it.note}”` : timeLabel(it.t)}</p>
        </div>
        {right(<span className="amt-neg">{formatSigned(-it.cents)}</span>, <span className="chip chip-gold">Redeemed</span>)}
      </div>
    );
  }
  if (it.kind === 'adjust') {
    return (
      <div className="row">
        <div className="avatar" style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}><Icon name="sparkle" size={22} /></div>
        <div className="grow">
          <p className="t-h3">{it.reason || 'Adjustment'}</p>
          <p className="t-small muted">{timeLabel(it.t)}</p>
        </div>
        {right(<span className={it.cents < 0 ? 'amt-neg' : 'amt-pos'}>{formatSigned(it.cents)}</span>, <span className="chip chip-neutral">{it.cents < 0 ? 'Correction' : 'Bonus'}</span>)}
      </div>
    );
  }
  return (
    <div className="row">
      <div className="avatar"><Icon name="flag" size={22} /></div>
      <div className="grow">
        <p className="t-h3">{it.title}</p>
        <p className="t-small muted">{timeLabel(it.t)}</p>
      </div>
      {it.status === 'approved' && right(<span className="amt-pos">{formatSigned(it.cents)}</span>, <span className="chip chip-success">Approved</span>)}
      {it.status === 'pending' && right(<span className="num muted" style={{ fontWeight: 800 }}>{formatSigned(it.cents)}</span>, <span className="chip chip-pending">Pending</span>)}
      {it.status === 'rejected' && right(<span className="num muted" style={{ fontWeight: 800, textDecoration: 'line-through' }}>{formatSigned(it.cents)}</span>, <span className="chip chip-danger">Try again</span>)}
    </div>
  );
}
