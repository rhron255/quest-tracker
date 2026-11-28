import { useRef, useState } from 'react';
import { useApp } from '../data/store';
import { useReview } from '../data/useReview';
import { useFresh } from '../components/LiveNotices';
import { Icon } from '../components/Icon';
import { EmptyState, OfflineBanner, SkeletonRows } from '../components/ui';
import { relativeLabel } from '../lib/dates';
import { formatCents } from '../lib/money';
import { questIcon } from '../lib/questState';

export function ParentApprovals() {
  const { data, loaded, online, kids } = useApp();
  const { review, approveAll } = useReview();
  const fresh = useFresh();
  const pending = data.completions.filter((c) => c.status === 'pending').sort((a, b) => b.submittedAt - a.submittedAt);
  const total = pending.reduce((n, c) => n + c.rewardCents, 0);
  const questById = new Map(data.quests.map((q) => [q.id, q]));
  const kidLabel = kids.length === 1 ? kids[0].name : 'your kids';

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="t-h1">Approvals</h1>
          <p className="t-small muted">{pending.length === 0 ? 'Nothing waiting' : `${pending.length} waiting · ${formatCents(total)} total`}</p>
        </div>
        {pending.length > 0 && (
          <button className="btn btn-success" onClick={() => approveAll(pending)}><Icon name="check" />Approve all</button>
        )}
      </header>
      <OfflineBanner online={online} />
      <main className="content" style={{ gap: 12 }}>
        {!loaded ? (
          <SkeletonRows n={3} />
        ) : pending.length === 0 ? (
          <EmptyState icon="check" tone="success" title="All caught up">New quests {kidLabel} finishes will show up here.</EmptyState>
        ) : (
          <>
            {pending.map((c) => (
              <SwipeCard key={c.id} fresh={fresh.has(c.id)} onApprove={() => review(c, 'approved')} onReject={() => review(c, 'rejected')}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="avatar" aria-hidden="true"><Icon name={questIcon(questById.get(c.questId))} size={20} /></div>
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
            <p className="t-small muted" style={{ textAlign: 'center' }}>Swipe right to approve · left to reject</p>
          </>
        )}
      </main>
    </>
  );
}

const THRESHOLD = 96;

/** Card that approves on a right swipe and rejects on a left swipe (touch / pen only). */
function SwipeCard({ children, fresh, onApprove, onReject }: { children: React.ReactNode; fresh: boolean; onApprove: () => void; onReject: () => void }) {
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
    <div
      className={`swipe-track ${dx > 0 ? 'ok' : dx < 0 ? 'no' : ''} ${dx !== 0 ? 'dragging' : ''}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      {dx > 0 && <div className="reveal" aria-hidden="true"><Icon name="check" size={28} />Approve</div>}
      {dx < 0 && <div className="reveal" aria-hidden="true"><Icon name="x" size={28} />Reject</div>}
      <article className={`card ${fresh ? 'fresh' : ''}`} style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, transform: dx ? `translateX(${dx}px)` : undefined }}>
        {children}
      </article>
    </div>
  );
}
