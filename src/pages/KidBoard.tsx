import { useEffect, useRef, useState } from 'react';
import { useApp } from '../data/store';
import { useFeedback } from '../components/feedback';
import { QuestCard } from '../components/QuestCard';
import { RedeemSheet } from '../components/RedeemSheet';
import { Icon } from '../components/Icon';
import { EmptyState, OfflineBanner, SkeletonQuest } from '../components/ui';
import { balanceFor } from '../lib/balance';
import { formatCents } from '../lib/money';
import { questStateFor } from '../lib/questState';
import type { Quest } from '../types';

const ORDER = { avail: 0, rejected: 1, pending: 2, locked: 3 } as const;

export function KidBoard() {
  const { me, data, loaded, online, actions } = useApp();
  const { toast, guard } = useFeedback();
  const [celebrating, setCelebrating] = useState<Quest | null>(null);
  const [redeemOpen, setRedeemOpen] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const balance = balanceFor(me.uid, data);
  const quests = data.quests
    .filter((q) => q.active)
    .map((q) => ({ q, state: questStateFor(q, me.uid, data.completions) }))
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.q.title.localeCompare(b.q.title));
  const available = quests.filter((x) => x.state === 'avail' || x.state === 'rejected').length;

  const done = (q: Quest) => {
    guard(actions.submitCompletion(q));
    setCelebrating(q);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setCelebrating(null);
      toast('Sent to Mom & Dad for approval');
    }, 1700);
  };

  return (
    <>
      <header style={{ padding: '20px 20px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <h1 className="t-h1">Hi, {me.name}!</h1>
          {quests.length > 0 && (
            <span className="chip chip-primary"><Icon name="sparkle" />{available} {available === 1 ? 'quest' : 'quests'} today</span>
          )}
        </div>
        <div className="balance">
          <div className="coin lg" aria-hidden="true">$</div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <span className="lbl">My treasure</span>
            <span className="amt">{formatCents(balance)}</span>
          </div>
          <button className="btn btn-gold btn-lg" style={{ padding: '0 18px' }} onClick={() => setRedeemOpen(true)}>Redeem</button>
        </div>
      </header>
      <OfflineBanner online={online} />

      <main className="content" style={{ gap: 12 }}>
        {!loaded ? (
          <>
            <SkeletonQuest />
            <SkeletonQuest />
            <SkeletonQuest />
          </>
        ) : quests.length === 0 ? (
          <EmptyState icon="flag" title="No quests right now">Check back later — Mom or Dad will post new ones soon.</EmptyState>
        ) : (
          <>
            <h2 className="section-label">Quest board</h2>
            {quests.map(({ q, state }) => (
              <QuestCard key={q.id} quest={q} state={state} onDone={() => done(q)} />
            ))}
          </>
        )}
      </main>

      {celebrating && (
        <div className="celebrate" role="status" aria-live="polite" onClick={() => { window.clearTimeout(timer.current); setCelebrating(null); toast('Sent to Mom & Dad for approval'); }}>
          <div className="burst" aria-hidden="true">
            <span className="fly coin" style={{ '--dx': '-70px', '--dy': '-60px' } as React.CSSProperties} />
            <span className="fly coin" style={{ '--dx': '72px', '--dy': '-54px' } as React.CSSProperties} />
            <span className="fly coin" style={{ '--dx': '-80px', '--dy': '40px' } as React.CSSProperties} />
            <span className="fly coin" style={{ '--dx': '76px', '--dy': '50px' } as React.CSSProperties} />
            <span className="fly coin" style={{ '--dx': '0px', '--dy': '-86px' } as React.CSSProperties} />
            <div className="coin lg">$</div>
          </div>
          <div className="msg">
            <p className="t-h1">Quest complete!</p>
            <p className="t-body muted">+{formatCents(celebrating.rewardCents)} when a parent approves</p>
          </div>
        </div>
      )}

      {redeemOpen && (
        <RedeemSheet
          balanceCents={balance}
          onClose={() => setRedeemOpen(false)}
          onRedeem={(cents, note) => guard(actions.redeem(cents, note))}
        />
      )}
    </>
  );
}
