import { useRef, useState } from 'react';
import { useApp } from '../data/store';
import { useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import { Avatar, EmptyState, OfflineBanner, SkeletonRows } from '../components/ui';
import { relativeLabel } from '../lib/dates';
import { formatCents } from '../lib/money';
import type { Completion } from '../types';

export function ParentApprovals() {
  const { data, loaded, online, actions } = useApp();
  const { toast, guard } = useFeedback();
  const pending = data.completions.filter((c) => c.status === 'pending').sort((a, b) => b.submittedAt - a.submittedAt);

  const review = (c: Completion, status: 'approved' | 'rejected') => {
    guard(actions.review(c, status));
    toast(status === 'approved' ? `Approved · +${formatCents(c.rewardCents)} to ${c.kidName}` : `Rejected · ${c.questTitle}`, {
      action: { label: 'Undo', run: () => guard(actions.unreview(c)) },
    });
  };

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="t-h1">Approvals</h1>
          {pending.length > 0 && <p className="t-small muted">{pending.length} {pending.length === 1 ? 'quest' : 'quests'} waiting for you</p>}
        </div>
      </header>
      <OfflineBanner online={online} />
      <main className="content" style={{ gap: 12 }}>
        {!loaded ? (
          <SkeletonRows n={3} />
        ) : pending.length === 0 ? (
          <EmptyState icon="check" title="All caught up">No quests are waiting for approval right now.</EmptyState>
        ) : (
          <>
            {pending.map((c) => (
              <SwipeCard key={c.id} onApprove={() => review(c, 'approved')} onReject={() => review(c, 'rejected')}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Avatar name={c.kidName} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p className="t-h3">{c.questTitle}</p>
                    <p className="t-small muted">{c.kidName} · {relativeLabel(c.submittedAt)}</p>
                  </div>
                  <span className="chip chip-gold num" style={{ height: 30, fontSize: 14 }}>{formatCents(c.rewardCents)}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                  <button className="btn btn-danger-soft" onClick={() => review(c, 'rejected')}><Icon name="x" />Reject</button>
                  <button className="btn btn-success" onClick={() => review(c, 'approved')}><Icon name="check" />Approve</button>
                </div>
              </SwipeCard>
            ))}
            <p className="t-small muted" style={{ textAlign: 'center', paddingTop: 4 }}>Tip: swipe right to approve, left to reject</p>
          </>
        )}
      </main>
    </>
  );
}

const THRESHOLD = 110;

/** Card that approves on a right swipe and rejects on a left swipe (touch / pen only). */
function SwipeCard({ children, onApprove, onReject }: { children: React.ReactNode; onApprove: () => void; onReject: () => void }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const horizontal = useRef(false);

  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button')) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    horizontal.current = false;
  };
  const onMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!horizontal.current) {
      if (Math.abs(my) > 12) { start.current = null; return; }
      if (Math.abs(mx) > 12) { horizontal.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
    }
    if (horizontal.current) setDx(mx);
  };
  const onUp = () => {
    if (dx > THRESHOLD) onApprove();
    else if (dx < -THRESHOLD) onReject();
    start.current = null;
    horizontal.current = false;
    setDx(0);
  };

  return (
    <div className={`swipe ${dx !== 0 ? 'dragging' : ''}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      {dx > 0 && <div className="swipe-bg ok" aria-hidden="true"><Icon name="check" />&nbsp;Approve</div>}
      {dx < 0 && <div className="swipe-bg no" aria-hidden="true">Reject&nbsp;<Icon name="x" /></div>}
      <article className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, transform: `translateX(${dx}px)` }}>
        {children}
      </article>
    </div>
  );
}
