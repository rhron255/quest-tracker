import { NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import type { Role } from '../types';
import { formatCents } from '../lib/money';

interface TabDef {
  to: string;
  label: string;
  icon: IconName;
  count?: number;
}

export function tabsFor(role: Role, pendingCount: number): TabDef[] {
  if (role === 'kid') {
    return [
      { to: '/', label: 'Board', icon: 'flag' },
      { to: '/history', label: 'History', icon: 'history' },
    ];
  }
  const tabs: TabDef[] = [
    { to: '/', label: 'Home', icon: 'home' },
    { to: '/approvals', label: 'Approvals', icon: 'inbox', count: pendingCount },
    { to: '/quests', label: 'Quests', icon: 'flag' },
    { to: '/ledger', label: 'Ledger', icon: 'ledger' },
    { to: '/family', label: 'Family', icon: 'users' },
  ];
  if (role === 'admin') tabs.push({ to: '/admin', label: 'Admin', icon: 'shield' });
  return tabs;
}

export function TabBar({ tabs }: { tabs: TabDef[] }) {
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
          <Icon name={t.icon} />
          {!!t.count && <span className="count" aria-label={`${t.count} waiting`}>{t.count}</span>}
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function Coin({ size }: { size?: 'sm' | 'lg' }) {
  return <span className={`coin ${size ?? ''}`} aria-hidden="true">$</span>;
}

export function Avatar({ name, style }: { name: string; style?: React.CSSProperties }) {
  return <div className="avatar" aria-hidden="true" style={style}>{(name.trim()[0] ?? '?').toUpperCase()}</div>;
}

export function EmptyState({ icon, title, tone, children }: { icon: IconName; title: string; tone?: 'success'; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="art" style={tone === 'success' ? { background: 'var(--success-soft)', color: 'var(--success)' } : undefined}><Icon name={icon} /></div>
      <h2 className="t-h2">{title}</h2>
      {children && <p className="t-body muted" style={{ maxWidth: 260 }}>{children}</p>}
    </div>
  );
}

export function OfflineBanner({ online }: { online: boolean }) {
  if (online) return null;
  return (
    <div className="banner" role="status">
      <Icon name="warning" />
      You're offline. Changes will sync when you're back.
    </div>
  );
}

export function SkeletonQuest() {
  return (
    <div className="quest" style={{ boxShadow: 'none' }} aria-hidden="true">
      <div className="skel" style={{ width: 52, height: 52, borderRadius: 12 }} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="skel" style={{ height: 16, width: '55%' }} />
        <div className="skel" style={{ height: 12, width: '30%' }} />
      </div>
      <div className="skel" style={{ width: 88, height: 52, borderRadius: 16 }} />
    </div>
  );
}

export function SkeletonRows({ n = 3 }: { n?: number }) {
  return (
    <div className="list" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <div className="row" key={i}>
          <div className="skel" style={{ width: 40, height: 40, borderRadius: '50%' }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="skel" style={{ height: 14, width: '50%' }} />
            <div className="skel" style={{ height: 12, width: '30%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Money({ cents }: { cents: number }) {
  return <span className="num">{formatCents(cents)}</span>;
}

export function Loading() {
  return (
    <div className="app" aria-busy="true">
      <div className="content" style={{ paddingTop: 24 }}>
        <SkeletonQuest />
        <SkeletonQuest />
        <SkeletonQuest />
      </div>
    </div>
  );
}
