/**
 * The live preview's fetch (spec section 10, "API mocks" and "Safety"): small, so the builder
 * loads it up front; the rest of the test lab loads on demand.
 */
/** A mocked API answer for the preview: the first mock whose method and URL match is used. */
export interface LabMock {
  /** Part of the URL to match ("/api/countries"), or a full URL; "*" matches any. */
  url: string;
  /** Default: any method. */
  method?: string;
  /** Default 200. */
  status?: number;
  /** JSON body of the answer. */
  body?: unknown;
  /** Wait before answering, to see loading states. */
  delayMs?: number;
}

/** One request the preview made, and what happened to it. */
export interface PreviewCall {
  method: string;
  url: string;
  outcome: 'mocked' | 'network' | 'blocked';
  status: number;
}

/** The mock answering a request, if any. */
export function findMock(mocks: LabMock[] | undefined, url: string, method = 'GET'): LabMock | undefined {
  return (mocks ?? []).find((m) => (!m.method || m.method.toUpperCase() === method.toUpperCase()) && (m.url === '*' || url.includes(m.url)));
}

/**
 * A fetch for the preview (spec section 10, Safety): mocked answers first; other GET requests go
 * to the network; any other method is refused, so the preview never saves or submits for real.
 * `log` hears every call and what happened to it.
 */
export function previewFetch(mocks: LabMock[] | undefined, log?: (call: PreviewCall) => void, real: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    const mock = findMock(mocks, url, method);
    if (mock) {
      if (mock.delayMs) await new Promise((r) => setTimeout(r, mock.delayMs));
      const status = mock.status ?? 200;
      log?.({ method, url, outcome: 'mocked', status });
      return new Response(mock.body === undefined ? '' : JSON.stringify(mock.body), { status, headers: { 'Content-Type': 'application/json' } });
    }
    if (method !== 'GET' && method !== 'HEAD') {
      log?.({ method, url, outcome: 'blocked', status: 403 });
      return new Response(JSON.stringify({ message: `Preview does not send ${method} requests. Add a mock for ${url} to test this answer.` }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    }
    const res = await real(input, init);
    log?.({ method, url, outcome: 'network', status: res.status });
    return res;
  };
}
