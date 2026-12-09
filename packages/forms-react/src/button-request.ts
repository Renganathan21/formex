/**
 * Button action "request": an API call set up in the builder, with no code. It replaces the
 * custom-JavaScript buttons that collect some fields, POST them to an API with the user's token,
 * merge the answer into the form data and redraw:
 *
 *   { "type": "button", "action": "request", "formx": { "request": {
 *       "url": "/api/v2/business/application-hook/{{ data.hookId }}", "method": "POST",
 *       "send": ["product", "carMake"], "resultPath": "data", "into": "",
 *       "loadingKey": "quotesLoading", "validate": true,
 *       "success": "Quotes are ready.", "error": "We couldn't fetch quotes." } } }
 *
 * The token comes from the app's AuthContext / the form's auth option, like every other request.
 */
import { getPath, prepareRequest, sendRequest, type AuthConfig, type RequestConfig } from './request.js';
import type { FormEngine, FormError } from '@formx/forms-core';

export interface ButtonRequestSettings extends Partial<RequestConfig> {
  /** Fields sent in the body (POST/PUT/PATCH) or as query params (GET): keys or paths. "all" sends the whole data. */
  send?: string[] | 'all';
  /** Where the answer is in the response ("data.result"); empty: the whole response. */
  resultPath?: string;
  /** Where it goes: a data key ("response"), or empty to merge an object answer into the form data. */
  into?: string;
  /** A data key set to true while the request runs (templates and components can show a loading state). */
  loadingKey?: string;
  /** A data key that receives the error message when the request fails (cleared on success). */
  errorKey?: string;
  /** Check the form first; errors show as on submit and nothing is sent. */
  validate?: boolean;
  /** Button text while waiting ("Fetching quotes…"). */
  busyLabel?: string;
  /** A saved answer the builder shows on the canvas and in the preview ("Try it now"); never used at runtime. */
  sample?: unknown;
  /** Toast texts (the form's toasts feature shows them). */
  success?: string;
  error?: string;
}

export interface ButtonRequestContext {
  engine: FormEngine;
  nodeId: string;
  auth: AuthConfig | undefined;
  showErrors: () => FormError[];
  emit: (event: string, payload?: unknown) => void;
  component: unknown;
}

/** "page.x" is screen-only state, stored at "$page.x" (never submitted). */
export const dataPath = (path: string): string => (path === 'page' || path.startsWith('page.') ? `$${path}` : path);

/** Runs the request. Resolves true when it worked (never rejects): failures go to errorKey, the event and the toast. */
export async function runButtonRequest(s: ButtonRequestSettings, ctx: ButtonRequestContext): Promise<boolean> {
  const { engine } = ctx;
  if (s.validate && ctx.showErrors().length) return false;
  // "page.x" keys are screen-only state (data.$page.x): never submitted, never sent with "all".
  const setFlag = (key: string | undefined, v: unknown) => key && engine.setValue(dataPath(key), v, { userEdit: false, markDirty: false });
  const data = engine.getData();
  const own = new Set([s.loadingKey, s.errorKey, s.into, '$page'].filter(Boolean));
  const fields =
    s.send === 'all'
      ? Object.fromEntries(Object.entries(data).filter(([k]) => !own.has(k)))
      : Object.fromEntries((s.send ?? []).filter(Boolean).map((k) => [k.includes('.') ? k.split('.').pop()! : k, getPath(data, dataPath(k))]));
  setFlag(s.loadingKey, true);
  try {
    if (!s.url) throw new Error('No URL is set for this button.');
    const cfg: RequestConfig = { url: s.url, method: s.method ?? 'POST', ...(s.params ? { params: s.params } : {}), ...(s.headers ? { headers: s.headers } : {}), ...(s.body ? { body: s.body } : {}) };
    const req = prepareRequest(cfg, {}, (t) => engine.interpolate(t, ctx.nodeId), undefined, { body: fields });
    const res = await sendRequest(req, undefined, ctx.auth);
    if (!res.ok) {
      const msg = (res.raw && typeof res.raw === 'object' && ((res.raw as { error?: unknown; message?: unknown }).error ?? (res.raw as { message?: unknown }).message)) || `The server answered ${res.status}.`;
      throw new Error(String(msg));
    }
    const value = s.resultPath ? getPath(res.raw, s.resultPath) : res.raw;
    engine.batch(() => {
      if (s.into) engine.setValue(dataPath(s.into), value, { userEdit: false, markDirty: false });
      else if (value && typeof value === 'object' && !Array.isArray(value)) for (const [k, v] of Object.entries(value)) engine.setValue(k, v, { userEdit: false, markDirty: false });
      setFlag(s.errorKey, '');
    });
    ctx.emit('requestDone', { component: ctx.component, response: res.raw, value });
    if (s.success) engine.emit('toast', { kind: 'success', message: s.success });
    return true;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    setFlag(s.errorKey, message);
    ctx.emit('requestError', { component: ctx.component, error: message });
    engine.emit('toast', { kind: 'error', message: s.error || message });
    return false;
  } finally {
    setFlag(s.loadingKey, false);
  }
}
