import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { Coin } from './ui';
import { centsToInput, formatCents, parseDollars } from '../lib/money';

export function RedeemSheet({ balanceCents, onRedeem, onClose }: { balanceCents: number; onRedeem: (cents: number, note: string) => void; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState(false);
  const [done, setDone] = useState<{ cents: number; left: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const cents = parseDollars(amount) ?? 0;
  const valid = parseDollars(amount) !== null && cents > 0 && cents <= balanceCents;

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pick = (c: number) => {
    setAmount(centsToInput(c));
    setErr(false);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) {
      setErr(true);
      return;
    }
    onRedeem(cents, note);
    setDone({ cents, left: balanceCents - cents });
  };

  const errorText =
    cents > balanceCents ? `That's more than your ${formatCents(balanceCents)}. Try a smaller amount.` : 'Type how much you want to redeem.';

  return (
    <div className="overlay" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="redeem-title" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        {!done ? (
          <form style={{ display: 'flex', flexDirection: 'column', gap: 16 }} onSubmit={submit} noValidate>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 id="redeem-title" className="t-h2">Redeem coins</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
            </div>
            <div className="balance" style={{ padding: '10px 14px', borderRadius: 16 }}>
              <Coin />
              <span className="t-body" style={{ flex: 1, fontWeight: 700 }}>You have</span>
              <span className="t-h2 num">{formatCents(balanceCents)}</span>
            </div>
            <div className="field">
              <label htmlFor="amt">How much?</label>
              <div className={`money-input ${err ? 'error' : ''}`}>
                <span className="cur">$</span>
                <input
                  ref={inputRef}
                  id="amt"
                  inputMode="decimal"
                  placeholder="0.00"
                  autoComplete="off"
                  value={amount}
                  aria-invalid={err}
                  aria-describedby={err ? 'amt-err' : undefined}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setErr(false);
                  }}
                />
              </div>
              {err && <p id="amt-err" className="help error" role="alert">{errorText}</p>}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => pick(100)}>$1</button>
              <button type="button" className="btn btn-secondary" onClick={() => pick(500)}>$5</button>
              <button type="button" className="btn btn-secondary" onClick={() => pick(balanceCents)}>All</button>
            </div>
            <div className="field">
              <label htmlFor="note">What's it for? <span className="muted" style={{ fontWeight: 600 }}>(optional)</span></label>
              <input id="note" className="input" placeholder="A new Lego set" value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary btn-lg btn-block">Redeem {formatCents(cents)}</button>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 14, padding: '12px 0 4px' }} role="status">
            <div className="coin lg" style={{ width: 88, height: 88, fontSize: 44 }} aria-hidden="true">$</div>
            <h2 id="redeem-title" className="t-h1">Redeemed {formatCents(done.cents)}!</h2>
            <p className="t-body muted" style={{ maxWidth: 280 }}>Go tell Mom or Dad what you'd like. They'll take it from here.</p>
            <div className="chip chip-gold" style={{ height: 32, fontSize: 14 }}>Treasure left: {formatCents(done.left)}</div>
            <button className="btn btn-primary btn-lg btn-block" style={{ marginTop: 8 }} onClick={onClose} autoFocus>Back to quests</button>
          </div>
        )}
      </section>
    </div>
  );
}
