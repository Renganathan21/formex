/**
 * One request manager for every lookup (Select with a URL source, Pick List, grid lookups):
 *
 *  - dedupe:   the same request in flight from 50 grid rows is one network call;
 *  - cache:    results are kept per resolved request (method, URL, headers, body), shared by
 *              every form that uses the same manager; `ttlMs` sets how long a result is fresh;
 *  - stale-while-revalidate: an expired result is shown at once and refreshed in the background;
 *  - abort:    a caller that goes away (typing on, unmounting) cancels its wait; the network call
 *              is cancelled only when no caller is left;
 *  - retry:    GETs that fail on the network or with 5xx are retried with backoff;
 *  - LRU:      at most `maxEntries` results are kept.
 *
 * Components read results through `subscribe` / `snapshot` (useSyncExternalStore), so a
 * background refresh re-renders exactly the fields that show that request.
 */

export interface RequestManagerOptions {
  /** How long a result stays fresh. Default 5 minutes. */
  ttlMs?: number;
  /** Results kept before the least recently used are dropped. Default 300. */
  maxEntries?: number;
  /** Retries for idempotent requests on network errors / 5xx. Default 1. */
  retries?: number;
  /** First retry delay; doubles each retry. Default 300 ms. */
  retryDelayMs?: number;
}

export interface LoadOptions {
  signal?: AbortSignal | undefined;
  /** Overrides the manager's freshness for this call. 0 = always refetch (still deduped). */
  ttlMs?: number | undefined;
  /** Skip the cache for this call (Form.io ignoreCache); concurrent calls are still merged. */
  noCache?: boolean | undefined;
  /** Allow retries (only for idempotent requests). Default true. */
  retry?: boolean | undefined;
}

/** What a component renders from: stable object identity until the entry changes. */
export interface RequestSnapshot<T = unknown> {
  value?: T;
  error?: string;
  loading: boolean;
  /** When the value was fetched (ms epoch); 0 when none yet. */
  at: number;
  /** Bumped by invalidate(): readers that see it change load again. */
  gen: number;
}

export interface RequestStats {
  network: number;
  hits: number;
  deduped: number;
  stale: number;
  retries: number;
  entries: number;
}

export interface RequestManager {
  /** Loads `key` with `fetcher` unless a fresh result is cached or the same key is in flight. */
  load<T>(key: string, fetcher: (signal: AbortSignal) => Promise<T>, opts?: LoadOptions): Promise<T>;
  /** Current state of a key, for useSyncExternalStore. */
  snapshot<T = unknown>(key: string): RequestSnapshot<T> | undefined;
  subscribe(key: string, listener: () => void): () => void;
  /** Drops cached results: all, by key prefix, or by predicate. In-flight calls finish. */
  invalidate(match?: string | ((key: string) => boolean)): void;
  stats(): RequestStats;
}

interface Entry {
  snap: RequestSnapshot;
  promise?: Promise<unknown> | undefined;
  controller?: AbortController | undefined;
  waiters: number;
  listeners: Set<() => void>;
}

const abortError = () => {
  const e = new Error('Aborted');
  e.name = 'AbortError';
  return e;
};
const isAbort = (e: unknown) => e instanceof Error && e.name === 'AbortError';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      reject(abortError());
    }, { once: true });
  });

/** Thrown by fetchers for responses worth retrying (network failures, 5xx). */
export function retryable(err: Error): Error & { retryable: true } {
  return Object.assign(err, { retryable: true as const });
}

export function createRequestManager(options: RequestManagerOptions = {}): RequestManager {
  const ttlDefault = options.ttlMs ?? 5 * 60_000;
  const maxEntries = options.maxEntries ?? 300;
  const retries = options.retries ?? 1;
  const retryDelay = options.retryDelayMs ?? 300;
  const entries = new Map<string, Entry>();
  const stats: Omit<RequestStats, 'entries'> = { network: 0, hits: 0, deduped: 0, stale: 0, retries: 0 };

  const entryOf = (key: string): Entry => {
    let e = entries.get(key);
    if (!e) {
      e = { snap: { loading: false, at: 0, gen: 0 }, waiters: 0, listeners: new Set() };
      entries.set(key, e);
      trim();
    } else {
      // LRU: most recently used last.
      entries.delete(key);
      entries.set(key, e);
    }
    return e;
  };

  function trim(): void {
    if (entries.size <= maxEntries) return;
    for (const [k, e] of entries) {
      if (entries.size <= maxEntries) break;
      if (!e.promise && !e.listeners.size) entries.delete(k);
    }
  }

  const setSnap = (e: Entry, snap: RequestSnapshot) => {
    e.snap = snap;
    for (const l of [...e.listeners]) l();
  };

  /** Starts the network call for an entry (one at a time per key). */
  function start<T>(e: Entry, fetcher: (signal: AbortSignal) => Promise<T>, allowRetry: boolean): Promise<T> {
    const controller = new AbortController();
    e.controller = controller;
    stats.network++;
    setSnap(e, { ...e.snap, loading: true });
    const run = async (): Promise<T> => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await fetcher(controller.signal);
        } catch (err) {
          const again = allowRetry && attempt < retries && !isAbort(err) && (err as { retryable?: boolean }).retryable === true;
          if (!again) throw err;
          stats.retries++;
          await wait(retryDelay * 2 ** attempt, controller.signal);
        }
      }
    };
    const p = run().then(
      (value) => {
        if (e.promise === p) {
          e.promise = undefined;
          e.controller = undefined;
          setSnap(e, { value, loading: false, at: Date.now(), gen: e.snap.gen });
        }
        return value;
      },
      (err: unknown) => {
        if (e.promise === p) {
          e.promise = undefined;
          e.controller = undefined;
          // An aborted call leaves the previous value in place.
          setSnap(e, isAbort(err) ? { ...e.snap, loading: false } : { ...e.snap, loading: false, error: message(err) });
        }
        throw err;
      },
    );
    e.promise = p;
    return p;
  }

  /** The caller's view of a shared promise: its own abort rejects only its wait. */
  function join<T>(e: Entry, p: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
    if (!signal) {
      e.waiters++;
      return p.finally(() => {
        e.waiters--;
      });
    }
    if (signal.aborted) return Promise.reject(abortError());
    e.waiters++;
    return new Promise<T>((resolve, reject) => {
      let done = false;
      const leave = () => {
        if (done) return;
        done = true;
        e.waiters--;
        signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        leave();
        // Nobody waits any more: cancel the network call.
        if (e.waiters <= 0 && e.promise === p) e.controller?.abort();
        reject(abortError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      p.then(
        (v) => {
          leave();
          resolve(v);
        },
        (err: unknown) => {
          leave();
          reject(err as Error);
        },
      );
    });
  }

  const manager: RequestManager = {
    load<T>(key: string, fetcher: (signal: AbortSignal) => Promise<T>, opts: LoadOptions = {}): Promise<T> {
      const e = entryOf(key);
      const ttl = opts.ttlMs ?? ttlDefault;
      const hasValue = e.snap.at > 0 && !opts.noCache;
      const fresh = hasValue && Date.now() - e.snap.at < ttl;
      if (fresh) {
        stats.hits++;
        return Promise.resolve(e.snap.value as T);
      }
      if (e.promise) {
        stats.deduped++;
        if (hasValue) return Promise.resolve(e.snap.value as T);
        return join(e, e.promise as Promise<T>, opts.signal);
      }
      const p = start(e, fetcher, opts.retry !== false);
      if (hasValue) {
        // Stale: answer now, refresh in the background (nobody's abort cancels it).
        stats.stale++;
        p.catch(() => undefined);
        return Promise.resolve(e.snap.value as T);
      }
      return join(e, p, opts.signal);
    },
    snapshot<T>(key: string) {
      return entries.get(key)?.snap as RequestSnapshot<T> | undefined;
    },
    subscribe(key, listener) {
      const e = entryOf(key);
      e.listeners.add(listener);
      return () => {
        e.listeners.delete(listener);
      };
    },
    invalidate(match) {
      for (const [k, e] of entries) {
        const hit = match === undefined ? true : typeof match === 'string' ? k.startsWith(match) : match(k);
        if (!hit) continue;
        if (e.promise || e.listeners.size) setSnap(e, { loading: !!e.promise, at: 0, gen: e.snap.gen + 1 });
        else entries.delete(k);
      }
    },
    stats: () => ({ ...stats, entries: entries.size }),
  };
  return manager;
}

/** Shared by every form on the page unless a form passes its own (`options.requests`). */
export const defaultRequestManager: RequestManager = createRequestManager();
