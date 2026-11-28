import { useState } from 'react';
import { useApp } from '../data/store';
import { useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import { SignOutButton } from '../components/SignOutButton';
import { Avatar, OfflineBanner } from '../components/ui';
import type { Role, RoleDoc } from '../types';

const ORDER: Record<Role, number> = { admin: 0, parent: 1, kid: 2 };
const CHIP: Record<Role, string> = { admin: 'chip-neutral', parent: 'chip-primary', kid: 'chip-gold' };
const LABEL: Record<Role, string> = { admin: 'Admin', parent: 'Parent', kid: 'Kid' };

export function ParentFamily() {
  const { me, data, online, actions } = useApp();
  const { confirm, toast, guard } = useFeedback();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('parent');
  const [tried, setTried] = useState(false);

  const people = [...data.roles].sort((a, b) => ORDER[a.role] - ORDER[b.role] || a.name.localeCompare(b.name));
  const roles: Role[] = me.role === 'admin' ? ['parent', 'kid', 'admin'] : ['parent', 'kid'];
  const canRemove = (r: RoleDoc) => r.id !== me.email && (me.role === 'admin' || r.role !== 'admin');

  const cleanEmail = email.trim().toLowerCase();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const exists = data.roles.some((r) => r.id === cleanEmail);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!emailOk || !name.trim() || exists) return;
    guard(actions.addPerson(cleanEmail, name, role));
    toast(`${name.trim()} added to the family`);
    setEmail('');
    setName('');
    setTried(false);
  };

  const remove = async (r: RoleDoc) => {
    const ok = await confirm({
      title: `Remove ${r.name}?`,
      body: `${r.id} won't be able to sign in any more. Their history stays.`,
      confirmLabel: 'Remove',
    });
    if (!ok) return;
    guard(actions.removePerson(r));
    toast(`${r.name} removed`);
  };

  return (
    <>
      <header className="topbar"><h1 className="t-h1">Family</h1></header>
      <OfflineBanner online={online} />
      <main className="content" style={{ gap: 12 }}>
        <div className="list">
          {people.map((r) => (
            <div className="row" key={r.id}>
              <Avatar name={r.name} />
              <div className="grow">
                <p className="t-h3" style={{ fontSize: 16 }}>{r.name}{r.id === me.email && <span className="muted" style={{ fontWeight: 600 }}> (you)</span>}</p>
                <p className="t-small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.id}</p>
              </div>
              <span className={`chip ${CHIP[r.role]}`}>{LABEL[r.role]}</span>
              {canRemove(r) ? (
                <button className="icon-btn" aria-label={`Remove ${r.name}`} onClick={() => remove(r)}><Icon name="delete" /></button>
              ) : (
                <span style={{ width: 44 }} />
              )}
            </div>
          ))}
        </div>
        <form className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={add} noValidate>
          <h2 className="t-h3">Add a person</h2>
          <div className="field">
            <label htmlFor="f-email">Google email</label>
            <input id="f-email" className={`input ${tried && (!emailOk || exists) ? 'error' : ''}`} type="email" autoComplete="off" placeholder="name@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            {tried && !emailOk && <p className="help error" role="alert">Enter a valid email.</p>}
            {tried && emailOk && exists && <p className="help error" role="alert">That email is already on the list.</p>}
          </div>
          <div className="field">
            <label htmlFor="f-name">Name</label>
            <input id="f-name" className={`input ${tried && !name.trim() ? 'error' : ''}`} placeholder="Grandma" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
            {tried && !name.trim() && <p className="help error" role="alert">Enter a name.</p>}
          </div>
          <div className="field">
            <span className="label" id="role-label">Role</span>
            <div className="seg" role="group" aria-labelledby="role-label">
              {roles.map((r) => (
                <button type="button" key={r} className={role === r ? 'on' : ''} aria-pressed={role === r} onClick={() => setRole(r)}>{LABEL[r]}</button>
              ))}
            </div>
          </div>
          <button className="btn btn-primary btn-block" type="submit"><Icon name="plus" />Add to family</button>
        </form>
        <SignOutButton />
      </main>
    </>
  );
}
