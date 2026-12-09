import { useEffect, useSyncExternalStore, useContext } from 'react';
import { runActions, resolveValue, type ActionContext, type ActionStep } from '../actions.js';
import { BuilderContext } from '../builder.js';
import type { ButtonRequestSettings } from '../button-request.js';
import { NavigateContext, useFormContext } from '../context.js';
import type { ComponentRenderProps } from '../registry.js';
import { useRequestAuth } from '../useRequest.js';
import { useEffectEvent } from '../react-compat.js';

/**
 * Data source: an invisible component that loads data for a page, no code. It calls an API
 * (the same settings as an API request button) and puts the answer in the data, then runs
 * "after" steps. When it runs:
 *   on load              (when: "load", the default)
 *   when fields change   (refreshOn: ["product", "page.city"], 400 ms after the last change)
 *   every N seconds      (every: 5, until: "{{ data.status === 'paid' }}"), e.g. a payment status;
 *                        maxSeconds stops it (then onTimeout steps run), e.g. 90
 *   when asked           a code block's ctx.call("<key>"), or an event "source:<key>"
 *   on an event          (listen: "refreshQuotes"; an action step { type: "event", name: … })
 */
export interface DataSourceSettings {
  request?: ButtonRequestSettings;
  when?: 'load' | 'manual';
  refreshOn?: string[];
  every?: number;
  until?: unknown;
  /** Polling stops after this many seconds; then onTimeout runs. */
  maxSeconds?: number;
  onTimeout?: ActionStep[];
  listen?: string;
  after?: ActionStep[];
  onError?: ActionStep[];
}

const noSubscription = () => () => undefined;
const pathOf = (k: string) => (k === 'page' || k.startsWith('page.') ? `$${k}` : k);

export function DataSource({ node, state }: ComponentRenderProps) {
  const ctx = useFormContext();
  const builder = useContext(BuilderContext);
  const auth = useRequestAuth();
  const appNavigate = useContext(NavigateContext);
  const s = ((state.schema.formx as { source?: DataSourceSettings } | undefined)?.source ?? {}) as DataSourceSettings;
  const { engine } = ctx;

  // The watched values, as one string: a change re-runs the source.
  const watchList = (s.refreshOn ?? []).filter(Boolean).join('|');
  const watched = watchList ? watchList.split('|') : [];
  const getWatched = () => (watchList ? JSON.stringify(watched.map((k) => engine.getValue(pathOf(k)))) : '');
  const watchKey = useSyncExternalStore(watchList ? engine.subscribe : noSubscription, getWatched, getWatched);

  const run = useEffectEvent(async () => {
    const actx: ActionContext = { engine, nodeId: node.id, auth, showErrors: () => [], emit: ctx.emit, submit: ctx.submit, reset: ctx.reset, navigate: ctx.options.navigate ?? appNavigate, component: state.schema };
    const ok = await runActions(s.request?.url ? [{ type: 'request', request: s.request }] : [], actx);
    await runActions(ok ? s.after : s.onError, actx);
    return actx;
  });
  const done = useEffectEvent((actx: ActionContext) => s.until !== undefined && !!resolveValue(s.until, actx));
  const timedOut = useEffectEvent(async () => {
    const actx: ActionContext = { engine, nodeId: node.id, auth, showErrors: () => [], emit: ctx.emit, submit: ctx.submit, reset: ctx.reset, navigate: ctx.options.navigate ?? appNavigate, component: state.schema };
    await runActions(s.onTimeout, actx);
  });

  // On load and when a watched value changes (debounced).
  useEffect(() => {
    if (builder || s.when === 'manual') return;
    const t = setTimeout(() => void run(), watchKey ? 400 : 0);
    return () => clearTimeout(t);
  }, [builder, s.when, watchKey]);

  // Polling until a condition holds.
  useEffect(() => {
    if (builder || !s.every || s.every <= 0) return;
    let stopped = false;
    const started = Date.now();
    const id = setInterval(() => {
      if (stopped) return;
      if (s.maxSeconds && Date.now() - started >= s.maxSeconds * 1000) {
        stopped = true;
        clearInterval(id);
        void timedOut();
        return;
      }
      void run().then((actx) => {
        if (!stopped && done(actx)) {
          stopped = true;
          clearInterval(id);
        }
      });
    }, s.every * 1000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [builder, s.every, s.maxSeconds]);

  // A code block's ctx.call(key), or any "source:<key>" event, runs it again.
  useEffect(() => {
    if (builder) return;
    return engine.on(`source:${node.key}`, () => void run());
  }, [builder, engine, node.key]);

  // On an event from an action step or the app.
  useEffect(() => {
    if (builder || !s.listen) return;
    return engine.on(s.listen, () => void run());
  }, [builder, engine, s.listen]);

  if (!builder) return null;
  const url = s.request?.url ? `${s.request.method ?? 'POST'} ${s.request.url}` : 'no request set';
  const when = [s.when === 'manual' ? null : 'on load', watched.length ? `when ${watched.join(', ')} change` : null, s.every ? `every ${s.every}s` : null, s.listen ? `on “${s.listen}”` : null].filter(Boolean).join(' · ');
  return (
    <div className="vf-css-chip vf-source-chip">
      <b>Data source</b>
      <span>
        {url} · {when || 'manual'}
        {s.request?.into ? ` → ${s.request.into}` : ''}
      </span>
    </div>
  );
}
