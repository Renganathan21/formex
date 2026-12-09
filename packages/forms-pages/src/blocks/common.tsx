import { useSyncExternalStore, useContext } from 'react';
import type { ComponentSchema } from '@formx/forms-core';
import { NavigateContext, ScopeContext, useFormContext, useRequestAuth } from '@formx/forms-react';
import { evaluateScoped, runActions, WHOLE_TEMPLATE, type ActionStep } from '@formx/forms-react/actions';

/** A block's own settings: schema.formx[name]. */
export function settingsOf<T>(schema: ComponentSchema, name: string): T {
  return (((schema.formx as Record<string, unknown> | undefined)?.[name] ?? {}) as T);
}

const noSubscription = () => () => undefined;
const WHOLE = WHOLE_TEMPLATE;
// Snapshots keep their identity while the value is unchanged (useSyncExternalStore needs that).
const cache = new Map<string, { json: string; v: unknown }>();
const jsonOf = (v: unknown) => {
  try {
    return JSON.stringify(v) ?? 'undefined';
  } catch {
    return String(Math.random());
  }
};

/**
 * A setting bound to data: a literal, "{{ expr }}" (its value, any type: a list, a number),
 * or "text {{ x }}" (text). Inside a list item, `item` and `index` are available.
 */
export function useBound(value: unknown, nodeId: string): unknown {
  const { engine } = useFormContext();
  const scope = useContext(ScopeContext);
  const templated = typeof value === 'string' && (value.includes('{{') || value.includes('{%'));
  const key = templated ? `${nodeId}|${value as string}|${scope ? jsonOf(scope) : ''}` : '';
  const get = () => {
    if (!templated) return value;
    let v: unknown;
    try {
      const whole = WHOLE.exec(value as string);
      v = whole ? evaluateScoped(engine, whole[1]!.trim(), nodeId, scope ?? undefined) : engine.interpolate(value as string, nodeId, scope ?? undefined);
    } catch {
      v = undefined;
    }
    const json = jsonOf(v);
    const hit = cache.get(key);
    if (hit && hit.json === json) return hit.v;
    if (cache.size > 3000) cache.clear();
    cache.set(key, { json, v });
    return v;
  };
  return useSyncExternalStore(templated ? engine.subscribe : noSubscription, get, get);
}

export const useBoundText = (value: unknown, nodeId: string): string => {
  const v = useBound(value, nodeId);
  return v === undefined || v === null ? '' : String(v);
};

/** formx.showIf: a condition that can read `item` (Form.io conditions cannot). */
export function useShowIf(schema: ComponentSchema, nodeId: string): boolean {
  const cond = (schema.formx as { showIf?: unknown } | undefined)?.showIf;
  const v = useBound(cond === undefined || cond === '' ? true : cond, nodeId);
  return cond === undefined || cond === '' ? true : !!v && v !== 'false';
}

/** Runs action steps from a block (with the list item's scope). */
export function useRunSteps(nodeId: string, component: unknown): (steps: ActionStep[] | undefined) => Promise<boolean> {
  const ctx = useFormContext();
  const scope = useContext(ScopeContext);
  const auth = useRequestAuth();
  const appNavigate = useContext(NavigateContext);
  return (steps) =>
    steps?.length
      ? runActions(steps, { engine: ctx.engine, nodeId, auth, scope: scope ?? undefined, showErrors: ctx.showErrors, emit: ctx.emit, submit: ctx.submit, reset: ctx.reset, navigate: ctx.options.navigate ?? appNavigate, component })
      : Promise.resolve(true);
}

export { GAPS, TONES, showIfField, type Tone } from './options.js';
export const cls = (...parts: unknown[]) => parts.filter((p) => typeof p === 'string' && p).join(' ');
