import { useState } from 'react';
import { useStore } from '../data/store';
import { Icon } from '../components/Icon';
import { Avatar } from '../components/ui';

function GoogleG() {
  // Google "G" mark, per Google's sign-in branding guidelines.
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function SignIn() {
  const { backend } = useStore();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const personas = backend.personas?.() ?? [];

  const google = async () => {
    setBusy(true);
    setErr('');
    try {
      await backend.signIn();
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (!code.includes('popup-closed') && !code.includes('cancelled-popup')) setErr("Couldn't sign in. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20, padding: 32, textAlign: 'center' }}>
        <div style={{ position: 'relative', width: 140, height: 140, borderRadius: 40, background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow-lg)' }}>
          <Icon name="flag" size={64} style={{ color: 'var(--on-primary)' }} />
          <span className="coin lg" style={{ position: 'absolute', right: -14, bottom: -14 }} aria-hidden="true">$</span>
        </div>
        <h1 className="t-display" style={{ marginTop: 12 }}>Quest Tracker</h1>
        <p className="t-body muted" style={{ maxWidth: 260 }}>Do quests. Earn coins. Treat yourself.</p>
      </main>
      <div style={{ padding: '0 24px 48px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {backend.mode === 'firebase' ? (
          <>
            <button className="btn btn-secondary btn-lg btn-block" style={{ borderWidth: 2 }} onClick={google} disabled={busy}>
              <GoogleG />
              Sign in with Google
            </button>
            {err && <p className="help error" role="alert" style={{ textAlign: 'center' }}>{err}</p>}
            <p className="t-small muted" style={{ textAlign: 'center' }}>Only for our family. Ask a parent if you can't get in.</p>
          </>
        ) : (
          <>
            <p className="t-cap muted" style={{ textAlign: 'center' }}>Demo · choose who you are</p>
            <div className="list">
              {personas.map((p) => (
                <button key={p.email} className="row" style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--border)', textAlign: 'left', cursor: 'pointer', color: 'var(--text)' }} onClick={() => backend.signIn(p.email)}>
                  <Avatar name={p.name} />
                  <span className="grow">
                    <span className="t-h3" style={{ display: 'block', fontSize: 16 }}>{p.name}</span>
                    <span className="t-small muted">{p.label}</span>
                  </span>
                  <Icon name="back" size={20} style={{ transform: 'rotate(180deg)', color: 'var(--text-3)' }} />
                </button>
              ))}
            </div>
            <p className="t-small muted" style={{ textAlign: 'center' }}>Demo data lives in this browser only. The real app uses Google sign-in.</p>
          </>
        )}
      </div>
    </div>
  );
}

export function NotAllowed({ email }: { email: string }) {
  const { backend } = useStore();
  return (
    <div className="app">
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32, textAlign: 'center' }}>
        <div className="empty" style={{ flex: 'none', padding: 0 }}>
          <div className="art" style={{ background: 'var(--pending-soft)', color: 'var(--pending)' }}><Icon name="shieldAlert" /></div>
        </div>
        <h1 className="t-h1">Not on the list yet</h1>
        <p className="t-body muted" style={{ maxWidth: 300 }}>
          You're signed in as <strong style={{ color: 'var(--text)' }}>{email}</strong>, but you're not on the family list yet. Ask a parent to add you.
        </p>
      </main>
      <div style={{ padding: '0 24px 48px' }}>
        <button className="btn btn-secondary btn-lg btn-block" onClick={() => backend.signOut()}><Icon name="logout" />Sign out</button>
      </div>
    </div>
  );
}
