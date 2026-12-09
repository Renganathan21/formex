/**
 * Creating a record somewhere else and getting it back into the form.
 *
 * "Create new" (Pick List feature createNew) opens a page of the app: in a new tab, in this tab,
 * through the app's router, or inside a dialog. The URL gets `vfCreate=<request id>`. When that
 * page has saved the record it calls notifyRecordCreated(record); the form picks the record:
 * - a new tab or another window: through a BroadcastChannel (same origin only);
 * - a dialog (iframe) or a popup: through postMessage to the parent / opener (same origin only);
 * - this tab (the form page was left and is opened again): from storage, when the form mounts.
 * Stored results expire after an hour and are removed once taken.
 */

export const CREATE_PARAM = 'vfCreate';
const CHANNEL = 'formx';
const MESSAGE = 'formx:record-created';
const CREATED = 'formx-created:';
const PENDING = 'formx-create-pending:';
const TTL = 60 * 60 * 1000;

interface CreatedMessage {
  type: typeof MESSAGE;
  requestId: string;
  record: unknown;
}

const storage = (kind: 'local' | 'session'): Storage | null => {
  try {
    return kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
  } catch {
    return null;
  }
};

export function newRequestId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** The URL with vfCreate=<id> added to its query (before any #hash). */
export function withRequestId(url: string, requestId: string): string {
  const hash = url.indexOf('#');
  const base = hash >= 0 ? url.slice(0, hash) : url;
  const tail = hash >= 0 ? url.slice(hash) : '';
  return `${base}${base.includes('?') ? '&' : '?'}${CREATE_PARAM}=${encodeURIComponent(requestId)}${tail}`;
}

/** The request id of the current page (from ?vfCreate=), if it was opened by "Create new". */
export function createRequestOf(href: string = globalThis.location?.href ?? ''): string | null {
  try {
    return new URL(href, 'http://x').searchParams.get(CREATE_PARAM);
  } catch {
    return null;
  }
}

/** Remembers which request a field is waiting for (this tab), so a return to the form still picks it. */
export function rememberPending(scope: string, requestId: string): void {
  try {
    storage('session')?.setItem(PENDING + scope, requestId);
  } catch {
    // Storage blocked: the live channels still work.
  }
}

export function pendingOf(scope: string): string | null {
  try {
    return storage('session')?.getItem(PENDING + scope) ?? null;
  } catch {
    return null;
  }
}

export function clearPending(scope: string): void {
  try {
    storage('session')?.removeItem(PENDING + scope);
  } catch {
    // ignore
  }
}

/** A record stored for a request (and removes it), or undefined. */
export function takeCreated(requestId: string): unknown {
  const s = storage('local');
  try {
    const raw = s?.getItem(CREATED + requestId);
    if (!raw) return undefined;
    s?.removeItem(CREATED + requestId);
    const { at, record } = JSON.parse(raw) as { at: number; record: unknown };
    return Date.now() - at < TTL ? record : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Call this on the page that created the record (opened by "Create new"). The form that asked
 * picks the record, wherever it is: another tab, the parent of a dialog, or this tab when the
 * user goes back to it. Returns false when the page was not opened by "Create new".
 */
export function notifyRecordCreated(record: unknown, requestId: string | null = createRequestOf()): boolean {
  if (!requestId) return false;
  const msg: CreatedMessage = { type: MESSAGE, requestId, record };
  try {
    storage('local')?.setItem(CREATED + requestId, JSON.stringify({ at: Date.now(), record }));
  } catch {
    // Storage full or blocked: the live channels still work.
  }
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage(msg);
    ch.close();
  } catch {
    // No BroadcastChannel: postMessage and storage still work.
  }
  const origin = globalThis.location?.origin;
  const targets = [globalThis.parent, globalThis.opener as Window | null].filter((w): w is Window => !!w && w !== (globalThis as unknown as Window));
  for (const w of targets) {
    try {
      w.postMessage(msg, origin ?? '*');
    } catch {
      // A window of another origin: skipped.
    }
  }
  return true;
}

/** Calls `onRecord` when the record for `requestId` arrives (any channel). Returns a stop function. */
export function listenForCreated(requestId: string, onRecord: (record: unknown) => void): () => void {
  let done = false;
  const deliver = (data: unknown) => {
    const m = data as Partial<CreatedMessage> | null;
    if (done || !m || m.type !== MESSAGE || m.requestId !== requestId) return;
    done = true;
    takeCreated(requestId);
    onRecord(m.record);
  };
  const onMessage = (e: MessageEvent) => {
    if (e.origin === globalThis.location?.origin) deliver(e.data);
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === CREATED + requestId) {
      const rec = takeCreated(requestId);
      if (rec !== undefined) deliver({ type: MESSAGE, requestId, record: rec });
    }
  };
  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (e) => deliver(e.data);
  } catch {
    ch = null;
  }
  globalThis.addEventListener?.('message', onMessage);
  globalThis.addEventListener?.('storage', onStorage);
  return () => {
    done = true;
    ch?.close();
    globalThis.removeEventListener?.('message', onMessage);
    globalThis.removeEventListener?.('storage', onStorage);
  };
}
