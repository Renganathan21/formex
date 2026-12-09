/**
 * The sandboxed frame a code block runs in (spec 15.9): an <iframe sandbox="allow-scripts">
 * without allow-same-origin, so it has an opaque origin: no access to the page's DOM, cookies,
 * storage or tokens. A strict CSP blocks network access and outside scripts (only the app's
 * sandbox runtime, for React blocks). The page and the block talk over a MessageChannel; the
 * block sees only the ctx API below, with the data it declared in `reads`.
 *
 * Block → page: ready, height, set, emit, call, navigate, toast, error, pong.
 * Page → block: init, update, event, ping.
 */

/** Runs first in the frame: sets up ctx and waits for the page's init message. */
const BOOT = String.raw`(function () {
  'use strict';
  var port = null, ctx = null, cleanup = null, root = document.getElementById('formx-root');
  var listeners = {}, block = null, booted = false, reactRoot = null, kind = document.documentElement.getAttribute('data-kind');
  var queue = [];
  function send(m) { if (port) port.postMessage(m); else queue.push(m); }
  function fail(e) { send({ t: 'error', message: String((e && (e.message || e.reason && e.reason.message)) || e || 'error') }); }
  window.addEventListener('error', function (e) { fail(e.error || e.message); });
  window.addEventListener('unhandledrejection', function (e) { fail(e.reason || 'unhandled rejection'); });
  var modules = window.__formxModules || {};
  window.__formx = {
    require: function (name) { if (Object.prototype.hasOwnProperty.call(modules, name)) return modules[name]; throw new Error('Import not allowed in a code block: ' + name); },
    define: function (exp) { block = exp; },
  };
  function fire(name, payload) { (listeners[name] || []).slice().forEach(function (fn) { try { fn(payload); } catch (e) { fail(e); } }); }
  function makeCtx(m) {
    return {
      data: m.data, page: m.page, props: m.props, mode: m.mode, reducedMotion: m.reducedMotion, theme: m.theme,
      setValue: function (path, value) { send({ t: 'set', path: String(path), value: value }); },
      emit: function (name, payload) { send({ t: 'emit', name: String(name), payload: payload }); },
      call: function (source) { send({ t: 'call', source: String(source) }); },
      navigate: function (to) { send({ t: 'navigate', to: String(to) }); },
      toast: function (message, kind) { send({ t: 'toast', message: String(message), kind: kind }); },
      on: function (name, fn) { (listeners[name] = listeners[name] || []).push(fn); return function () { listeners[name] = (listeners[name] || []).filter(function (f) { return f !== fn; }); }; },
    };
  }
  function renderReact() {
    var R = modules.react, D = modules['react-dom/client'];
    var C = block && (block.default || block);
    if (!R || !D) throw new Error('The sandbox runtime (React) did not load.');
    if (typeof C !== 'function') throw new Error('A React block needs a default export component.');
    if (!reactRoot) reactRoot = D.createRoot(root);
    var props = Object.assign({}, ctx.props, { ctx: ctx, data: ctx.data, page: ctx.page, emit: ctx.emit, setValue: ctx.setValue, call: ctx.call, navigate: ctx.navigate, toast: ctx.toast, reducedMotion: ctx.reducedMotion });
    reactRoot.render(R.createElement(C, props));
  }
  function mountBlock(m) {
    if (kind === 'react') return renderReact();
    root.innerHTML = m.html || '';
    var mount = block && (block.mount || (block.default && block.default.mount) || (typeof block.default === 'function' ? block.default : null));
    if (mount) { var c = mount(root, ctx); if (typeof c === 'function') cleanup = c; }
  }
  var lastH = -1;
  function measure() { var h = Math.ceil(document.documentElement.scrollHeight); if (h !== lastH) { lastH = h; send({ t: 'height', h: h }); } }
  window.addEventListener('message', function (e) {
    if (booted || e.source !== window.parent || !e.data || e.data.t !== 'init' || !e.ports || !e.ports[0]) return;
    booted = true;
    port = e.ports[0];
    var early = queue; queue = [];
    early.forEach(function (q) { port.postMessage(q); });
    if (early.some(function (q) { return q.t === 'error'; })) return;
    var m = e.data;
    ctx = makeCtx(m);
    port.onmessage = function (ev) {
      var x = ev.data || {};
      if (x.t === 'ping') return send({ t: 'pong', n: x.n });
      if (x.t === 'event') return fire(x.name, x.payload);
      if (x.t === 'update') {
        ctx.data = x.data; ctx.page = x.page; ctx.props = x.props; ctx.mode = x.mode;
        try {
          if (kind === 'react') renderReact();
          else if (!cleanup && !(block && (block.mount || block.default))) root.innerHTML = x.html || '';
          fire('change', ctx);
        } catch (err) { fail(err); }
      }
    };
    try { mountBlock(m); } catch (err) { return fail(err); }
    if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(document.documentElement);
    measure();
    send({ t: 'ready' });
  });
  window.addEventListener('pagehide', function () { if (cleanup) try { cleanup(); } catch (e) {} });
})();`;

/** Code inside an inline <script>: "</script" and "<!--" would end or confuse the element. */
const inlineSafe = (code: string) => code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

export interface FrameDoc {
  kind: 'html' | 'react';
  css: string;
  js: string;
  /** Script with React and the allowed modules (formxReact). */
  runtimeUrl?: string | undefined;
}

/** The frame's whole document (srcdoc). */
export function frameDocument(d: FrameDoc): string {
  let runtimeOrigin = '';
  if (d.runtimeUrl) {
    try {
      runtimeOrigin = new URL(d.runtimeUrl, typeof location !== 'undefined' ? location.href : 'http://localhost/').origin;
    } catch {
      runtimeOrigin = '';
    }
  }
  // No network (connect-src), no frames, no forms, no plugins; scripts: inline + the runtime only.
  const csp = [
    "default-src 'none'",
    `script-src 'unsafe-inline'${runtimeOrigin ? ` ${runtimeOrigin}` : ''}`,
    "style-src 'unsafe-inline'",
    'img-src data: blob: https:',
    'font-src data: https:',
    'media-src data: blob: https:',
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
  // A module wrapper: exports, require (allowlisted modules only), then hand the exports over.
  const wrapped = d.js.trim()
    ? `(function(){var module={exports:{}},exports=module.exports,require=window.__formx.require;\n${d.js}\n;if(typeof mount==='function'&&!module.exports.mount)module.exports.mount=mount;window.__formx.define(module.exports);})();`
    : '';
  return [
    '<!doctype html>',
    `<html data-kind="${d.kind}"><head><meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '<style>html,body{margin:0;padding:0;background:transparent;color:inherit;font:14px/1.5 system-ui,sans-serif;overflow:hidden}#formx-root{display:flow-root}</style>',
    `<style>${d.css.replace(/<\/(style)/gi, '<\\/$1')}</style>`,
    d.kind === 'react' && d.runtimeUrl ? `<script src="${d.runtimeUrl.replace(/"/g, '&quot;')}"></script>` : '',
    '</head><body><div id="formx-root"></div>',
    `<script>${inlineSafe(BOOT)}</script>`,
    wrapped ? `<script>${inlineSafe(wrapped)}</script>` : '',
    '</body></html>',
  ].join('');
}

/** Messages a block may send. */
export type FromBlock =
  | { t: 'ready' }
  | { t: 'pong'; n: number }
  | { t: 'height'; h: number }
  | { t: 'set'; path: string; value: unknown }
  | { t: 'emit'; name: string; payload?: unknown }
  | { t: 'call'; source: string }
  | { t: 'navigate'; to: string }
  | { t: 'toast'; message: string; kind?: string }
  | { t: 'error'; message: string };
