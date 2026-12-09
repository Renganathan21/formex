import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { cloneJson, deepEqual, type Node } from '@formx/forms-core';
import { useFormContext } from './context.js';
import { useFeature } from './features.js';
import { loadRequest, prepareRequest, type RequestConfig } from './request.js';
import { useRequestAuth, useRequestManager } from './useRequest.js';

/**
 * The loadRows feature (grids): fills a grid's rows from an API.
 *
 *   formx.features.loadRows = {
 *     enabled: true,
 *     request: { url: '/api/claims/{{data.policyId}}/lines', params: [...], headers: [...], resultsPath: 'data.items' },
 *     when: 'load' | 'button' | 'change',   // on load (default), a "Load rows" button, or whenever the request changes
 *     mode: 'replace' | 'append' | 'merge', // merge updates rows with the same mergeKey, appends the rest
 *     mergeKey: 'id',
 *     mapRow: '({ item: item.name, qty: item.quantity })',  // JavaScript; `item`, `params.index`
 *     ifEmpty: true,                        // on load / change: only into an empty grid (saved data is kept)
 *     buttonLabel: 'Load rows',
 *   }
 *
 * Requests go through the request manager (cached, deduped, cancelled when superseded).
 */

interface LoadRowsSettings {
  request?: RequestConfig;
  when?: 'load' | 'button' | 'change';
  mode?: 'replace' | 'append' | 'merge';
  mergeKey?: string;
  mapRow?: string;
  ifEmpty?: boolean;
  buttonLabel?: string;
}

const empty = (v: unknown) => !Array.isArray(v) || v.length === 0 || v.every((r) => !r || (typeof r === 'object' && Object.values(r).every((x) => x === '' || x === null || x === undefined)));

export function useLoadRows(node: Node): { button: ReactNode; status: ReactNode } {
  const { engine, mode: formMode, translator } = useFormContext();
  const manager = useRequestManager();
  const auth = useRequestAuth();
  const feature = useFeature(node, 'loadRows');
  const o = feature.options as LoadRowsSettings;
  const cfg = o.request;
  const when = o.when ?? 'load';
  const on = feature.enabled && !!cfg?.url && formMode !== 'view';
  const [state, setState] = useState<{ loading: boolean; error?: string; count?: number }>({ loading: false });

  // The resolved request: re-resolved on data changes only when it uses placeholders.
  const templated = on && JSON.stringify(cfg).includes('{{');
  const resolve = useCallback(() => {
    if (!on || !cfg) return '';
    try {
      return prepareRequest(cfg, {}, (s) => engine.interpolate(s, node.id)).key;
    } catch {
      return '';
    }
  }, [on, cfg, engine, node.id]);
  const subscribe = templated ? engine.subscribe : noSubscription;
  const key = useSyncExternalStore(subscribe, resolve, resolve);

  const apply = useCallback(
    (items: unknown[]) => {
      const mapped = items.map((item, index) => {
        if (!o.mapRow) return item && typeof item === 'object' ? (cloneJson(item) as Record<string, unknown>) : { value: item };
        const code = /\bvalue\s*=[^=]/.test(o.mapRow) ? o.mapRow : /\breturn\b/.test(o.mapRow) ? `value = (function () { ${o.mapRow}\n})();` : `value = (${o.mapRow});`;
        const v = engine.evaluate(code, node.id, 'value', { item, params: { index } });
        return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
      });
      const current = (engine.getValue(node.pathStr) as Array<Record<string, unknown>> | undefined) ?? [];
      const base = empty(current) ? [] : current;
      let next: Array<Record<string, unknown>>;
      if (o.mode === 'append') next = [...base, ...mapped];
      else if (o.mode === 'merge' && o.mergeKey) {
        const k = o.mergeKey;
        next = base.map((r) => {
          const hit = mapped.find((m) => m[k] !== undefined && deepEqual(m[k], r[k]));
          return hit ? { ...r, ...hit } : r;
        });
        for (const m of mapped) if (!base.some((r) => deepEqual(r[k], m[k]))) next.push(m);
      } else next = mapped;
      engine.setValue(node.pathStr, next, { userEdit: false });
      return next.length;
    },
    [o.mapRow, o.mode, o.mergeKey, engine, node.id, node.pathStr],
  );

  const run = useCallback(
    (signal?: AbortSignal) => {
      if (!on || !cfg) return;
      let prepared;
      try {
        prepared = prepareRequest(cfg, {}, (s) => engine.interpolate(s, node.id));
      } catch (e) {
        setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
        return;
      }
      setState({ loading: true });
      loadRequest(manager, prepared, { signal, auth }).then(
        (r) => {
          if (signal?.aborted) return;
          const count = apply(r.items);
          setState({ loading: false, count });
          engine.emit('rowsLoaded', { component: node.schema, count });
        },
        (e: unknown) => {
          if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) return;
          setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
        },
      );
    },
    [on, cfg, engine, node.id, node.schema, manager, auth, apply],
  );

  // Automatic loads: once on load, or whenever the request changes ("change").
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!on || !key || when === 'button') return;
    if (when === 'load' && loadedFor.current !== null) return;
    if (loadedFor.current === key) return;
    const firstTime = loadedFor.current === null;
    loadedFor.current = key;
    // ifEmpty (default): never overwrite saved rows on load; after a change, the request decides.
    if (firstTime && o.ifEmpty !== false && !empty(engine.getValue(node.pathStr))) return;
    const ctrl = new AbortController();
    run(ctrl.signal);
    return () => ctrl.abort();
  }, [on, key, when, run, o.ifEmpty, engine, node.pathStr]);

  if (!on) return { button: null, status: null };
  const button =
    when === 'button' ? (
      <button type="button" className="vf-sheet-btn vf-btn btn btn-secondary" disabled={state.loading} onClick={() => run()}>
        {translator.t(String(o.buttonLabel || 'Load rows'))}
      </button>
    ) : null;
  const status = state.loading ? (
    <span className="vf-sheet-muted" role="status">
      {translator.t('Loading rows…')}
    </span>
  ) : state.error ? (
    <span className="vf-load-error" role="alert">
      {translator.t('Could not load rows')}: {state.error}{' '}
      <button type="button" className="vf-sheet-linkbtn" onClick={() => run()}>
        {translator.t('Retry')}
      </button>
    </span>
  ) : null;
  return { button, status };
}

const noSubscription = () => () => undefined;
