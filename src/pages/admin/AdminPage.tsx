import { useMemo, useState } from 'react';
import { useApp } from '../../data/store';
import { useFeedback } from '../../components/feedback';
import { Icon } from '../../components/Icon';
import { OfflineBanner } from '../../components/ui';
import { breakdownFor, findIssues } from '../../lib/balance';
import { stamp } from '../../lib/dates';
import { centsToInput, formatCents, formatSigned, parseDollars } from '../../lib/money';
import type { CollectionName } from '../../types';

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

  const columns: Record<CollectionName, Col[]> = useMemo(
    () => ({
      quests: [
        { key: 'id', label: 'id', render: (r) => r.id, mono: true },
        { key: 'title', label: 'Title', render: (r) => String(r.title), edit: 'text' },
        { key: 'rewardCents', label: 'Reward', render: (r) => money(r.rewardCents), edit: 'money' },
        { key: 'oncePerDay', label: 'Once/day', render: (r) => yesNo(r.oncePerDay), edit: 'bool' },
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
      values[c.key] = c.edit === 'money' || c.edit === 'signedMoney' ? (typeof v === 'number' ? centsToInput(v) : '') : c.edit === 'bool' ? (v ? 'yes' : 'no') : String(v ?? '');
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
      else patch[c.key] = v;
    }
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
                      <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label={`Edit ${r.id}`} onClick={() => startEdit(r)}><Icon name="edit" size={18} /></button>
                      <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label={`Raw JSON ${r.id}`} onClick={() => openRaw(r)}><Icon name="braces" size={18} /></button>
                      <button className="icon-btn" style={{ width: 36, height: 36, color: 'var(--danger)' }} aria-label={`Delete ${r.id}`} onClick={() => del(r)}><Icon name="trash" size={18} /></button>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>

      <aside style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {raw && (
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
        )}
        {kids.map((k) => <Breakdown key={k.uid} uid={k.uid} name={k.name} />)}
        <AdjustmentForm onAdd={(uid, cents, reason) => { guard(actions.addAdjustment(uid, cents, reason)); toast(`Adjustment ${formatSigned(cents)} added`); }} />
        {backend.reset && (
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
        )}
        {!desktop && <div style={{ height: 8 }} />}
      </aside>
    </div>
  );
}

function EditCell({ kind, label, value, onChange, onEnter }: { kind: EditKind; label: string; value: string; onChange: (v: string) => void; onEnter: () => void }) {
  if (kind === 'bool' || typeof kind === 'object') {
    const options = kind === 'bool' ? ['yes', 'no'] : kind.options;
    return (
      <select className="select" style={{ height: 32 }} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  }
  const isMoney = kind === 'money' || kind === 'signedMoney';
  return (
    <input
      className={`cell-input ${isMoney ? 'num' : ''}`}
      style={{ width: isMoney ? 80 : 180 }}
      aria-label={label}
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
