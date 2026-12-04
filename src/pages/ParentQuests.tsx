import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../data/store';
import { useFeedback } from '../components/feedback';
import { useFresh } from '../components/LiveNotices';
import { Icon } from '../components/Icon';
import { EmptyState, OfflineBanner, SkeletonRows } from '../components/ui';
import { dayLabel } from '../lib/dates';
import { centsToInput, formatCents, parseDollars } from '../lib/money';
import { activeQuestForTemplate, isDoneQuest, questIcon, questRepeat, QUEST_ICONS, QUEST_TEMPLATES, repeatLabel } from '../lib/questState';
import { questStats, type QuestStats } from '../lib/stats';
import type { QuestIcon } from '../types';

function statsLine(s: QuestStats): string {
  if (s.approvedCount === 0 && s.rejectedCount === 0) return 'Not done yet';
  let t = `Done ${s.approvedCount}× · ${formatCents(s.paidCents)} paid`;
  if (s.rejectedCount > 0) t += ` · ${s.rejectedCount} rejected`;
  return t;
}

// ---- list --------------------------------------------------------------------

export function ParentQuests() {
  const { data, loaded, online, actions } = useApp();
  const { toast, guard } = useFeedback();
  const fresh = useFresh();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const active = data.quests.filter((q) => q.active);
  const archived = data.quests.filter((q) => !q.active);
  const shown = (tab === 'active' ? active : archived).sort((a, b) => a.title.localeCompare(b.title));

  return (
    <>
      <header className="topbar">
        <h1 className="t-h1">Quests</h1>
        <Link className="btn btn-primary" to="/quests/new"><Icon name="plus" />New quest</Link>
      </header>
      <OfflineBanner online={online} />
      <main className="content">
        <div className="seg" role="tablist" aria-label="Show">
          <button className={tab === 'active' ? 'on' : ''} role="tab" aria-selected={tab === 'active'} onClick={() => setTab('active')}>Active · {active.length}</button>
          <button className={tab === 'archived' ? 'on' : ''} role="tab" aria-selected={tab === 'archived'} onClick={() => setTab('archived')}>Done & archived · {archived.length}</button>
        </div>
        {!loaded ? (
          <SkeletonRows n={4} />
        ) : shown.length === 0 ? (
          <EmptyState icon="flag" title={tab === 'active' ? 'No active quests' : 'Nothing done or archived'}>
            {tab === 'active' ? 'Tap “New quest” to post the first one.' : 'One-time quests land here once approved, with archived ones.'}
          </EmptyState>
        ) : (
          <div className="list">
            {shown.map((q) => {
              // one-time quests closed by approval are "Done" and get "Reopen"; hand-archived ones "Unarchive"
              const done = isDoneQuest(q, data.completions);
              return (
              <div className={`row ${fresh.has(q.id) ? 'fresh' : ''}`} key={q.id} style={{ padding: '10px 6px 10px 12px' }}>
                <div className="avatar" style={{ borderRadius: 12, width: 44, height: 44 }} aria-hidden="true"><Icon name={questIcon(q)} size={34} /></div>
                <Link to={`/quests/${q.id}`} className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 3, color: 'inherit', textDecoration: 'none' }}>
                  <span className="t-h3" style={{ fontSize: 16 }}>{q.title}</span>
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="chip chip-gold num">{formatCents(q.rewardCents)}</span>
                    {questRepeat(q) !== 'none' && <span className="chip chip-primary">{repeatLabel(questRepeat(q))}</span>}
                    {done && <span className="chip chip-success"><Icon name="check" />Done</span>}
                  </span>
                  <span className="t-small muted" style={{ fontSize: 13 }}>{statsLine(questStats(q.id, data.completions))}</span>
                </Link>
                <Link className="icon-btn" to={`/quests/new/blank?copy=${q.id}`} aria-label={`Add ${q.title} again`} title="Add this chore again">
                  <Icon name="copy" />
                </Link>
                <button
                  className="icon-btn"
                  aria-label={`${q.active ? 'Archive' : done ? 'Reopen' : 'Unarchive'} ${q.title}`}
                  title={q.active ? 'Archive' : done ? 'Reopen' : 'Unarchive'}
                  onClick={() => {
                    guard(actions.setQuestActive(q, !q.active));
                    toast(q.active ? `Archived “${q.title}”` : `“${q.title}” is back on the board`, {
                      action: { label: 'Undo', run: () => guard(actions.setQuestActive(q, q.active)) },
                    });
                  }}
                >
                  <Icon name={q.active ? 'archive' : 'unarchive'} />
                </button>
              </div>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}

// ---- chore picker -----------------------------------------------------------------

export function ParentQuestNew() {
  const { data } = useApp();
  // active quests that aren't one of the built-in chores (those have their own "Add this chore again")
  const yours = data.quests
    .filter((q) => q.active && !QUEST_TEMPLATES.some((t) => activeQuestForTemplate(t, [q])))
    .sort((a, b) => a.title.localeCompare(b.title));
  return (
    <>
      <header className="topbar" style={{ paddingBottom: 4 }}>
        <Link className="icon-btn" to="/quests" aria-label="Back to quests" style={{ marginLeft: -10 }}><Icon name="back" /></Link>
        <h1 className="t-h2" style={{ flex: 1 }}>New quest</h1>
      </header>
      <main className="content" style={{ gap: 12, paddingTop: 6 }}>
        <Link
          to="/quests/new/blank"
          className="card"
          style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none', color: 'inherit', border: '2px dashed var(--primary)', background: 'var(--primary-soft)', boxShadow: 'none' }}
        >
          <div className="avatar" style={{ background: 'var(--primary)', color: 'var(--on-primary)', borderRadius: 12 }} aria-hidden="true"><Icon name="plus" size={30} /></div>
          <div style={{ flex: 1 }}><p className="t-h3">Start from scratch</p><p className="t-small muted">Any title, icon and reward</p></div>
          <Icon name="chevron" size={20} style={{ color: 'var(--primary)' }} />
        </Link>
        <h2 className="section-label">Or pick a common chore</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {QUEST_TEMPLATES.map((t, i) => {
            const existing = activeQuestForTemplate(t, data.quests);
            const newFromTemplate = `/quests/new/blank?template=${i}`;
            return (
              <div key={t.title} className="card" style={{ display: 'flex', flexDirection: 'column', boxShadow: 'none', overflow: 'hidden' }}>
                <Link
                  // an already-added chore opens the existing quest; "Add this chore again" below makes a copy
                  to={existing ? `/quests/${existing.id}` : newFromTemplate}
                  aria-label={existing ? `${t.title}, already added. Edit it` : `${t.title}, ${formatCents(t.rewardCents)}`}
                  style={{ padding: 12, flex: 1, display: 'flex', flexDirection: 'column', gap: 8, textDecoration: 'none', color: 'inherit', opacity: existing ? 0.55 : 1 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div className="avatar" style={{ borderRadius: 12 }} aria-hidden="true"><Icon name={t.icon} size={30} /></div>
                    {existing && <span className="chip chip-neutral" style={{ height: 22 }}>Added</span>}
                  </div>
                  <span className="t-h3" style={{ fontSize: 15, lineHeight: '20px' }}>{t.title}</span>
                  <span className="t-small" style={{ fontWeight: 800, color: 'var(--gold-text)' }}>{formatCents(t.rewardCents)}</span>
                </Link>
                {existing && (
                  <Link
                    to={newFromTemplate}
                    className="btn btn-sm btn-ghost"
                    aria-label={`Add ${t.title} again`}
                    style={{ borderTop: '1px solid var(--border)', borderRadius: 0, whiteSpace: 'normal', minHeight: 44, textAlign: 'center', fontSize: 13, gap: 4, padding: '0 6px' }}
                  >
                    <Icon name="plus" size={14} />Add this chore again
                  </Link>
                )}
              </div>
            );
          })}
        </div>
        <p className="help" style={{ textAlign: 'center' }}>Picking one fills in the title, icon and a suggested reward. You can change anything.</p>
        {yours.length > 0 && (
          <>
            <h2 className="section-label">Or add one of your quests again</h2>
            <div className="list">
              {yours.map((q) => (
                <Link key={q.id} to={`/quests/new/blank?copy=${q.id}`} className="row" aria-label={`Add ${q.title} again`} style={{ color: 'inherit', textDecoration: 'none', padding: '10px 12px' }}>
                  <div className="avatar" style={{ borderRadius: 12 }} aria-hidden="true"><Icon name={questIcon(q)} size={26} /></div>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="t-h3" style={{ fontSize: 15, lineHeight: '20px' }}>{q.title}</span>
                    <span className="t-small" style={{ fontWeight: 800, color: 'var(--gold-text)' }}>{formatCents(q.rewardCents)}</span>
                  </span>
                  <span className="t-small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 800, color: 'var(--primary)' }}>
                    <Icon name="copy" size={18} />Add again
                  </span>
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}

// ---- create / edit form ----------------------------------------------------------------

export function ParentQuestForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { data, loaded, kids, actions } = useApp();
  const { toast, guard } = useFeedback();
  const existing = id ? data.quests.find((q) => q.id === id) : undefined;
  const templateParam = params.get('template'); // Number(null) would be 0, the first template
  const template = !id && templateParam !== null ? QUEST_TEMPLATES[Number(templateParam)] : undefined;
  // "Add this chore again" from an existing quest: /quests/new/blank?copy=<questId>
  const source = !id ? data.quests.find((q) => q.id === params.get('copy')) : undefined;
  const base = existing ?? source;

  const [title, setTitle] = useState(base?.title ?? template?.title ?? '');
  const [desc, setDesc] = useState(base?.description ?? '');
  const [icon, setIcon] = useState<QuestIcon | 'flag'>(base ? questIcon(base) : template?.icon ?? 'flag');
  const [reward, setReward] = useState(base ? centsToInput(base.rewardCents) : template ? centsToInput(template.rewardCents) : '');
  // one-time unless "Repeatable" is ticked; the period is remembered while it's unticked
  const [repeatable, setRepeatable] = useState(base ? questRepeat(base) !== 'none' : false);
  const [period, setPeriod] = useState<'daily' | 'weekly'>(base && questRepeat(base) === 'weekly' ? 'weekly' : 'daily');
  const [tried, setTried] = useState(false);

  if (id && !existing) {
    return (
      <main className="content">
        {loaded ? <EmptyState icon="flag" title="Quest not found"><Link to="/quests">Back to quests</Link></EmptyState> : <SkeletonRows />}
      </main>
    );
  }

  const cents = parseDollars(reward);
  const titleErr = tried && !title.trim();
  const rewardErr = tried && !(cents && cents > 0);
  const kidName = kids.length === 1 ? kids[0].name : 'a kid';
  const stats = existing ? questStats(existing.id, data.completions) : null;
  const copyOf = source ?? (template ? activeQuestForTemplate(template, data.quests) : undefined);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!title.trim() || !cents || cents <= 0) return;
    guard(actions.saveQuest(existing?.id, { title, description: desc, icon, rewardCents: cents, repeat: repeatable ? period : 'none', active: existing?.active ?? true }));
    toast(existing ? 'Quest saved' : `“${title.trim()}” is on the board`);
    nav('/quests');
  };

  const archive = () => {
    if (!existing) return;
    guard(actions.setQuestActive(existing, !existing.active));
    toast(existing.active ? `Archived “${existing.title}”` : `“${existing.title}” is back on the board`);
    nav('/quests');
  };

  return (
    <form style={{ display: 'contents' }} onSubmit={save} noValidate>
      <header className="topbar" style={{ paddingBottom: 4 }}>
        <Link className="icon-btn" to={existing ? '/quests' : '/quests/new'} aria-label={existing ? 'Back to quests' : 'Back to chore picker'} style={{ marginLeft: -10 }}><Icon name="back" /></Link>
        <h1 className="t-h2" style={{ flex: 1 }}>{existing ? 'Edit quest' : 'New quest'}</h1>
        {existing && <span className={`chip ${existing.active ? 'chip-success' : 'chip-neutral'}`}>{existing.active ? 'Active' : isDoneQuest(existing, data.completions) ? 'Done' : 'Archived'}</span>}
      </header>
      <main className="content" style={{ gap: 14, paddingTop: 6 }}>
        {stats && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <div style={{ padding: '8px 10px', borderRadius: 12, background: 'var(--surface-2)' }}><p className="t-h3 num">{stats.approvedCount}×</p><p className="t-small muted" style={{ fontSize: 12 }}>done</p></div>
            <div style={{ padding: '8px 10px', borderRadius: 12, background: 'var(--surface-2)' }}><p className="t-h3 num">{formatCents(stats.paidCents)}</p><p className="t-small muted" style={{ fontSize: 12 }}>paid out</p></div>
            <div style={{ padding: '8px 10px', borderRadius: 12, background: 'var(--surface-2)' }}><p className="t-h3">{stats.lastDoneAt ? dayLabel(stats.lastDoneAt) : 'Never'}</p><p className="t-small muted" style={{ fontSize: 12 }}>last done</p></div>
          </div>
        )}
        {copyOf && (
          <p className="help" role="note" style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--primary-soft)', color: 'var(--text)' }}>
            You already have “{copyOf.title}”. Saving adds it again as a separate quest. Change the title if you want to tell them apart.
          </p>
        )}
        <div className="field">
          <span className="label" id="icon-label">Icon</span>
          <div role="group" aria-labelledby="icon-label" style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0, 1fr))', gap: 6 }}>
            {QUEST_ICONS.map((ic) => (
              <button type="button" key={ic} className="icon-pick" aria-pressed={icon === ic} aria-label={`${ic} icon`} onClick={() => setIcon(icon === ic ? 'flag' : ic)}>
                <Icon name={ic} />
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="qt-title">Title</label>
          <input id="qt-title" className={`input ${titleErr ? 'error' : ''}`} value={title} maxLength={60} placeholder="Do the dishes" onChange={(e) => setTitle(e.target.value)} aria-invalid={titleErr} />
          {titleErr && <p className="help error" role="alert">Give the quest a title.</p>}
        </div>
        <div className="field">
          <label htmlFor="qt-desc">Description <span className="muted" style={{ fontWeight: 600 }}>(optional)</span></label>
          <input id="qt-desc" className="input" value={desc} maxLength={140} placeholder="Plates and cups into the dishwasher" onChange={(e) => setDesc(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="qt-reward">Reward</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <span style={{ position: 'absolute', left: 14, top: 12, fontWeight: 800, color: 'var(--text-3)' }} aria-hidden="true">$</span>
              <input id="qt-reward" className={`input num ${rewardErr ? 'error' : ''}`} inputMode="decimal" placeholder="0.50" value={reward} onChange={(e) => setReward(e.target.value)} style={{ paddingLeft: 30 }} aria-invalid={rewardErr} />
            </div>
            <button type="button" className="btn btn-secondary" style={{ padding: '0 12px' }} onClick={() => setReward(centsToInput(25))}>$0.25</button>
            <button type="button" className="btn btn-secondary" style={{ padding: '0 12px' }} onClick={() => setReward(centsToInput(100))}>$1</button>
          </div>
          {rewardErr && <p className="help error" role="alert">Enter a reward like 0.50.</p>}
        </div>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 16px', boxShadow: 'none' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
            <input type="checkbox" className="check" checked={repeatable} onChange={(e) => setRepeatable(e.target.checked)} aria-describedby="repeat-help" />
            <span style={{ flex: 1 }}>
              <span className="t-h3" style={{ display: 'block' }}>Repeatable</span>
              <span className="help" id="repeat-help" style={{ display: 'block' }}>
                {!repeatable
                  ? `One time: it leaves the board once a parent approves it.`
                  : period === 'daily'
                    ? `Comes back every day. Locked after ${kidName} does it, until tomorrow.`
                    : `Comes back every week. Locked after ${kidName} does it, until Sunday.`}
              </span>
            </span>
          </label>
          {repeatable && (
            <div className="seg" role="radiogroup" aria-label="Repeats">
              {(['daily', 'weekly'] as const).map((p) => (
                <button type="button" key={p} role="radio" aria-checked={period === p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>
                  {p === 'daily' ? 'Daily' : 'Weekly'}
                </button>
              ))}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
          {existing && (
            <button type="button" className="btn btn-secondary" style={{ flex: 'none' }} onClick={archive}>
              <Icon name={existing.active ? 'archive' : 'unarchive'} />
              {existing.active ? 'Archive' : isDoneQuest(existing, data.completions) ? 'Reopen' : 'Unarchive'}
            </button>
          )}
          <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>Save quest</button>
        </div>
      </main>
    </form>
  );
}
