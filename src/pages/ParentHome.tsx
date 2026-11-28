import { Link } from 'react-router-dom';
import { useApp } from '../data/store';
import { useReview } from '../data/useReview';
import { useFresh } from '../components/LiveNotices';
import { Icon } from '../components/Icon';
import { Avatar, OfflineBanner, SkeletonRows } from '../components/ui';
import { balanceFor } from '../lib/balance';
import { relativeLabel } from '../lib/dates';
import { formatCents, formatSigned } from '../lib/money';
import { questIcon } from '../lib/questState';
import { weekStats } from '../lib/stats';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BAR_MAX = 48;

export function ParentHome() {
  const { me, data, loaded, online, kids } = useApp();
  const { review, approveAll } = useReview();
  const fresh = useFresh();
  const pending = data.completions.filter((c) => c.status === 'pending').sort((a, b) => b.submittedAt - a.submittedAt);
  const total = pending.reduce((n, c) => n + c.rewardCents, 0);
  const questById = new Map(data.quests.map((q) => [q.id, q]));
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  return (
    <>
      <header className="topbar">
        <div>
          <p className="t-small muted" style={{ fontWeight: 700 }}>{today}</p>
          <h1 className="t-h1">Hi, {me.name}</h1>
        </div>
        <Avatar name={me.name} style={{ background: 'var(--primary)', color: 'var(--on-primary)' }} />
      </header>
      <OfflineBanner online={online} />
      <main className="content" style={{ gap: 14 }}>
        {!loaded ? (
          <SkeletonRows n={3} />
        ) : (
          <>
            <section className="card" style={{ overflow: 'hidden' }} aria-labelledby="h-pending">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 14px 10px' }}>
                <h2 id="h-pending" className="t-h3" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  To check {pending.length > 0 && <span className="chip chip-danger">{pending.length}</span>}
                </h2>
                <Link to="/approvals" className="btn btn-sm btn-ghost">See all</Link>
              </div>
              <div style={{ borderTop: '1px solid var(--border)' }}>
                {pending.length === 0 && (
                  <div className="row" style={{ minHeight: 56, padding: '8px 14px' }}>
                    <div className="avatar" style={{ width: 36, height: 36, background: 'var(--success-soft)', color: 'var(--success)' }} aria-hidden="true"><Icon name="check" size={20} /></div>
                    <p className="grow t-small muted" style={{ fontWeight: 700 }}>All caught up — nothing to check.</p>
                  </div>
                )}
                {pending.slice(0, 3).map((c) => (
                  <div className={`row ${fresh.has(c.id) ? 'fresh' : ''}`} key={c.id} style={{ minHeight: 56, padding: '8px 10px 8px 14px' }}>
                    <div className="avatar" style={{ width: 36, height: 36 }} aria-hidden="true"><Icon name={questIcon(questById.get(c.questId))} size={20} /></div>
                    <div className="grow">
                      <p className="t-h3" style={{ fontSize: 15, lineHeight: '20px' }}>{c.questTitle}</p>
                      <p className="t-small muted">{c.kidName} · {relativeLabel(c.submittedAt)}</p>
                    </div>
                    <span className="num" style={{ fontWeight: 800, color: 'var(--gold-text)' }}>{formatCents(c.rewardCents)}</span>
                    <button className="icon-btn" style={{ color: 'var(--danger)' }} aria-label={`Reject ${c.questTitle}`} onClick={() => review(c, 'rejected')}><Icon name="x" /></button>
                    <button className="icon-btn" style={{ background: 'var(--success)', color: 'var(--on-success)', width: 40, height: 40 }} aria-label={`Approve ${c.questTitle}`} onClick={() => review(c, 'approved')}><Icon name="check" /></button>
                  </div>
                ))}
              </div>
              {pending.length > 0 && (
                <div style={{ padding: '12px 14px 14px' }}>
                  <button className="btn btn-success btn-block" onClick={() => approveAll(pending)}><Icon name="check" />Approve all · {formatCents(total)}</button>
                </div>
              )}
            </section>

            {kids.map((k) => (
              <KidCard key={k.uid} uid={k.uid} name={k.name} />
            ))}
          </>
        )}
        <Link to="/quests/new" className="btn btn-secondary btn-lg btn-block"><Icon name="plus" />New quest</Link>
      </main>
    </>
  );
}

function KidCard({ uid, name }: { uid: string; name: string }) {
  const { data } = useApp();
  const w = weekStats(uid, data);
  const max = Math.max(...w.days, 0);
  const headingId = `h-kid-${uid}`;
  const label = `Earned per day this week: ${w.days.map((c, i) => `${DAY_NAMES[i]} ${c > 0 ? formatCents(c) : '$0'}`).join(', ')}`;
  return (
    <section className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }} aria-labelledby={headingId}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Avatar name={name} />
        <div style={{ flex: 1 }}><h2 id={headingId} className="t-h3">{name}</h2><p className="t-small muted">Balance</p></div>
        <span className="t-h1 num">{formatCents(balanceFor(uid, data))}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        <div style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--success-soft)' }}>
          <p className="t-cap" style={{ color: 'var(--success)' }}>Earned this week</p>
          <p className="t-h2 num">{formatSigned(w.earnedCents)}</p>
        </div>
        <div style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--gold-soft)' }}>
          <p className="t-cap" style={{ color: 'var(--gold-text)' }}>Spent this week</p>
          <p className="t-h2 num">{formatSigned(-w.spentCents)}</p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6 }} role="img" aria-label={label}>
        {w.days.map((cents, i) => {
          const h = cents > 0 && max > 0 ? Math.max(8, Math.round((cents / max) * BAR_MAX)) : 4;
          return (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{ width: '100%', height: BAR_MAX, display: 'flex', alignItems: 'flex-end' }}>
                <div style={{ width: '100%', height: h, borderRadius: '6px 6px 2px 2px', background: cents > 0 ? 'var(--success)' : 'var(--surface-2)' }} />
              </div>
              <span className="t-small muted" style={{ fontSize: 12, lineHeight: '14px', fontWeight: 700 }}>{DAY_LETTERS[i]}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
