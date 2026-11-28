import { useApp } from '../data/store';
import { useFeedback } from '../components/feedback';
import { Icon, type IconName } from '../components/Icon';
import { Avatar, EmptyState, OfflineBanner, SkeletonRows } from '../components/ui';
import { balanceFor } from '../lib/balance';
import { groupByDay, timeLabel } from '../lib/dates';
import { formatCents, formatSigned } from '../lib/money';
import type { Redemption } from '../types';

interface Entry {
  id: string;
  t: number;
  icon: IconName;
  tone: 'success' | 'danger' | 'gold' | 'neutral';
  title: string;
  sub: string;
  amount: React.ReactNode;
  redemption?: Redemption;
}

const toneStyle = {
  success: { background: 'var(--success-soft)', color: 'var(--success)' },
  danger: { background: 'var(--danger-soft)', color: 'var(--danger)' },
  gold: { background: 'var(--gold-soft)', color: 'var(--gold-text)' },
  neutral: { background: 'var(--surface-2)', color: 'var(--text-2)' },
};

export function ParentLedger() {
  const { data, loaded, online, kids, nameOf, actions } = useApp();
  const { confirm, toast, guard } = useFeedback();
  const multiKid = kids.length > 1;
  const kidName = (uid: string) => nameOf(uid);
  const who = (uid: string) => (multiKid ? `${kidName(uid)} · ` : '');

  const entries: Entry[] = [
    ...data.completions
      .filter((c) => c.status !== 'pending')
      .map((c): Entry => ({
        id: c.id,
        t: c.reviewedAt ?? c.submittedAt,
        icon: c.status === 'approved' ? 'check' : 'x',
        tone: c.status === 'approved' ? 'success' : 'danger',
        title: c.questTitle,
        sub: `${who(c.kidUid)}${c.status === 'approved' ? 'Approved' : 'Rejected'} by ${nameOf(c.reviewedBy)} · ${timeLabel(c.reviewedAt ?? c.submittedAt)}`,
        amount: c.status === 'approved' ? <span className="amt-pos">{formatSigned(c.rewardCents)}</span> : <span className="num muted" style={{ fontWeight: 800 }}>$0.00</span>,
      })),
    ...data.redemptions.map((r): Entry => ({
      id: r.id,
      t: r.createdAt,
      icon: 'gift',
      tone: 'gold',
      title: 'Redeemed',
      sub: `${who(r.kidUid)}${r.note ? `“${r.note}” · ` : ''}${timeLabel(r.createdAt)}`,
      amount: <span className="amt-neg">{formatSigned(-r.amountCents)}</span>,
      redemption: r,
    })),
    ...data.adjustments.map((a): Entry => ({
      id: a.id,
      t: a.createdAt,
      icon: 'edit',
      tone: 'neutral',
      title: 'Adjustment',
      sub: `${who(a.kidUid)}${a.reason || 'No reason'} · by ${nameOf(a.by)}`,
      amount: <span className={a.amountCents < 0 ? 'amt-neg' : 'amt-pos'}>{formatSigned(a.amountCents)}</span>,
    })),
  ];
  const groups = groupByDay(entries, (e) => e.t);

  const undo = async (r: Redemption) => {
    const ok = await confirm({
      title: 'Undo this redemption?',
      body: `${formatCents(r.amountCents)} goes back to ${kidName(r.kidUid)}'s balance and the redemption is removed from their history.`,
      confirmLabel: 'Undo',
    });
    if (!ok) return;
    guard(actions.undoRedemption(r));
    toast(`${formatCents(r.amountCents)} returned to ${kidName(r.kidUid)}`);
  };

  return (
    <>
      <header className="topbar"><h1 className="t-h1">Ledger</h1></header>
      <OfflineBanner online={online} />
      <main className="content" style={{ gap: 8 }}>
        {kids.map((k) => (
          <div className="balance" style={{ padding: '12px 14px' }} key={k.uid}>
            <Avatar name={k.name} style={{ background: 'var(--surface)', color: 'var(--primary)' }} />
            <div style={{ flex: 1 }}><span className="lbl">{k.name}'s balance</span></div>
            <span className="t-h1 num">{formatCents(balanceFor(k.uid, data))}</span>
          </div>
        ))}
        {!loaded ? (
          <SkeletonRows n={4} />
        ) : entries.length === 0 ? (
          <EmptyState icon="ledger" title="No activity yet">Approved quests, redemptions and adjustments show up here.</EmptyState>
        ) : (
          groups.map((g) => (
            <section key={g.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 className="section-label">{g.label}</h2>
              <div className="list">
                {g.items.map((e) => (
                  <div className="row" key={e.id}>
                    <div className="avatar" style={toneStyle[e.tone]}><Icon name={e.icon} size={20} /></div>
                    <div className="grow"><p className="t-h3" style={{ fontSize: 16 }}>{e.title}</p><p className="t-small muted">{e.sub}</p></div>
                    {e.redemption ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                        {e.amount}
                        <button className="btn btn-sm btn-ghost" style={{ minHeight: 32, padding: '0 6px' }} onClick={() => undo(e.redemption!)}>
                          <Icon name="undo" size={16} />Undo
                        </button>
                      </div>
                    ) : (
                      e.amount
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </main>
    </>
  );
}
