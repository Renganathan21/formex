/**
 * Real schemas call fetch() and XMLHttpRequest from custom JS (application hooks, select
 * URLs, address lookups). A harness run must never reach a live API, so every request
 * fails fast with a recognisable error. Imported for its side effect by both adapters.
 */
const blocked = (what: string) => () => Promise.reject(new Error(`[compat-harness] network disabled: ${what}`));

export const blockedRequests: string[] = [];

function install(target: Record<string, unknown>): void {
  target.fetch = (input: unknown) => {
    blockedRequests.push(String(input instanceof Object && 'url' in (input as object) ? (input as { url: string }).url : input));
    return blocked('fetch')();
  };
}

install(globalThis as unknown as Record<string, unknown>);

export function blockWindowNetwork(win: Record<string, unknown>): void {
  install(win);
  // A stub XHR whose send() fails asynchronously, like a refused connection.
  win.XMLHttpRequest = function BlockedXHR(this: Record<string, unknown>) {
    this.open = (_m: string, url: string) => blockedRequests.push(String(url));
    this.setRequestHeader = () => undefined;
    this.send = () => setTimeout(() => (typeof this.onerror === 'function' ? (this.onerror as () => void)() : undefined), 0);
    this.abort = () => undefined;
    this.readyState = 0;
  } as unknown;
}
