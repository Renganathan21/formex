import { createContext, useCallback, useState, type ReactNode, useContext } from 'react';

/** Small notices for the builder: why an action did not happen, what was kept. */
export type ToastKind = 'info' | 'warn' | 'error';
interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => undefined);

export function useToast() {
  return useContext(ToastCtx);
}

let seq = 0;

export function ToastHost({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const notify = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = ++seq;
    setToasts((t) => [...t.filter((x) => x.text !== text), { id, text, kind }].slice(-3));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 9000 : 6500);
  }, []);
  return (
    <ToastCtx.Provider value={notify}>
      {children}
      <div className="vb-toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`vb-toast vb-toast-${t.kind}`}>
            <span className="vb-toast-icon" aria-hidden="true">
              {t.kind === 'error' ? '⛔' : t.kind === 'warn' ? '⚠' : 'ℹ'}
            </span>
            <span>{t.text}</span>
            <button type="button" className="vb-toast-x" aria-label="Dismiss" onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
