import { useCallback, useState, useSyncExternalStore } from 'react';
import type { FormEngine, Node, ResolvedFeature } from '@formx/forms-core';
import { useFormContext } from './context.js';

/**
 * Features in components (see @formx/forms-core features.ts): read a feature with useFeature,
 * run the action it guards with useFeatureAction (confirm, before hook, action, after hook).
 */

const ON: ResolvedFeature = { name: '', enabled: true, options: {}, hasBefore: false, hasAfter: false, dynamic: false };

/** Last resolved value per engine / component / feature: the same object while nothing changed. */
const cache = new WeakMap<FormEngine, Map<string, { json: string; value: ResolvedFeature }>>();

function stable(engine: FormEngine, key: string, value: ResolvedFeature): ResolvedFeature {
  let m = cache.get(engine);
  if (!m) cache.set(engine, (m = new Map()));
  const json = JSON.stringify(value);
  const hit = m.get(key);
  if (hit && hit.json === json) return hit.value;
  m.set(key, { json, value });
  return value;
}

/**
 * A feature of a component, re-rendering only when its result (on/off, options) changes. Only a
 * switch that is a rule follows data changes; a plain on / off is read again when the component
 * itself re-renders (its settings changed), so a form full of inputs adds no subscriptions.
 */
export function useFeature(node: Node, name: string): ResolvedFeature {
  const { engine } = useFormContext();
  const get = useCallback(() => stable(engine, `${node.id}\u0000${name}`, engine.feature(node.id, name) ?? { ...ON, name }), [engine, node.id, name]);
  return useSyncExternalStore(get().dynamic ? engine.subscribe : noSubscription, get, get);
}

/** A form-wide switch (FORM_FEATURES: errorSummary, submit, wizardNav, draft, toasts). */
export function useFormFeature(name: string): ResolvedFeature {
  return useEngineFormFeature(useFormContext().engine, name);
}

/** useFormFeature for code that has the engine but sits outside the form's context (<Form> itself). */
export function useEngineFormFeature(engine: FormEngine, name: string): ResolvedFeature {
  const get = useCallback(() => stable(engine, `\u0000form\u0000${name}`, engine.formFeature(name)), [engine, name]);
  return useSyncExternalStore(get().dynamic ? engine.subscribe : noSubscription, get, get);
}

/**
 * Re-renders on every change while `active` (a feature whose switch is a rule may read any data,
 * e.g. per-row "remove only when row.status is Open").
 */
export function useFollowAllChanges(active: boolean): void {
  const { engine } = useFormContext();
  const subscribe = active ? engine.subscribe : noSubscription;
  const get = active ? engine.getVersion : zero;
  useSyncExternalStore(subscribe, get, get);
}
const noSubscription = () => () => undefined;
const zero = () => 0;

export interface FeatureAction {
  /**
   * Runs `action` if the feature is on (for that row), the user confirms (options.confirm) and
   * the before hook allows it; then the after hook. Returns whether the action ran.
   */
  run(name: string, params: Record<string, unknown>, action: (params: Record<string, unknown>) => void, opts?: { rowIndex?: number; after?: boolean }): boolean;
  /** Why the last action was blocked (a before hook's message), until dismissed. */
  blocked: string | null;
  dismiss(): void;
}

export function useFeatureAction(node: Node): FeatureAction {
  const { engine, translator, emit } = useFormContext();
  const [blocked, setBlocked] = useState<string | null>(null);
  const run = useCallback<FeatureAction['run']>(
    (name, params, action, opts = {}) => {
      const f = engine.feature(node.id, name, opts.rowIndex === undefined ? {} : { rowIndex: opts.rowIndex });
      if (f && !f.enabled) return false;
      if (f?.options.confirm && typeof window !== 'undefined' && !window.confirm(translator.t(String(f.options.confirmText ?? 'Are you sure?')))) return false;
      const before = engine.runFeatureHook(node.id, name, 'before', params, opts.rowIndex === undefined ? {} : { rowIndex: opts.rowIndex });
      if (!before.allowed) {
        const message = translator.t(before.message ?? 'This action is not allowed.');
        setBlocked(message);
        emit('featureBlocked', { component: node.schema, feature: name, params, message });
        return false;
      }
      setBlocked(null);
      action(params);
      if (opts.after !== false) engine.runFeatureHook(node.id, name, 'after', params, opts.rowIndex === undefined ? {} : { rowIndex: opts.rowIndex });
      return true;
    },
    [engine, node.id, node.schema, translator, emit],
  );
  const dismiss = useCallback(() => setBlocked(null), []);
  return { run, blocked, dismiss };
}
