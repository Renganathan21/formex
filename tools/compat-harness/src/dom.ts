import { JSDOM } from 'jsdom';
import { blockWindowNetwork } from './network.js';

let installed: JSDOM | undefined;

/**
 * Installs a jsdom window as Node globals so @formio/js can run headless.
 *
 * Form.io's dependencies read browser globals at import time (inputmask reads
 * matchMedia, choices.js reads navigator), so this must run before the first
 * import of @formio/js. Idempotent.
 */
export function installDom(): JSDOM {
  if (installed) return installed;
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const win = dom.window as unknown as Record<string, unknown>;

  // jsdom has no matchMedia; inputmask needs it at import time.
  win.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  });

  const target = globalThis as unknown as Record<string, unknown>;
  // Node 24 ships its own Event, CustomEvent and EventTarget. jsdom's dispatchEvent
  // rejects Node's events, so these must be jsdom's even though Node defines them.
  const forceFromDom = new Set(['Event', 'CustomEvent', 'EventTarget', 'MessageEvent', 'navigator']);
  for (const key of Object.getOwnPropertyNames(dom.window)) {
    if (key in target && !forceFromDom.has(key)) continue;
    try {
      Object.defineProperty(target, key, { value: win[key], configurable: true, writable: true });
    } catch {
      // Some window properties are non-configurable getters; Form.io does not need them.
    }
  }
  blockWindowNetwork(win);
  blockWindowNetwork(target);
  target.window = dom.window;
  installed = dom;
  return dom;
}
