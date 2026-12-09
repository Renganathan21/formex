import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEngine, FormSchema, RenderMode, ResolvedFeature } from '@formx/forms-core';
import type { Translator } from '@formx/forms-renderer';

/**
 * Form-wide extras behind FORM_FEATURES (Phase 5): drafts kept in this browser and toast
 * messages. Both are off unless switched on.
 */

interface StoredDraft {
  data: Record<string, unknown>;
  savedAt: string;
}

const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function draftKey(schema: FormSchema, feature: ResolvedFeature): string {
  const s = schema as FormSchema & { name?: string; path?: string; title?: string };
  return `vf-draft:${String(feature.options.key || s.name || s.path || s.title || 'form')}`;
}

export interface DraftState {
  /** A saved draft waiting for the user's answer (restore "ask"). */
  offer: StoredDraft | null;
  restore(): void;
  discard(): void;
  /** Forget the draft (after a successful submit). */
  clear(): void;
}

/**
 * Saves the form's data a moment after each change, and on opening offers (or restores) a draft
 * saved earlier. A form opened with data of its own (an existing submission) ignores drafts.
 */
export function useDraft(engine: FormEngine, schema: FormSchema, mode: RenderMode, hasData: boolean, feature: ResolvedFeature): DraftState {
  const on = feature.enabled && mode !== 'view';
  const key = draftKey(schema, feature);
  const delay = Number(feature.options.delay) || 800;
  const restoreMode = feature.options.restore === 'auto' ? 'auto' : 'ask';
  // The draft saved earlier, read once per form (engine) and draft name.
  const stored = useMemo((): StoredDraft | null => {
    if (!on || hasData) return null;
    try {
      const raw = storage()?.getItem(key);
      const found = raw ? (JSON.parse(raw) as StoredDraft) : null;
      return found?.data ? found : null;
    } catch {
      return null;
    }
    // The engine is a dependency: a new form reads again.
  }, [engine, on, hasData, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [answered, setAnswered] = useState<StoredDraft | null>(null);
  const offer = restoreMode === 'ask' && stored && answered !== stored ? stored : null;
  // While a draft is on offer, typing does not overwrite it.
  const paused = useRef(false);
  useEffect(() => {
    paused.current = offer !== null;
  }, [offer]);

  useEffect(() => {
    if (!stored || restoreMode !== 'auto') return;
    engine.setSubmission({ data: stored.data });
    engine.emit('draftRestored', stored);
  }, [engine, stored, restoreMode]);

  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = engine.on('change', () => {
      if (paused.current) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const draft: StoredDraft = { data: engine.getData(), savedAt: new Date().toISOString() };
        try {
          storage()?.setItem(key, JSON.stringify(draft));
          engine.emit('draftSaved', draft);
        } catch {
          // Storage full or blocked: drafts are a convenience, the form keeps working.
        }
      }, delay);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [engine, on, key, delay]);

  const restore = useCallback(() => {
    if (!offer) return;
    paused.current = false;
    engine.setSubmission({ data: offer.data });
    engine.emit('draftRestored', offer);
    setAnswered(offer);
  }, [engine, offer]);
  const clear = useCallback(() => {
    try {
      storage()?.removeItem(key);
    } catch {
      // ignore
    }
  }, [key]);
  const discard = useCallback(() => {
    paused.current = false;
    clear();
    setAnswered(stored);
  }, [clear, stored]);
  return { offer, restore, discard, clear };
}

export function DraftOffer({ draft, t }: { draft: DraftState; t: Translator['t'] }) {
  if (!draft.offer) return null;
  const when = new Date(draft.offer.savedAt);
  return (
    <div className="vf-draft-offer alert alert-info" role="region" aria-label={t('Unsent draft')}>
      <span>
        {t('You have an unsent draft from')} {Number.isNaN(when.getTime()) ? '' : when.toLocaleString()}.
      </span>
      <button type="button" className="vf-btn btn btn-primary btn-sm" onClick={draft.restore}>
        {t('Restore')}
      </button>
      <button type="button" className="vf-btn btn btn-secondary btn-sm" onClick={draft.discard}>
        {t('Discard')}
      </button>
    </div>
  );
}

export interface Toast {
  id: number;
  text: string;
  kind: 'success' | 'error' | 'info';
}

/** A short list of messages that disappear on their own. */
export function useToasts(duration: number): [Toast[], (text: string, kind?: Toast['kind']) => void] {
  const [list, setList] = useState<Toast[]>([]);
  const next = useRef(0);
  const push = useCallback(
    (text: string, kind: Toast['kind'] = 'info') => {
      const id = (next.current += 1);
      setList((l) => [...l.slice(-2), { id, text, kind }]);
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), duration);
    },
    [duration],
  );
  return [list, push];
}

export function Toasts({ list }: { list: Toast[] }) {
  return (
    <div className="vf-toasts" role="status" aria-live="polite">
      {list.map((x) => (
        <div key={x.id} className={`vf-toast vf-toast-${x.kind}`}>
          {x.text}
        </div>
      ))}
    </div>
  );
}

/** What <Form> tells the extras about a submit. */
export interface ExtrasApi {
  submitted(state: 'draft' | 'submitted'): void;
  invalid(): void;
  failed(err: unknown): void;
}

export interface FormExtrasProps {
  engine: FormEngine;
  schema: FormSchema;
  mode: RenderMode;
  hasData: boolean;
  draftF: ResolvedFeature;
  toastsF: ResolvedFeature;
  t: Translator['t'];
  /** Receives what to do after a submit; null when the extras unmount. */
  onReady: (api: ExtrasApi | null) => void;
}

/** Drafts and toasts (loaded only when one of them is switched on). */
export function FormExtras({ engine, schema, mode, hasData, draftF, toastsF, t, onReady }: FormExtrasProps) {
  const draft = useDraft(engine, schema, mode, hasData, draftF);
  const [toasts, push] = useToasts(Number(toastsF.options.duration) || 3000);
  useEffect(() => {
    const toast = toastsF.enabled ? push : () => undefined;
    onReady({
      submitted: (state) => {
        if (state !== 'draft') draft.clear();
        toast(t(state === 'draft' ? 'Draft saved' : String(toastsF.options.success ?? 'Submitted')), 'success');
      },
      invalid: () => toast(t(String(toastsF.options.error ?? 'Please fix the errors and try again.')), 'error'),
      failed: (err) => toast(t(err instanceof Error ? err.message : String(toastsF.options.error ?? 'Submit failed')), 'error'),
    });
    // Messages from components (an API request button's success / error text).
    const off = engine.on('toast', (p) => {
      const m = p as { kind?: string; message?: unknown } | null;
      if (m?.message) toast(t(String(m.message)), m.kind === 'error' ? 'error' : 'success');
    });
    return () => {
      off();
      onReady(null);
    };
  }, [onReady, draft, toastsF, push, t, engine]);
  return (
    <>
      <DraftOffer draft={draft} t={t} />
      {toasts.length > 0 && <Toasts list={toasts} />}
    </>
  );
}
