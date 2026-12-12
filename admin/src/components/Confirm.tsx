import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  requireText?: string;
}
interface PendingConfirm extends ConfirmOptions { resolve: (value: boolean) => void }

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [text, setText] = useState('');
  const resolveRef = useRef<((value: boolean) => void) | null>(null);
  const [busy, setBusy] = useState(false);

  const confirm = useCallback((options: ConfirmOptions) => {
    setText('');
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
      setPending({ ...options, resolve });
    });
  }, []);

  const close = (value: boolean) => {
    setPending(null);
    setBusy(false);
    const resolve = resolveRef.current;
    resolveRef.current = null;
    resolve?.(value);
  };

  const canConfirm = !pending?.requireText || text.trim() === pending.requireText;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <div className="modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) close(false); }}>
          <div className="modal confirm-modal" role="dialog" aria-modal="true" aria-label={pending.title}>
            <div className="modal-header">
              <h2>{pending.title}</h2>
            </div>
            <div className="modal-body">
              {pending.message && <p className="muted">{pending.message}</p>}
              {pending.requireText && (
                <label className="field">
                  <span className="field-label">Type <strong>{pending.requireText}</strong> to confirm</span>
                  <input className="input" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
                </label>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => close(false)} disabled={busy}>{pending.cancelLabel || 'Cancel'}</button>
              <button
                type="button"
                className={`btn ${pending.tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
                disabled={!canConfirm || busy}
                onClick={() => { setBusy(true); close(true); }}
              >
                {pending.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within ConfirmProvider');
  return ctx;
}
