import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../data/store';
import { useFeedback } from '../../components/feedback';
import { Icon } from '../../components/Icon';
import { OfflineBanner } from '../../components/ui';
import { questIcon, questRepeat, QUEST_ICONS } from '../../lib/questState';
import { breakdownFor, findIssues } from '../../lib/balance';
import { stamp } from '../../lib/dates';
import { centsToInput, formatCents, formatSigned, parseDollars } from '../../lib/money';
import type { CollectionName } from '../../types';

const NO_ICON = '(none)';

type Row = Record<string, unknown> & { id: string };
type EditKind = 'text' | 'money' | 'signedMoney' | 'bool' | { options: string[] };

interface Col {
  key: string;
  label: string;
  render: (r: Row) => React.ReactNode;
  edit?: EditKind;
  mono?: boolean;
}

const statusChip = (s: unknown) => {
  const cls = s === 'approved' ? 'chip-success' : s === 'pending' ? 'chip-pending' : s === 'rejected' ? 'chip-danger' : 'chip-neutral';
  return <span className={`chip ${cls}`}>{String(s)}</span>;
};
const money = (v: unknown) => <span className="num">{typeof v === 'number' ? formatCents(v) : String(v)}</span>;
const signed = (v: unknown) => <span className={`num ${Number(v) < 0 ? 'amt-neg' : 'amt-pos'}`}>{typeof v === 'number' ? formatSigned(v) : String(v)}</span>;
const yesNo = (v: unknown) => (v ? 'yes' : 'no');
const time = (v: unknown) => <span className="num">{stamp(typeof v === 'number' ? v : null)}</span>;

const TABS: { key: CollectionName; label: string }[] = [
  { key: 'quests', label: 'Quests' },
  { key: 'completions', label: 'Completions' },
  { key: 'redemptions', label: 'Redemptions' },
  { key: 'adjustments', label: 'Adjustments' },
  { key: 'roles', label: 'Roles' },
];

export function AdminPage({ desktop }: { desktop: boolean }) {
  const { backend, data, kids, nameOf, online, actions } = useApp();
  const { confirm, toast, guard } = useFeedback();
  const [tab, setTab] = useState<CollectionName>('completions');
  const [kidFilter, setKidFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ id: string; values: Record<string, string> } | null>(null);
  const [raw, setRaw] = useState<{ coll: CollectionName; id: string; text: string } | null>(null);
  const [adjOpen, setAdjOpen] = useState(false);

  const columns: Record<CollectionName, Col[]> = useMemo(
    () => ({
      quests: [
        { key: 'id', label: 'id', render: (r) => r.id, mono: true },
        { key: 'title', label: 'Title', render: (r) => String(r.title), edit: 'text' },
        {
          key: 'icon',
          label: 'Icon',
          render: (r) => (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon name={questIcon(r)} size={18} />
              {typeof r.icon === 'string' ? r.icon : '—'}
            </span>
          ),
          edit: { options: [NO_ICON, ...QUEST_ICONS] },
        },
        { key: 'rewardCents', label: 'Reward', render: (r) => money(r.rewardCents), edit: 'money' },
        // shown and edited through questRepeat(); saving also keeps oncePerDay in step
        { key: 'repeat', label: 'Repeat', render: (r) => questRepeat(r), edit: { options: ['none', 'daily', 'weekly'] } },
        { key: 'active', label: 'Active', render: (r) => yesNo(r.active), edit: 'bool' },
        { key: 'createdAt', label: 'Created', render: (r) => time(r.createdAt) },
      ],
      completions: [
        { key: 'id', label: 'id', render: (r) => r.id, mono: true },
        { key: 'questTitle', label: 'Quest', render: (r) => String(r.questTitle) },
        { key: 'rewardCents', label: 'Reward', render: (r) => money(r.rewardCents), edit: 'money' },
        { key: 'kidName', label: 'Kid', render: (r) => String(r.kidName) },
        { key: 'status', label: 'Status', render: (r) => statusChip(r.status), edit: { options: ['pending', 'approved', 'rejected'] } },
        { key: 'submittedAt', label: 'Submitted', render: (r) => time(r.submittedAt) },
        { key: 'reviewedBy', label: 'Reviewed by', render: (r) => (r.reviewedBy ? nameOf(String(r.reviewedBy)) : '—') },
      ],
      redemptions: [
        { key: 'id', label: 'id', render: (r) => r.id, mono: true },
        { key: 'kidUid', label: 'Kid', render: (r) => nameOf(String(r.kidUid)) },
        { key: 'amountCents', label: 'Amount', render: (r) => money(r.amountCents), edit: 'money' },
        { key: 'note', label: 'Note', render: (r) => (r.note ? String(r.note) : '—'), edit: 'text' },
        { key: 'createdAt', label: 'Created', render: (r) => time(r.createdAt) },
      ],
      adjustments: [
        { key: 'id', label: 'id', render: (r) => r.id, mono: true },
        { key: 'kidUid', label: 'Kid', render: (r) => nameOf(String(r.kidUid)) },
        { key: 'amountCents', label: 'Amount', render: (r) => signed(r.amountCents), edit: 'signedMoney' },
        { key: 'reason', label: 'Reason', render: (r) => String(r.reason ?? ''), edit: 'text' },
        { key: 'by', label: 'By', render: (r) => nameOf(String(r.by)) },
        { key: 'createdAt', label: 'Created', render: (r) => time(r.createdAt) },
      ],
      roles: [
        { key: 'id', label: 'Email (id)', render: (r) => r.id, mono: true },
        { key: 'name', label: 'Name', render: (r) => String(r.name), edit: 'text' },
        { key: 'role', label: 'Role', render: (r) => String(r.role), edit: { options: ['admin', 'parent', 'kid'] } },
        { key: 'uid', label: 'uid', render: (r) => (r.uid ? String(r.uid) : '—'), mono: true },
      ],
    }),
    [nameOf],
  );

  const all = data[tab] as unknown as Row[];
  const timeOf = (r: Row) => Number(r.submittedAt ?? r.createdAt ?? 0);
  const q = search.trim().toLowerCase();
  const rows = all
    .filter((r) => !kidFilter || !('kidUid' in r) || r.kidUid === kidFilter)
    .filter((r) => tab !== 'completions' || !statusFilter || r.status === statusFilter)
    .filter((r) => !q || [r.id, r.title, r.questTitle, r.note, r.reason, r.name].some((v) => typeof v === 'string' && v.toLowerCase().includes(q)))
    .sort((a, b) => timeOf(b) - timeOf(a));
  const cols = columns[tab];
  const hasKid = tab === 'completions' || tab === 'redemptions' || tab === 'adjustments';

  const startEdit = (r: Row) => {
    const values: Record<string, string> = {};
    for (const c of cols) {
      if (!c.edit) continue;
      const v = r[c.key];
      values[c.key] =
        c.edit === 'money' || c.edit === 'signedMoney'
          ? typeof v === 'number' ? centsToInput(v) : ''
          : c.edit === 'bool' ? (v ? 'yes' : 'no')
          : c.key === 'icon' && typeof v !== 'string' ? NO_ICON
          : c.key === 'repeat' ? questRepeat(r)
          : String(v ?? '');
    }
    setEditing({ id: r.id, values });
  };

  const saveEdit = () => {
    if (!editing) return;
    const patch: Record<string, unknown> = {};
    for (const c of cols) {
      if (!c.edit) continue;
      const v = editing.values[c.key];
      if (c.edit === 'money' || c.edit === 'signedMoney') {
        const cents = parseDollars(v, { allowNegative: c.edit === 'signedMoney' });
        if (cents === null) {
          toast(`${c.label}: “${v}” isn't a valid amount`, { kind: 'bad' });
          return;
        }
        patch[c.key] = cents;
      } else if (c.edit === 'bool') patch[c.key] = v === 'yes';
      else if (v === NO_ICON) continue; // removing a field: use Raw JSON
      else patch[c.key] = v;
    }
    if (tab === 'quests' && typeof patch.repeat === 'string') patch.oncePerDay = patch.repeat === 'daily';
    guard(backend.update(tab, editing.id, patch));
    toast(`Saved ${editing.id}`);
    setEditing(null);
  };

  const del = async (r: Row) => {
    const ok = await confirm({ title: `Delete ${r.id}?`, body: `This permanently removes the document from ${tab}. It can't be undone.`, confirmLabel: 'Delete' });
    if (!ok) return;
    guard(backend.remove(tab, r.id));
    toast(`Deleted ${tab}/${r.id}`);
    if (raw?.id === r.id) setRaw(null);
  };

  const openRaw = (r: Row) => {
    const { id, ...rest } = r;
    setRaw({ coll: tab, id, text: JSON.stringify(rest, null, 2) });
  };

  let rawParsed: Record<string, unknown> | null = null;
  let rawError = '';
  if (raw) {
    try {
      const v = JSON.parse(raw.text);
      if (v && typeof v === 'object' && !Array.isArray(v)) rawParsed = v;
      else rawError = 'Must be a JSON object';
    } catch (e) {
      rawError = (e as Error).message;
    }
  }

  const rawPanel = raw && (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h2 className="t-h3">Raw JSON</h2>
              <span className="t-mono muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{raw.coll}/{raw.id}</span>
            </div>
            <textarea className="code" aria-label="Document JSON" spellCheck={false} value={raw.text} onChange={(e) => setRaw({ ...raw, text: e.target.value })} />
            <p className={`help ${rawError ? 'error' : ''}`}>{rawError ? `Invalid JSON · ${rawError}` : `Valid JSON · ${Object.keys(rawParsed ?? {}).length} fields`}</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-sm btn-secondary" onClick={() => setRaw(null)}>Close</button>
              <button
                className="btn btn-sm btn-primary"
                disabled={!rawParsed}
                onClick={async () => {
                  if (!rawParsed) return;
                  const ok = await confirm({ title: 'Replace this document?', body: `${raw.coll}/${raw.id} will be overwritten with this JSON.`, confirmLabel: 'Save document', danger: false });
                  if (!ok) return;
                  guard(backend.set(raw.coll, raw.id, rawParsed));
                  toast(`Saved ${raw.coll}/${raw.id}`);
                }}
              >
                Save document
              </button>
            </div>
          </div>
  );

  const saveAdjustment = (uid: string, cents: number, reason: string) => {
    guard(actions.addAdjustment(uid, cents, reason));
    toast(`Adjustment ${formatSigned(cents)} added`);
  };

  if (!desktop) {
    return (
      <AdminMobile
        tab={tab}
        setTab={(t) => { setTab(t); setEditing(null); setRaw(null); }}
        rows={rows}
        cols={cols}
        hasKid={hasKid}
        kidFilter={kidFilter}
        setKidFilter={setKidFilter}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        editing={editing}
        setEditing={setEditing}
        startEdit={startEdit}
        saveEdit={saveEdit}
        del={del}
        openRaw={openRaw}
        raw={raw}
        closeRaw={() => setRaw(null)}
        rawPanel={rawPanel}
        adjOpen={adjOpen}
        setAdjOpen={setAdjOpen}
        onAdjust={saveAdjustment}
      />
    );
  }

  return (
    <div className="adm-body">
      <section style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h1 className="t-h1">Data</h1>
          <p className="t-small muted">Edit or delete any document. Changes are live for everyone.</p>
        </div>
        <OfflineBanner online={online} />
        <nav className="tabs-line" aria-label="Collections">
          {TABS.map((t) => (
            <button key={t.key} className={tab === t.key ? 'on' : ''} aria-current={tab === t.key ? 'page' : undefined} onClick={() => { setTab(t.key); setEditing(null); }}>
              {t.label} <span className="muted">{(data[t.key] as unknown[]).length}</span>
            </button>
          ))}
        </nav>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {hasKid && (
            <label className="t-small" style={{ fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
              Kid
              <select className="select" value={kidFilter} onChange={(e) => setKidFilter(e.target.value)}>
                <option value="">All kids</option>
                {kids.map((k) => <option key={k.uid} value={k.uid}>{k.name}</option>)}
              </select>
            </label>
          )}
          {tab === 'completions' && (
            <label className="t-small" style={{ fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
              Status
              <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">Any status</option>
                <option>pending</option>
                <option>approved</option>
                <option>rejected</option>
              </select>
            </label>
          )}
          <input className="input" placeholder="Search by id or title" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} style={{ height: 36, maxWidth: 260, fontSize: 14 }} />
          <span className="t-small muted" style={{ marginLeft: 'auto' }}>Newest first · {rows.length} rows</span>
        </div>
        <div className="card" style={{ overflowX: 'auto', boxShadow: 'none' }}>
          <table className="table">
            <thead>
              <tr>
                {cols.map((c) => <th key={c.key}>{c.label}</th>)}
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={cols.length + 1} className="muted" style={{ textAlign: 'center', padding: 24 }}>No documents</td></tr>
              )}
              {rows.map((r) =>
                editing?.id === r.id ? (
                  <tr key={r.id} className="editing">
                    {cols.map((c) => (
                      <td key={c.key} className={c.mono ? 'mono' : undefined}>
                        {c.edit ? (
                          <EditCell kind={c.edit} label={c.label} value={editing.values[c.key]} onChange={(v) => setEditing({ ...editing, values: { ...editing.values, [c.key]: v } })} onEnter={saveEdit} />
                        ) : (
                          c.render(r)
                        )}
                      </td>
                    ))}
                    <td style={{ textAlign: 'right' }}>
                      <button className="btn btn-sm btn-secondary" onClick={() => setEditing(null)}>Cancel</button>{' '}
                      <button className="btn btn-sm btn-primary" onClick={saveEdit}>Save</button>
                    </td>
                  </tr>
                ) : (
                  <tr key={r.id}>
                    {cols.map((c) => <td key={c.key} className={c.mono ? 'mono' : undefined}>{c.render(r)}</td>)}
                    <td style={{ textAlign: 'right' }}>
                      {tab === 'quests' && (
                        <Link className="icon-btn" style={{ width: 36, height: 36 }} to={`/quests/new/blank?copy=${r.id}`} aria-label={`Add ${String(r.title)} again`} title="Add this chore again"><Icon name="copy" size={18} /></Link>
                      )}
                      <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label={`Edit ${r.id}`} onClick={() => startEdit(r)}><Icon name="edit" size={18} /></button>
                      <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label={`Raw JSON ${r.id}`} onClick={() => openRaw(r)}><Icon name="braces" size={18} /></button>
                      <button className="icon-btn" style={{ width: 36, height: 36, color: 'var(--danger)' }} aria-label={`Delete ${r.id}`} onClick={() => del(r)}><Icon name="delete" size={18} /></button>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>

      <aside style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {rawPanel}
        {kids.map((k) => <Breakdown key={k.uid} uid={k.uid} name={k.name} />)}
        <AdjustmentForm onAdd={saveAdjustment} />
        <ResetDemoCard />
      </aside>
    </div>
  );
}

function EditCell({ id, large, kind, label, value, onChange, onEnter }: { id?: string; large?: boolean; kind: EditKind; label: string; value: string; onChange: (v: string) => void; onEnter: () => void }) {
  if (kind === 'bool' || typeof kind === 'object') {
    const options = kind === 'bool' ? ['yes', 'no'] : kind.options;
    return (
      <select id={id} className="select" style={{ height: large ? 44 : 32 }} aria-label={large ? undefined : label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  }
  const isMoney = kind === 'money' || kind === 'signedMoney';
  return (
    <input
      id={id}
      className={large ? `input ${isMoney ? 'num' : ''}` : `cell-input ${isMoney ? 'num' : ''}`}
      style={large ? undefined : { width: isMoney ? 80 : 180 }}
      aria-label={large ? undefined : label}
      inputMode={isMoney ? 'decimal' : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && onEnter()}
    />
  );
}

function Breakdown({ uid, name }: { uid: string; name: string }) {
  const { data } = useApp();
  const b = breakdownFor(uid, data);
  const issues = findIssues(uid, data);
  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h2 className="t-h3">Balance breakdown · {name}</h2>
        {issues.length === 0 ? <span className="chip chip-success">Matches</span> : <span className="chip chip-danger">{issues.length} {issues.length === 1 ? 'issue' : 'issues'}</span>}
      </div>
      <div className="t-small num" style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px' }}>
        <span className="muted">Approved quests ({b.approvedCount})</span><span className="amt-pos">{formatSigned(b.approvedCents)}</span>
        <span className="muted">Adjustments ({b.adjustmentsCount})</span><span className={b.adjustmentsCents < 0 ? 'amt-neg' : 'amt-pos'}>{formatSigned(b.adjustmentsCents)}</span>
        <span className="muted">Redemptions ({b.redeemedCount})</span><span className="amt-neg">{formatSigned(-b.redeemedCents)}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 10 }}>
        <span className="t-h3">Balance</span><span className="t-h2 num">{formatCents(b.balanceCents)}</span>
      </div>
      {issues.length > 0 && (
        <ul className="t-small" style={{ margin: 0, paddingLeft: 18, color: 'var(--danger)', fontWeight: 700 }}>
          {issues.map((i) => <li key={i}>{i}</li>)}
        </ul>
      )}
    </div>
  );
}

function AdjustmentForm({ onAdd }: { onAdd: (uid: string, cents: number, reason: string) => void }) {
  const { kids } = useApp();
  const [kid, setKid] = useState('');
  const [amt, setAmt] = useState('');
  const [why, setWhy] = useState('');
  const [err, setErr] = useState('');
  const uid = kid || kids[0]?.uid || '';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseDollars(amt, { allowNegative: true });
    if (!uid) return setErr('Add a kid on the Family page first (they need to sign in once).');
    if (!cents) return setErr('Enter a non-zero amount like 2.00 or -0.50.');
    if (!why.trim()) return setErr('Say why, so the ledger makes sense later.');
    setErr('');
    onAdd(uid, cents, why);
    setAmt('');
    setWhy('');
  };

  return (
    <form className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={submit} noValidate>
      <h2 className="t-h3">Add adjustment</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <div className="field">
          <label htmlFor="a-kid" style={{ fontSize: 13 }}>Kid</label>
          <select id="a-kid" className="select" style={{ height: 40 }} value={uid} onChange={(e) => setKid(e.target.value)}>
            {kids.map((k) => <option key={k.uid} value={k.uid}>{k.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="a-amt" style={{ fontSize: 13 }}>Amount (±)</label>
          <input id="a-amt" className="input num" inputMode="decimal" placeholder="-0.50" value={amt} onChange={(e) => setAmt(e.target.value)} style={{ height: 40 }} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="a-why" style={{ fontSize: 13 }}>Reason</label>
        <input id="a-why" className="input" placeholder="Fix double approval" value={why} onChange={(e) => setWhy(e.target.value)} style={{ height: 40 }} />
      </div>
      {err && <p className="help error" role="alert">{err}</p>}
      <button className="btn btn-primary" type="submit">Add adjustment</button>
    </form>
  );
}

function ResetDemoCard() {
  const { backend } = useApp();
  const { confirm, toast } = useFeedback();
  if (!backend.reset) return null;
  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 className="t-h3">Demo data</h2>
      <p className="help">Demo mode stores everything in this browser. Reset to start over with the sample family.</p>
      <button
        className="btn btn-sm btn-danger-soft"
        onClick={async () => {
          if (await confirm({ title: 'Reset demo data?', body: 'All changes in this browser are replaced with the sample data.', confirmLabel: 'Reset' })) {
            backend.reset!();
            toast('Demo data reset');
          }
        }}
      >
        Reset demo data
      </button>
    </div>
  );
}

// ---- mobile layout (AdminMobile design) ------------------------------------------------------

const hhmm = (t: unknown) =>
  typeof t === 'number' ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';

/** Title, amount and status chip for a document card. */
function summarize(tab: CollectionName, r: Row, nameOf: (uid?: string | null) => string): { title: string; amount?: React.ReactNode; chip?: React.ReactNode; t?: unknown } {
  const gold = (v: unknown) => <span className="num" style={{ color: 'var(--gold-text)' }}>{typeof v === 'number' ? formatCents(v) : String(v)}</span>;
  switch (tab) {
    case 'quests':
      return { title: String(r.title), amount: gold(r.rewardCents), chip: <span className={`chip ${r.active ? 'chip-success' : 'chip-neutral'}`}>{r.active ? 'active' : 'archived'}</span>, t: r.createdAt };
    case 'completions':
      return { title: String(r.questTitle), amount: gold(r.rewardCents), chip: statusChip(r.status), t: r.submittedAt };
    case 'redemptions':
      return { title: `${nameOf(String(r.kidUid))} redeemed${r.note ? ` “${String(r.note)}”` : ''}`, amount: gold(r.amountCents), t: r.createdAt };
    case 'adjustments':
      return { title: String(r.reason || 'Adjustment'), amount: signed(r.amountCents), t: r.createdAt };
    case 'roles':
      return { title: String(r.name), chip: <span className="chip chip-neutral">{String(r.role)}</span> };
  }
}

type Editing = { id: string; values: Record<string, string> } | null;

interface MobileProps {
  tab: CollectionName;
  setTab: (t: CollectionName) => void;
  rows: Row[];
  cols: Col[];
  hasKid: boolean;
  kidFilter: string;
  setKidFilter: (v: string) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  editing: Editing;
  setEditing: (e: Editing) => void;
  startEdit: (r: Row) => void;
  saveEdit: () => void;
  del: (r: Row) => void;
  openRaw: (r: Row) => void;
  raw: { coll: CollectionName; id: string; text: string } | null;
  closeRaw: () => void;
  rawPanel: React.ReactNode;
  adjOpen: boolean;
  setAdjOpen: (v: boolean) => void;
  onAdjust: (uid: string, cents: number, reason: string) => void;
}

function AdminMobile(p: MobileProps) {
  const { data, kids, nameOf, online } = useApp();
  const editRow = p.editing ? p.rows.find((r) => r.id === p.editing!.id) : undefined;

  return (
    <>
      <header className="topbar">
        <h1 className="t-h1">Admin</h1>
        <button className="btn btn-sm btn-secondary" onClick={() => p.setAdjOpen(true)}><Icon name="plus" />Adjustment</button>
      </header>
      <OfflineBanner online={online} />
      <main className="content" style={{ gap: 10 }}>
        {kids.map((k) => {
          const b = breakdownFor(k.uid, data);
          const issues = findIssues(k.uid, data);
          return (
            <div key={k.uid} className="balance" style={{ padding: '10px 14px', gap: 10, flexWrap: 'wrap' }}>
              <span className="t-small num" style={{ flex: 1, fontWeight: 700 }}>
                {k.name}: <span className="amt-pos">{formatSigned(b.approvedCents)}</span>{' '}
                <span className={b.adjustmentsCents < 0 ? 'amt-neg' : 'amt-pos'}>{formatSigned(b.adjustmentsCents)}</span>{' '}
                <span className="amt-neg">{formatSigned(-b.redeemedCents)}</span>
              </span>
              <span className="t-h2 num">= {formatCents(b.balanceCents)}</span>
              {issues.length > 0 && (
                <span className="chip chip-danger issue">{issues.length} {issues.length === 1 ? 'issue' : 'issues'}: {issues[0]}</span>
              )}
            </div>
          );
        })}
        <nav className="adm-chips" aria-label="Collections">
          {TABS.map((t) => (
            <button key={t.key} className={`chip ${p.tab === t.key ? 'chip-primary' : 'chip-neutral'}`} aria-current={p.tab === t.key ? 'page' : undefined} onClick={() => p.setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </nav>
        {(p.hasKid || p.tab === 'completions') && (
          <div style={{ display: 'flex', gap: 8 }}>
            {p.hasKid && (
              <select className="select" style={{ flex: 1 }} aria-label="Kid" value={p.kidFilter} onChange={(e) => p.setKidFilter(e.target.value)}>
                <option value="">All kids</option>
                {kids.map((k) => <option key={k.uid} value={k.uid}>{k.name}</option>)}
              </select>
            )}
            {p.tab === 'completions' && (
              <select className="select" style={{ flex: 1 }} aria-label="Status" value={p.statusFilter} onChange={(e) => p.setStatusFilter(e.target.value)}>
                <option value="">Any status</option>
                <option>pending</option>
                <option>approved</option>
                <option>rejected</option>
              </select>
            )}
          </div>
        )}
        {p.rows.length === 0 && <p className="t-small muted" style={{ textAlign: 'center', padding: 24 }}>No documents</p>}
        {p.rows.map((r) => {
          const s = summarize(p.tab, r, nameOf);
          const t = hhmm(s.t);
          return (
            <div key={r.id} className="card" style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, boxShadow: 'none' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="t-h3" style={{ fontSize: 15, overflowWrap: 'anywhere' }}>{s.title} {s.amount}</p>
                <p className="t-mono muted" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.id}{t ? ` · ${t}` : ''}</p>
              </div>
              {s.chip}
              {p.tab === 'quests' && (
                <Link className="icon-btn" style={{ width: 40, height: 40 }} to={`/quests/new/blank?copy=${r.id}`} aria-label={`Add ${String(r.title)} again`}><Icon name="copy" /></Link>
              )}
              <button className="icon-btn" style={{ width: 40, height: 40 }} aria-label={`Edit ${r.id}`} onClick={() => p.startEdit(r)}><Icon name="edit" /></button>
              <button className="icon-btn" style={{ width: 40, height: 40, color: 'var(--danger)' }} aria-label={`Delete ${r.id}`} onClick={() => p.del(r)}><Icon name="delete" /></button>
            </div>
          );
        })}
        <ResetDemoCard />
      </main>

      {p.editing && editRow && (
        <div className="overlay" onClick={() => p.setEditing(null)}>
          <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="edit-title" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <h2 id="edit-title" className="t-h2">Edit <span className="t-mono muted">{p.tab}/{editRow.id}</span></h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => p.setEditing(null)}><Icon name="x" /></button>
            </div>
            {p.cols.filter((c) => c.edit).map((c) => (
              <div className="field" key={c.key}>
                <label htmlFor={`m-${c.key}`}>{c.label}</label>
                <EditCell
                  id={`m-${c.key}`}
                  large
                  kind={c.edit!}
                  label={c.label}
                  value={p.editing!.values[c.key]}
                  onChange={(v) => p.setEditing({ ...p.editing!, values: { ...p.editing!.values, [c.key]: v } })}
                  onEnter={p.saveEdit}
                />
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary" onClick={() => { const row = editRow; p.setEditing(null); p.openRaw(row); }}><Icon name="braces" />Raw JSON</button>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={p.saveEdit}>Save</button>
            </div>
          </section>
        </div>
      )}

      {p.raw && (
        <div className="overlay" onClick={p.closeRaw}>
          <section className="sheet" role="dialog" aria-modal="true" aria-label="Raw JSON" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            {p.rawPanel}
          </section>
        </div>
      )}

      {p.adjOpen && (
        <div className="overlay" onClick={() => p.setAdjOpen(false)}>
          <section className="sheet" role="dialog" aria-modal="true" aria-label="Add adjustment" onClick={(e) => e.stopPropagation()}>
            <div className="grab" />
            <AdjustmentForm onAdd={(uid, cents, reason) => { p.onAdjust(uid, cents, reason); p.setAdjOpen(false); }} />
          </section>
        </div>
      )}
    </>
  );
}
