import { useEffect, useState } from 'react';
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useApp, useStore } from './data/store';
import { FeedbackProvider } from './components/feedback';
import { Loading, TabBar, tabsFor } from './components/ui';
import { KidBoard } from './pages/KidBoard';
import { KidHistory } from './pages/KidHistory';
import { ParentApprovals } from './pages/ParentApprovals';
import { ParentFamily } from './pages/ParentFamily';
import { ParentLedger } from './pages/ParentLedger';
import { ParentHome } from './pages/ParentHome';
import { ParentQuestForm, ParentQuestNew, ParentQuests } from './pages/ParentQuests';
import { LiveNotices } from './components/LiveNotices';
import { AdminPage } from './pages/admin/AdminPage';
import { NotAllowed, SignIn } from './pages/SignIn';

function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

/** Follows the system light/dark setting by putting `dark` next to `qt` on <body>. */
function useTheme() {
  const dark = useMediaQuery('(prefers-color-scheme: dark)');
  useEffect(() => {
    document.body.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#110F24' : '#F4F3FA');
  }, [dark]);
}

function DemoBar() {
  const { backend, state } = useStore();
  if (backend.mode !== 'demo' || state.auth.status !== 'ready') return null;
  const me = state.auth.me;
  return (
    <div className="demo-bar" role="note">
      <span style={{ flex: 1 }}>Demo · signed in as <strong>{me.name}</strong> ({me.role})</span>
      <button onClick={() => backend.signOut()}>Switch person</button>
    </div>
  );
}

function SignedIn() {
  const { me, data } = useApp();
  const loc = useLocation();
  const wide = useMediaQuery('(min-width: 900px)');
  const pending = data.completions.filter((c) => c.status === 'pending').length;
  const tabs = tabsFor(me.role, pending);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  if (me.role === 'admin' && wide && loc.pathname === '/admin') {
    return (
      <div className="adm-page adm">
        <DemoBar />
        <header className="adm-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginRight: 'auto' }}>
            <span className="coin" style={{ width: 32, height: 32, fontSize: 16 }} aria-hidden="true">$</span>
            <span className="t-h2">Quest Tracker</span>
            <span className="chip chip-neutral">Admin</span>
          </div>
          <nav style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label="Main">
            {tabs.map((t) => (
              <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => `btn btn-sm ${isActive ? 'btn-primary' : 'btn-ghost'}`} style={({ isActive }) => (isActive ? {} : { color: 'var(--text-2)' })}>
                {t.label}
                {!!t.count && <span className="chip chip-danger" style={{ height: 20, padding: '0 6px' }}>{t.count}</span>}
              </NavLink>
            ))}
          </nav>
        </header>
        <AdminPage desktop />
      </div>
    );
  }

  const isForm = loc.pathname.startsWith('/quests/');
  return (
    <div className="app">
      <DemoBar />
      <Routes>
        {me.role === 'kid' ? (
          <>
            <Route path="/" element={<KidBoard />} />
            <Route path="/history" element={<KidHistory />} />
          </>
        ) : (
          <>
            <Route path="/" element={<ParentHome />} />
            <Route path="/approvals" element={<ParentApprovals />} />
            <Route path="/quests" element={<ParentQuests />} />
            <Route path="/quests/new" element={<ParentQuestNew />} />
            <Route path="/quests/new/blank" element={<ParentQuestForm key={`new${loc.search}`} />} />
            <Route path="/quests/:id" element={<ParentQuestForm key={loc.pathname} />} />
            <Route path="/ledger" element={<ParentLedger />} />
            <Route path="/family" element={<ParentFamily />} />
            {me.role === 'admin' && <Route path="/admin" element={<AdminPage desktop={false} />} />}
          </>
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {!isForm && <TabBar tabs={tabs} />}
    </div>
  );
}

function Gate() {
  const { state } = useStore();
  switch (state.auth.status) {
    case 'loading':
      return <Loading />;
    case 'signedOut':
      return <SignIn />;
    case 'notAllowed':
      return <NotAllowed email={state.auth.email} />;
    case 'ready':
      return (
        <LiveNotices>
          <SignedIn />
        </LiveNotices>
      );
  }
}

export function App() {
  useTheme();
  return (
    <HashRouter>
      <FeedbackProvider>
        <Gate />
      </FeedbackProvider>
    </HashRouter>
  );
}
