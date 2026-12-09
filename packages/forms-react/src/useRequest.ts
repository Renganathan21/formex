import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useFormContext } from './context.js';
import { loadRequest, type AuthConfig, type PreparedRequest, type RequestResult } from './request.js';
import { defaultRequestManager, type RequestManager } from './requests.js';

/** The API token settings of the form (options.auth, the auth prop or AuthContext). */
export function useRequestAuth(): AuthConfig | undefined {
  return useFormContext().options.auth;
}

/** The form's request manager (options.requests), or the one shared by every form. */
export function useRequestManager(): RequestManager {
  const { options } = useFormContext();
  return options.requests ?? defaultRequestManager;
}

export interface UseRequestOptions {
  /** False = do not load yet (lazy load: until the user opens the field). */
  enabled?: boolean;
  ttlMs?: number | undefined;
  noCache?: boolean | undefined;
}

export interface UseRequestState {
  result?: RequestResult;
  loading: boolean;
  error?: string;
  /** Drops this request's cached result and loads it again. */
  reload(): void;
}

const noop = () => undefined;

/**
 * Loads a prepared request through the request manager and re-renders when its result changes
 * (including background refreshes and other components loading the same request).
 */
export function useRequest(req: PreparedRequest | null, opts: UseRequestOptions = {}): UseRequestState {
  const manager = useRequestManager();
  const auth = useRequestAuth();
  const key = opts.enabled !== false && req ? req.key : '';
  const subscribe = useCallback((cb: () => void) => (key ? manager.subscribe(key, cb) : noop), [manager, key]);
  const getSnapshot = useCallback(() => (key ? manager.snapshot<RequestResult>(key) : undefined), [manager, key]);
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const gen = snap?.gen ?? 0;
  const { ttlMs, noCache } = opts;
  useEffect(() => {
    if (!key || !req) return;
    const ctrl = new AbortController();
    loadRequest(manager, req, { signal: ctrl.signal, ttlMs, noCache, auth }).catch(noop);
    return () => ctrl.abort();
    // Callers memoise `req` by its key; `gen` re-runs the load after invalidate().
  }, [key, req, gen, manager, ttlMs, noCache, auth]);
  const reload = useCallback(() => {
    if (key) manager.invalidate((k) => k === key);
  }, [manager, key]);
  return {
    ...(snap?.value ? { result: snap.value } : {}),
    loading: !!key && (!snap || snap.loading || (snap.at === 0 && !snap.error)),
    ...(snap?.error ? { error: snap.error } : {}),
    reload,
  };
}
