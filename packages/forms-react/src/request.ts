import { retryable, type LoadOptions, type RequestManager } from './requests.js';

/**
 * Configurable HTTP requests for lookups (Pick List, Select with a URL source): method,
 * URL, query params, headers and body, every value a template. `{{text}}`, `{{page}}`,
 * `{{pageSize}}`, `{{skip}}`, `{{id}}` are filled by the component; `{{data.x}}`, `{{row.x}}`
 * and evalContext values (`{{token}}`) by the form engine.
 */
export interface KeyValue {
  key: string;
  value: string;
  /** Unticked rows are kept in the schema but not sent. */
  enabled?: boolean;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestConfig {
  url: string;
  method?: HttpMethod;
  params?: KeyValue[];
  headers?: KeyValue[];
  /** Request body template (usually JSON) for POST / PUT / PATCH. */
  body?: string;
  /** Dot path to the list in the response ("data.items"); empty = the response itself. */
  resultsPath?: string;
  /** Dot path to the total row count, for paging ("data.total"). */
  totalPath?: string;
}

export interface RequestResult {
  status: number;
  ok: boolean;
  items: unknown[];
  total?: number;
  raw: unknown;
  /** The URL that was called, after templates and params. */
  url: string;
}

/** Fills `{{name}}` placeholders from `vars` (dotted names too: {{filter.status}}); others are left for the engine. */
export function fillTemplate(text: string, vars: Record<string, unknown>): string {
  return text.replace(/\{\{\s*([A-Za-z_][\w.]*)\s*\}\}/g, (m, name: string) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name] ?? '') : m));
}

/** Values added to a request outside its templates (Pick List filters mapped to the API). */
export interface RequestExtras {
  query?: Record<string, string>;
  headers?: Record<string, string>;
  /** Merged into a JSON object body; sent as query params on GET. */
  body?: Record<string, unknown>;
}

export function getPath(obj: unknown, path: string | undefined): unknown {
  if (!path) return obj;
  let cur: unknown = obj;
  for (const k of path.split('.').filter(Boolean)) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

const active = (list: KeyValue[] | undefined) => (list ?? []).filter((x) => x && x.key && x.enabled !== false);

/** A request with every template resolved: what is sent, and the cache key for it. */
/**
 * The API token every request carries (one company-wide standard, set once): on <Form auth>,
 * <FormBuilder auth>, options.auth, or for the whole app with <AuthContext.Provider value={…}>.
 *
 *   { token: () => keycloak.token, header: 'Authorization', scheme: 'Bearer' }
 *
 * The token goes only to the app's own origin unless `origins` lists others ('*': every URL),
 * so a URL typed into a form cannot carry it to another site.
 */
export interface AuthConfig {
  /** The token, or a function returning the current one (it may refresh: async is fine). */
  token?: string | null | (() => string | null | undefined | Promise<string | null | undefined>);
  /** Header name. Default "Authorization". */
  header?: string;
  /** Put before the token. Default "Bearer"; "" sends the token as it is. */
  scheme?: string;
  /** More headers for every request (tenant, client id…). */
  headers?: Record<string, string>;
  /** Origins the token is sent to besides the app's own ("https://api.example.com"), or "*". */
  origins?: string[] | '*';
  /** The fetch every request uses (the builder preview's API mocks, tests). Default: the global fetch. */
  fetch?: typeof fetch;
}

/** Whether a URL may receive the token. */
export function authAllowed(auth: AuthConfig, url: string): boolean {
  if (auth.origins === '*') return true;
  const here = typeof location !== 'undefined' ? location.origin : 'http://localhost';
  let origin: string;
  try {
    origin = new URL(url, here).origin;
  } catch {
    return false;
  }
  return origin === here || (Array.isArray(auth.origins) && auth.origins.some((o) => o.replace(/\/+$/, '') === origin));
}

/** The headers auth adds to a request to `url` (none for a URL it may not go to). */
export async function authHeaders(auth: AuthConfig | undefined, url: string): Promise<Record<string, string>> {
  if (!auth || !authAllowed(auth, url)) return {};
  const out: Record<string, string> = { ...auth.headers };
  const raw = typeof auth.token === 'function' ? await auth.token() : auth.token;
  if (raw) {
    const scheme = auth.scheme ?? 'Bearer';
    out[auth.header || 'Authorization'] = scheme ? `${scheme} ${raw}` : raw;
  }
  return out;
}

export interface PreparedRequest {
  url: string;
  method: HttpMethod;
  headers: Record<string, string>;
  body?: string;
  resultsPath?: string;
  totalPath?: string;
  /** method, URL, headers and body: equal keys are the same request. */
  key: string;
}

/**
 * Resolves a request. `interpolate` resolves form placeholders ({{data.x}}); `vars` fills the
 * component's own ({{text}}, {{page}}). `query` adds params after the configured ones
 * (Form.io limit / skip / searchField), unless the configuration already sets them.
 */
export function prepareRequest(cfg: RequestConfig, vars: Record<string, unknown>, interpolate: (s: string) => string, query?: Record<string, string>, extras?: RequestExtras): PreparedRequest {
  const fill = (s: string) => interpolate(fillTemplate(s, vars));
  if (!cfg.url) throw new Error('No URL configured.');
  const base = typeof location !== 'undefined' ? location.href : 'http://localhost/';
  const url = new URL(fill(cfg.url), base);
  for (const p of active(cfg.params)) {
    const v = fill(p.value);
    if (v !== '') url.searchParams.set(fill(p.key), v);
  }
  for (const [k, v] of Object.entries(query ?? {})) if (!url.searchParams.has(k) && v !== '') url.searchParams.set(k, v);
  const method = cfg.method ?? 'GET';
  const extraQuery: Record<string, unknown> = { ...extras?.query, ...(method === 'GET' ? extras?.body : undefined) };
  for (const [k, v] of Object.entries(extraQuery)) if (v !== '' && v !== undefined && v !== null) url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  const headers: Record<string, string> = {};
  for (const h of active(cfg.headers)) headers[fill(h.key)] = fill(h.value);
  Object.assign(headers, extras?.headers);
  let body = method !== 'GET' && cfg.body ? fill(cfg.body) : undefined;
  if (method !== 'GET' && extras?.body && Object.keys(extras.body).length) body = mergeBody(body, extras.body);
  if (body !== undefined && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
  const headerKey = Object.keys(headers).sort().map((k) => `${k}:${headers[k]}`).join('|');
  return {
    url: url.toString(),
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
    ...(cfg.resultsPath ? { resultsPath: cfg.resultsPath } : {}),
    ...(cfg.totalPath ? { totalPath: cfg.totalPath } : {}),
    key: [`${method} ${url.toString()}`, headerKey, body ?? '', cfg.resultsPath ?? '', cfg.totalPath ?? ''].join(' ¦ '),
  };
}

/** A JSON object body with `fields` set; a body that is not a JSON object is left as it is. */
function mergeBody(body: string | undefined, fields: Record<string, unknown>): string | undefined {
  if (body === undefined || body.trim() === '') return JSON.stringify(fields);
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return JSON.stringify({ ...(parsed as object), ...fields });
  } catch {
    // not JSON
  }
  return body;
}

/** Sends a prepared request and reads the list (and total) out of the response. */
export async function sendRequest(req: PreparedRequest, signal?: AbortSignal, auth?: AuthConfig): Promise<RequestResult> {
  // Headers the request configures itself win over the standard ones.
  const headers = auth ? { ...(await authHeaders(auth, req.url)), ...req.headers } : req.headers;
  const init: RequestInit = { method: req.method, headers, ...(signal ? { signal } : {}), ...(req.body !== undefined ? { body: req.body } : {}) };
  const res = await (auth?.fetch ?? fetch)(req.url, init);
  const text = await res.text();
  let raw: unknown = text;
  try {
    raw = text ? JSON.parse(text) : null;
  } catch {
    // keep the text
  }
  const list = getPath(raw, req.resultsPath);
  const total = req.totalPath ? Number(getPath(raw, req.totalPath)) : undefined;
  return { status: res.status, ok: res.ok, items: Array.isArray(list) ? list : list && typeof list === 'object' ? [list] : [], ...(Number.isFinite(total) ? { total: total! } : {}), raw, url: req.url };
}

/** Runs a request directly (no cache). Errors reject with a readable message. */
export async function runRequest(cfg: RequestConfig, vars: Record<string, unknown>, interpolate: (s: string) => string, signal?: AbortSignal, auth?: AuthConfig): Promise<RequestResult> {
  return sendRequest(prepareRequest(cfg, vars, interpolate), signal, auth);
}

/**
 * Runs a request through a request manager: cached, merged with identical requests in flight,
 * retried on network errors and 5xx (GET only). Rejects on HTTP errors, which are not cached.
 */
export function loadRequest(manager: RequestManager, req: PreparedRequest, options: LoadOptions & { auth?: AuthConfig | undefined } = {}): Promise<RequestResult> {
  const { auth, ...opts } = options;
  return manager.load(
    req.key,
    async (signal) => {
      let r: RequestResult;
      try {
        r = await sendRequest(req, signal, auth);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        throw retryable(new Error(`Network error: ${err instanceof Error ? err.message : String(err)}`));
      }
      if (!r.ok) {
        const err = new Error(`HTTP ${r.status}`);
        throw r.status >= 500 ? retryable(err) : err;
      }
      return r;
    },
    { ...opts, retry: opts.retry !== false && req.method === 'GET' },
  );
}
