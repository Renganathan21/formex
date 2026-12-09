/**
 * formxCode / formxReact on the page (spec 15.3, 15.9). The block runs in a sandboxed frame
 * (or, when the app allows it, "trusted" on the page itself), sees only the data it declared in
 * `reads`, may write only its `writes` and send only its `emits`. Everything it asks for is
 * checked here, never trusted. A block that fails, does not start, stops answering or floods the
 * page with messages is stopped and replaced by a short message; the rest of the form works.
 */
import * as React from 'react';
import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as ReactDomClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';
import { parsePath, setIn, type FormEngine } from '@formx/forms-core';
import { BuilderContext, NavigateContext, useFormContext, type ComponentRenderProps, type NavigateFn } from '@formx/forms-react';
import { sanitizeHtml } from '@formx/forms-renderer';
import type { CodeBlockSchema, CodeOptions, CodeVerdict } from '@formx/forms-core';
import { codeHash, codeVerdict, normalizeCodePath as normalize, pathAllowed, runnableJs } from '@formx/forms-core/code';
import { frameDocument, type FromBlock } from './frame.js';

/** Where a declared path lives in the engine: data.x → x, page.x → $page.x. */
const enginePath = (p: string) => {
  const n = normalize(p);
  return n.startsWith('page') ? `$${n}` : n.slice(5);
};

/** The data a block may see: only its reads, as { data, page }. */
function readsOf(engine: FormEngine, reads: string[] | undefined) {
  let data: Record<string, unknown> = {};
  let page: Record<string, unknown> = {};
  for (const r of reads ?? []) {
    const n = normalize(r);
    const value = engine.getValue(enginePath(n));
    if (value === undefined) continue;
    const isPage = n === 'page' || n.startsWith('page.');
    const rest = n.slice(5);
    if (isPage && !rest) page = { ...(value as object) };
    else if (isPage) page = setIn(page, parsePath(rest), structuredClone(value)) as Record<string, unknown>;
    else data = setIn(data, parsePath(rest), structuredClone(value)) as Record<string, unknown>;
  }
  return { data, page };
}

/** Props: literals, { bind: "data.x" }, "{{ expr }}" templates, JSON Logic, { $expr }. */
function propsOf(engine: FormEngine, nodeId: string, props: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    try {
      if (v && typeof v === 'object' && typeof (v as { bind?: unknown }).bind === 'string') out[k] = structuredClone(engine.getValue(enginePath((v as { bind: string }).bind)));
      else if (typeof v === 'string' && (v.includes('{{') || v.includes('{%'))) {
        const whole = /^\s*\{\{([\s\S]+)\}\}\s*$/.exec(v);
        out[k] = whole ? engine.evaluate(whole[1]!.trim(), nodeId, 'value') : engine.interpolate(v, nodeId);
      } else if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = engine.evaluate(v, nodeId, 'value');
      else out[k] = v;
    } catch {
      out[k] = undefined;
    }
  }
  return JSON.parse(JSON.stringify(out)) as Record<string, unknown>;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

type Stopped = { kind: 'refused' | 'stopped'; message: string };

export function CodeBlock({ node, state }: ComponentRenderProps) {
  const ctx = useFormContext();
  const builder = useContext(BuilderContext);
  const appNavigate = useContext(NavigateContext);
  const c = state.schema as CodeBlockSchema;
  const options = ctx.options.code as CodeOptions | undefined;
  const hash = useMemo(() => codeHash(c), [c]);
  const verdict: CodeVerdict = codeVerdict(c, hash, options);

  if (builder) {
    const status = c.approval?.status === 'approved' ? (c.approval.hash === hash ? 'approved' : 'changed since approval') : 'not approved';
    return (
      <div className="vf-css-chip vf-code-chip" data-key={node.key}>
        <b>{c.type === 'formxReact' ? 'React block' : 'Code block'}</b>
        <span>
          {c.sandbox === 'trusted' ? 'runs on the page' : 'sandboxed'} · {status} · reads {(c.reads ?? []).join(', ') || 'nothing'}
        </span>
      </div>
    );
  }
  if (!verdict.run) {
    return (
      <div className="vf-code vf-code-off" role="note" data-key={node.key}>
        {verdict.reason}
      </div>
    );
  }
  return <Running c={c} nodeId={node.id} nodeKey={node.key} preview={verdict.preview} options={options!} engine={ctx.engine} emit={ctx.emit} navigate={ctx.options.navigate ?? appNavigate} mode={ctx.mode} />;
}

interface RunningProps {
  c: CodeBlockSchema;
  nodeId: string;
  nodeKey: string;
  preview: boolean;
  options: CodeOptions;
  engine: FormEngine;
  emit: (event: string, payload?: unknown) => void;
  navigate: NavigateFn | undefined;
  mode: string;
}

function Running({ c, nodeId, nodeKey, preview, options, engine, emit, navigate, mode }: RunningProps) {
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const [height, setHeight] = useState(0);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const kind = c.type === 'formxReact' ? 'react' : 'html';
  const js = runnableJs(c);
  const sandbox = c.sandbox ?? 'iframe';
  const doc = useMemo(() => (sandbox === 'iframe' ? frameDocument({ kind, css: c.css ?? '', js, runtimeUrl: options.runtimeUrl }) : ''), [sandbox, kind, c.css, js, options.runtimeUrl]);

  useEffect(() => {
    let alive = true;
    const log = (what: string, detail: Record<string, unknown>) => {
      if (typeof console !== 'undefined') console.warn(`FormX: code block "${nodeKey}" ${what}`, detail);
      emit('codeRefused', { key: nodeKey, what, ...detail });
    };
    const stop = (message: string) => {
      if (!alive) return;
      alive = false;
      setStopped({ kind: 'stopped', message });
    };
    const snapshot = () => {
      const { data, page } = readsOf(engine, c.reads);
      const html = kind === 'html' ? sanitizeHtml(engine.interpolate(c.html ?? '', nodeId)) : '';
      return { data, page, props: propsOf(engine, nodeId, c.props), html, mode };
    };

    // Requests from the block: checked against what it declared, plain values only.
    const limit = options.rateLimit ?? 30;
    let windowStart = Date.now();
    let count = 0;
    const handle = (m: FromBlock) => {
      if (!alive || !m || typeof m !== 'object') return;
      if (m.t === 'set' || m.t === 'emit' || m.t === 'call' || m.t === 'navigate' || m.t === 'toast') {
        const now = Date.now();
        if (now - windowStart > 1000) {
          windowStart = now;
          count = 0;
        }
        if (++count > limit) return stop('This block was stopped: it sent too many requests.');
      }
      switch (m.t) {
        case 'height':
          setHeight(Math.max(0, Math.min(Number(m.h) || 0, 20000)));
          return;
        case 'error':
          return stop(`This block stopped with an error: ${String(m.message).slice(0, 300)}`);
        case 'set': {
          const path = String(m.path);
          if (!pathAllowed(path, c.writes)) return log('tried to write outside its writes list', { path });
          engine.setValue(enginePath(path), JSON.parse(JSON.stringify(m.value ?? null)), { userEdit: true });
          return;
        }
        case 'emit': {
          const name = String(m.name);
          if (!(c.emits ?? []).includes(name)) return log('sent an event it did not declare', { event: name });
          const payload = m.payload === undefined ? undefined : JSON.parse(JSON.stringify(m.payload));
          emit('customEvent', { type: name, component: c, data: engine.getData(), payload });
          engine.emit(name, { component: c, payload });
          return;
        }
        case 'call':
          // A data source with this key runs again (formxDataSource listens for it).
          engine.emit(`source:${String(m.source)}`, { component: c });
          return;
        case 'toast':
          engine.emit('toast', { kind: ['success', 'error', 'info'].includes(String(m.kind)) ? m.kind : 'info', message: String(m.message).slice(0, 500) });
          return;
        case 'navigate': {
          const to = String(m.to);
          if (navigate && !/^[a-z][a-z0-9+.-]*:/i.test(to) && !to.startsWith('//')) return navigate(to, { reason: 'action' });
          let url: URL;
          try {
            url = new URL(to, location.href);
          } catch {
            return log('tried to open an invalid address', { to });
          }
          if (url.origin !== location.origin) return log('tried to leave the app', { to });
          location.assign(url.href);
          return;
        }
      }
    };

    // ---------------------------------------------------------------- iframe
    if (sandbox === 'iframe') {
      const frame = frameRef.current;
      if (!frame) return;
      const channel = new MessageChannel();
      let ready = false;
      let missed = 0;
      let pingN = 0;
      let last = '';
      channel.port1.onmessage = (e: MessageEvent<FromBlock>) => {
        const m = e.data;
        if (m?.t === 'ready') ready = true;
        if (m?.t === 'pong') missed = 0;
        handle(m);
      };
      const onLoad = () => {
        const first = snapshot();
        last = JSON.stringify(first);
        frame.contentWindow?.postMessage({ t: 'init', ...first, reducedMotion: reducedMotion(), theme: {} }, '*', [channel.port2]);
      };
      frame.addEventListener('load', onLoad);
      const startTimer = setTimeout(() => !ready && stop('This block did not start in time.'), options.startTimeoutMs ?? 5000);
      const heartbeat = setInterval(() => {
        if (!ready) return;
        if (++missed > 3) return stop('This block stopped responding.');
        channel.port1.postMessage({ t: 'ping', n: ++pingN });
      }, 2000);
      const unsubscribe = engine.subscribe(() => {
        if (!alive || !ready) return;
        const next = snapshot();
        const json = JSON.stringify(next);
        if (json === last) return;
        last = json;
        channel.port1.postMessage({ t: 'update', ...next });
      });
      return () => {
        alive = false;
        frame.removeEventListener('load', onLoad);
        clearTimeout(startTimer);
        clearInterval(heartbeat);
        unsubscribe();
        channel.port1.close();
      };
    }

    // ---------------------------------------------------------------- trusted (the app allowed it)
    const host = hostRef.current;
    if (!host) return;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '';
    const style = document.createElement('style');
    style.textContent = c.css ?? '';
    const root = document.createElement('div');
    shadow.append(style, root);
    const listeners = new Map<string, Array<(p: unknown) => void>>();
    const first = snapshot();
    const api = {
      ...first,
      reducedMotion: reducedMotion(),
      theme: {},
      setValue: (path: string, value: unknown) => handle({ t: 'set', path, value }),
      emit: (name: string, payload?: unknown) => handle({ t: 'emit', name, payload }),
      call: (source: string) => handle({ t: 'call', source }),
      navigate: (to: string) => handle({ t: 'navigate', to }),
      toast: (message: string, kind?: string) => handle({ t: 'toast', message, ...(kind ? { kind } : {}) }),
      on: (name: string, fn: (p: unknown) => void) => {
        listeners.set(name, [...(listeners.get(name) ?? []), fn]);
        return () => listeners.set(name, (listeners.get(name) ?? []).filter((f) => f !== fn));
      },
    };
    const modules: Record<string, unknown> = { react: React, 'react/jsx-runtime': JsxRuntime, 'react-dom/client': ReactDomClient };
    let cleanup: unknown;
    let reactRoot: ReactDomClient.Root | null = null;
    let exports: Record<string, unknown> = {};
    const render = () => {
      const C = (exports.default ?? exports) as React.ComponentType<Record<string, unknown>>;
      reactRoot ??= ReactDomClient.createRoot(root);
      reactRoot.render(React.createElement(C, { ...api.props, ctx: api, data: api.data, page: api.page, emit: api.emit, setValue: api.setValue, call: api.call, navigate: api.navigate, toast: api.toast, reducedMotion: api.reducedMotion }));
    };
    // Started after this commit's effects: the form's own handlers (onCustomEvent) are connected
    // by then, so what the block does while mounting reaches the app.
    const start = () => {
      if (!alive) return;
      try {
        const module = { exports: {} as Record<string, unknown> };
        const require = (name: string) => {
          if (name in modules) return modules[name];
          throw new Error(`Import not allowed in a code block: ${name}`);
        };
        // Trusted blocks only: the app opted in (options.code.trusted).
        new Function('module', 'exports', 'require', `${js}\n;if(typeof mount==='function'&&!module.exports.mount)module.exports.mount=mount;`)(module, module.exports, require);
        exports = module.exports;
        if (kind === 'react') render();
        else {
          root.innerHTML = first.html;
          const mount = exports.mount as ((el: HTMLElement, ctx: unknown) => unknown) | undefined;
          if (typeof mount === 'function') cleanup = mount(root, api);
        }
      } catch (err) {
        stop(`This block stopped with an error: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    queueMicrotask(start);
    let last = JSON.stringify(first);
    const unsubscribe = engine.subscribe(() => {
      if (!alive) return;
      const next = snapshot();
      const json = JSON.stringify(next);
      if (json === last) return;
      last = json;
      Object.assign(api, next);
      try {
        if (kind === 'react') render();
        else if (!cleanup && typeof exports.mount !== 'function') root.innerHTML = next.html;
        for (const fn of listeners.get('change') ?? []) fn(api);
      } catch (err) {
        stop(`This block stopped with an error: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    return () => {
      alive = false;
      unsubscribe();
      try {
        if (typeof cleanup === 'function') (cleanup as () => void)();
      } catch {
        // a failing cleanup must not break unmounting
      }
      const r = reactRoot;
      if (r) queueMicrotask(() => r.unmount());
    };
  }, [c, js, kind, sandbox, doc, nodeId, nodeKey, options, engine, emit, navigate, mode]);

  if (stopped) {
    return (
      <div className="vf-code vf-code-off" role="alert" data-key={nodeKey}>
        {stopped.message} The rest of the page still works.
      </div>
    );
  }
  return (
    <div className={`vf-code${preview ? ' vf-code-preview' : ''}`} data-key={nodeKey}>
      {preview && <span className="vf-code-badge">Preview · not approved</span>}
      {sandbox === 'iframe' ? (
        <iframe
          ref={frameRef}
          title={String(c.label || c.key || 'Code block')}
          sandbox="allow-scripts"
          srcDoc={doc}
          className="vf-code-frame"
          style={{ height: height || 1 } as CSSProperties}
          referrerPolicy="no-referrer"
          allow=""
        />
      ) : (
        <div ref={hostRef} className="vf-code-host" />
      )}
    </div>
  );
}

