import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../data/store';
import { useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import { EmptyState, OfflineBanner, SkeletonRows } from '../components/ui';
import { centsToInput, formatCents, parseDollars } from '../lib/money';

export function ParentQuests() {
  const { data, loaded, online, actions } = useApp();
  const { toast, guard } = useFeedback();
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
          <button className={tab === 'archived' ? 'on' : ''} role="tab" aria-selected={tab === 'archived'} onClick={() => setTab('archived')}>Archived · {archived.length}</button>
        </div>
        {!loaded ? (
          <SkeletonRows n={4} />
        ) : shown.length === 0 ? (
          <EmptyState icon="flag" title={tab === 'active' ? 'No active quests' : 'Nothing archived'}>
            {tab === 'active' ? 'Tap “New quest” to post the first one.' : 'Archived quests show up here.'}
          </EmptyState>
        ) : (
          <div className="list">
            {shown.map((q) => (
              <div className="row" key={q.id}>
                <div className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <p className="t-h3">{q.title}</p>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="chip chip-gold num">{formatCents(q.rewardCents)}</span>
                    {q.oncePerDay && <span className="chip chip-primary">Once a day</span>}
                  </div>
                </div>
                <Link className="icon-btn" to={`/quests/${q.id}`} aria-label={`Edit ${q.title}`}><Icon name="edit" /></Link>
                <button
                  className="icon-btn"
                  aria-label={`${q.active ? 'Archive' : 'Unarchive'} ${q.title}`}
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
            ))}
          </div>
        )}
      </main>
    </>
  );
}

const PRESETS = [25, 50, 100, 200];

export function ParentQuestForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, loaded, kids, actions } = useApp();
  const { toast, guard } = useFeedback();
  const existing = id ? data.quests.find((q) => q.id === id) : undefined;

  const [title, setTitle] = useState(existing?.title ?? '');
  const [desc, setDesc] = useState(existing?.description ?? '');
  const [reward, setReward] = useState(existing ? centsToInput(existing.rewardCents) : '');
  const [once, setOnce] = useState(existing?.oncePerDay ?? false);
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

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!title.trim() || !cents || cents <= 0) return;
    guard(actions.saveQuest(existing?.id, { title, description: desc, rewardCents: cents, oncePerDay: once, active: existing?.active ?? true }));
    toast(existing ? 'Quest saved' : `“${title.trim()}” is on the board`);
    nav('/quests');
  };

  return (
    <form style={{ display: 'contents' }} onSubmit={save} noValidate>
      <header className="topbar" style={{ paddingBottom: 8 }}>
        <Link className="icon-btn" to="/quests" aria-label="Back to quests" style={{ marginLeft: -10 }}><Icon name="back" /></Link>
        <h1 className="t-h2" style={{ flex: 1 }}>{existing ? 'Edit quest' : 'New quest'}</h1>
        {existing && <span className={`chip ${existing.active ? 'chip-success' : 'chip-neutral'}`}>{existing.active ? 'Active' : 'Archived'}</span>}
      </header>
      <main className="content" style={{ gap: 18, paddingTop: 8 }}>
        <div className="field">
          <label htmlFor="qt-title">Title</label>
          <input id="qt-title" className={`input ${titleErr ? 'error' : ''}`} value={title} maxLength={60} placeholder="Do the dishes" onChange={(e) => setTitle(e.target.value)} aria-invalid={titleErr} />
          {titleErr && <p className="help error" role="alert">Give the quest a title.</p>}
        </div>
        <div className="field">
          <label htmlFor="qt-desc">Description <span className="muted" style={{ fontWeight: 600 }}>(optional)</span></label>
          <textarea id="qt-desc" className="input" value={desc} maxLength={140} placeholder="Plates and cups into the dishwasher" onChange={(e) => setDesc(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="qt-reward">Reward</label>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 14, top: 12, fontWeight: 800, color: 'var(--text-3)' }} aria-hidden="true">$</span>
            <input id="qt-reward" className={`input num ${rewardErr ? 'error' : ''}`} inputMode="decimal" placeholder="0.50" value={reward} onChange={(e) => setReward(e.target.value)} style={{ paddingLeft: 30 }} aria-invalid={rewardErr} />
          </div>
          {rewardErr && <p className="help error" role="alert">Enter a reward like 0.50.</p>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {PRESETS.map((p) => (
              <button type="button" key={p} className="btn btn-sm btn-secondary" onClick={() => setReward(centsToInput(p))}>{formatCents(p)}</button>
            ))}
          </div>
        </div>
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px' }}>
          <div style={{ flex: 1 }}>
            <p className="t-h3" id="once-label">Once per day</p>
            <p className="help">After {kidName} does it, it's locked until tomorrow.</p>
          </div>
          <button type="button" className={`switch ${once ? 'on' : ''}`} role="switch" aria-checked={once} aria-labelledby="once-label" onClick={() => setOnce(!once)} />
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="submit" className="btn btn-primary btn-lg btn-block">Save quest</button>
          {existing && (
            <button
              type="button"
              className="btn btn-ghost btn-block"
              style={{ color: 'var(--text-2)' }}
              onClick={() => {
                guard(actions.setQuestActive(existing, !existing.active));
                toast(existing.active ? `Archived “${existing.title}”` : `“${existing.title}” is back on the board`);
                nav('/quests');
              }}
            >
              <Icon name={existing.active ? 'archive' : 'unarchive'} />
              {existing.active ? 'Archive quest' : 'Unarchive quest'}
            </button>
          )}
        </div>
      </main>
    </form>
  );
}
