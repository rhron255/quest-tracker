import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

// ---- Toasts ---------------------------------------------------------------

interface ToastOpts {
  kind?: 'ok' | 'bad';
  action?: { label: string; run: () => void };
}
interface ToastItem extends ToastOpts {
  id: number;
  text: string;
}

// ---- Confirm dialog -------------------------------------------------------

interface ConfirmOpts {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
}
interface ConfirmItem extends ConfirmOpts {
  resolve: (ok: boolean) => void;
}

interface FeedbackCtx {
  toast: (text: string, opts?: ToastOpts) => void;
  confirm: (opts: ConfirmOpts) => Promise<boolean>;
  /** Runs a write; shows an error toast if it fails. */
  guard: (p: Promise<unknown>) => void;
}
const Ctx = createContext<FeedbackCtx | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [dialog, setDialog] = useState<ConfirmItem | null>(null);
  const timer = useRef<number>();
  const seq = useRef(0);

  const showToast = useCallback((text: string, opts: ToastOpts = {}) => {
    window.clearTimeout(timer.current);
    setToast({ id: ++seq.current, text, ...opts });
    timer.current = window.setTimeout(() => setToast(null), opts.action ? 5000 : 2400);
  }, []);

  const confirm = useCallback((opts: ConfirmOpts) => new Promise<boolean>((resolve) => setDialog({ ...opts, resolve })), []);

  const guard = useCallback(
    (p: Promise<unknown>) => {
      p.catch((e) => {
        console.error(e);
        showToast(navigator.onLine ? "Couldn't save. You may not have permission." : "Couldn't save. Check your connection.", { kind: 'bad' });
      });
    },
    [showToast],
  );

  const close = (ok: boolean) => {
    dialog?.resolve(ok);
    setDialog(null);
  };

  return (
    <Ctx.Provider value={{ toast: showToast, confirm, guard }}>
      {children}
      {toast && (
        <div className="toast-wrap" key={toast.id}>
          <div className="toast" role={toast.kind === 'bad' ? 'alert' : 'status'}>
            <Icon name={toast.kind === 'bad' ? 'x' : 'check'} className={toast.kind === 'bad' ? 'bad' : 'ok'} />
            <span style={{ flex: 1 }}>{toast.text}</span>
            {toast.action && (
              <button
                className="btn btn-sm"
                style={{ background: 'transparent', color: 'inherit', minHeight: 32, padding: '0 8px', textDecoration: 'underline' }}
                onClick={() => {
                  toast.action!.run();
                  setToast(null);
                }}
              >
                <Icon name="undo" size={16} />
                {toast.action.label}
              </button>
            )}
          </div>
        </div>
      )}
      {dialog && <ConfirmDialog item={dialog} onClose={close} />}
    </Ctx.Provider>
  );
}

function ConfirmDialog({ item, onClose }: { item: ConfirmItem; onClose: (ok: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay center" onClick={() => onClose(false)}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="cd-t" style={{ width: 320, maxWidth: '100%' }} onClick={(e) => e.stopPropagation()}>
        <h3 id="cd-t" className="t-h2">{item.title}</h3>
        {item.body && <p className="t-small muted">{item.body}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 4 }}>
          <button ref={cancelRef} className="btn btn-secondary" onClick={() => onClose(false)}>Cancel</button>
          <button className={`btn ${item.danger === false ? 'btn-primary' : 'btn-danger'}`} onClick={() => onClose(true)}>{item.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export function useFeedback(): FeedbackCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useFeedback outside FeedbackProvider');
  return c;
}
