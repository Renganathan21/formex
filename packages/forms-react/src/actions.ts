import { defaultFunctions, isJsonLogic, type FormEngine, type FormError } from '@formx/forms-core';
import { dataPath, runButtonRequest, type ButtonRequestSettings } from './button-request.js';
import type { NavigateFn } from './context.js';
import type { AuthConfig } from './request.js';

/**
 * Actions: what a button, a card or a row does, as a list of steps built in the builder
 * (no code). Steps run in order; a step that fails (a request error, invalid form, a "stop")
 * ends the list. Values are literals, "{{ templates }}", JSON Logic or { "js": "…" }.
 *
 * Paths: "name", "address.city", "page.selected" (screen-only state, never submitted).
 */
export type ActionStep =
  | { type: 'request'; request: ButtonRequestSettings }
  /** Sets a value. */
  | { type: 'set'; path: string; value?: unknown }
  /** Flips a yes/no value, or adds / removes `value` in a list (max: the most it may hold). */
  | { type: 'toggle'; path: string; value?: unknown; max?: number }
  | { type: 'navigate'; url: string; target?: '_self' | '_blank' | 'route' }
  | { type: 'toast'; message: string; kind?: 'success' | 'error' | 'info' }
  /** Tells the app (onCustomEvent) and other components (engine event). */
  | { type: 'event'; name: string; payload?: unknown }
  /** Shows the form's errors; stops when there are any. */
  | { type: 'validate' }
  | { type: 'submit'; state?: 'draft' | 'submitted' }
  | { type: 'reset' }
  | { type: 'when'; if: unknown; then?: ActionStep[]; else?: ActionStep[] }
  | { type: 'wait'; ms: number }
  /** Plays an animation preset on a component (its key): fade, fadeUp, slideLeft, scaleIn, pulse, shake. */
  | { type: 'animate'; target: string; preset: 'fade' | 'fadeUp' | 'slideLeft' | 'scaleIn' | 'pulse' | 'shake' }
  /** Brings a component into view (its key), smoothly. */
  | { type: 'scroll'; to: string }
  /** Stops the list (inside a "when"). */
  | { type: 'stop' }
  /** JavaScript with the form context (data, page, item, …); `value = false` stops the list. */
  | { type: 'script'; code: string };

export interface ActionContext {
  engine: FormEngine;
  nodeId?: string | undefined;
  auth?: AuthConfig | undefined;
  /** Extra variables: `item` / `index` for a list item. */
  scope?: Record<string, unknown> | undefined;
  showErrors: () => FormError[];
  emit: (event: string, payload?: unknown) => void;
  submit: (opts?: { state?: 'draft' | 'submitted' }) => Promise<unknown>;
  reset: () => void;
  navigate?: NavigateFn | undefined;
  component?: unknown;
}

export { dataPath };

/** One "{{ expr }}" and nothing else (not "{{ a }} and {{ b }}"). */
export const WHOLE_TEMPLATE = /^\s*\{\{((?:(?!\{\{|\}\})[\s\S])+)\}\}\s*$/;
const WHOLE = WHOLE_TEMPLATE;

/**
 * Evaluates an expression with list variables (item, index, selected…) in scope. Compiled
 * expressions take a fixed set of names, so the others are declared from `scope` first.
 */
export function evaluateScoped(engine: FormEngine, expr: string, nodeId: string | undefined, scope: Record<string, unknown> | undefined): unknown {
  return runScoped(engine, `value = (${expr});`, nodeId, scope);
}

/** Runs JavaScript (sets `value`) with the list variables declared. */
export function runScoped(engine: FormEngine, code: string, nodeId: string | undefined, scope: Record<string, unknown> | undefined): unknown {
  const names = Object.keys(scope ?? {}).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k) && k !== 'scope');
  const decl = names.length ? `var ${names.map((k) => `${k} = scope[${JSON.stringify(k)}]`).join(', ')};\n` : '';
  return engine.evaluate(`${decl}${code}`, nodeId, 'value', scope ? { ...scope, scope } : undefined);
}
// JSON Logic: one key that is an operator (a plain { name: "x" } object stays a literal).
const SPECIAL_OPS = new Set(['var', 'missing', 'missing_some', 'if', '?:', 'and', 'or', 'filter', 'map', 'all', 'none', 'some', 'reduce']);
const isLogic = (v: unknown): boolean => {
  if (!isJsonLogic(v)) return false;
  const op = Object.keys(v as object)[0]!;
  return SPECIAL_OPS.has(op) || !!defaultFunctions.get(op);
};

/** A step value: literal, "{{ expr }}" (its value), "text {{ x }}" (text), JSON Logic, { js }. */
export function resolveValue(value: unknown, ctx: ActionContext): unknown {
  const { engine, nodeId, scope } = ctx;
  if (typeof value === 'string') {
    const whole = WHOLE.exec(value);
    if (whole) return evaluateScoped(engine, whole[1]!.trim(), nodeId, scope);
    return value.includes('{{') || value.includes('{%') ? engine.interpolate(value, nodeId, scope) : value;
  }
  if (value && typeof value === 'object' && !Array.isArray(value) && typeof (value as { js?: unknown }).js === 'string') {
    return runScoped(engine, (value as { js: string }).js, nodeId, scope);
  }
  if (isLogic(value)) return engine.evaluate(value, nodeId, 'value', scope);
  return value;
}

const text = (v: unknown, ctx: ActionContext) => String(resolveValue(v, ctx) ?? '');
const quiet = { userEdit: false, markDirty: false };

/** Runs the steps. Resolves true when every step ran, false when one stopped the list. */
export async function runActions(steps: ActionStep[] | undefined, ctx: ActionContext): Promise<boolean> {
  for (const step of steps ?? []) {
    if (!(await runStep(step, ctx))) return false;
  }
  return true;
}

async function runStep(step: ActionStep, ctx: ActionContext): Promise<boolean> {
  const { engine } = ctx;
  switch (step.type) {
    case 'request':
      return runButtonRequest(step.request ?? {}, { engine, nodeId: ctx.nodeId ?? '', auth: ctx.auth, showErrors: ctx.showErrors, emit: ctx.emit, component: ctx.component });
    case 'set':
      engine.setValue(dataPath(step.path), resolveValue(step.value, ctx), quiet);
      return true;
    case 'toggle': {
      const path = dataPath(step.path);
      const current = engine.getValue(path);
      if (step.value === undefined) {
        engine.setValue(path, !current, quiet);
        return true;
      }
      const v = resolveValue(step.value, ctx);
      const list = Array.isArray(current) ? current : [];
      const has = list.some((x) => JSON.stringify(x) === JSON.stringify(v));
      if (!has && step.max && list.length >= step.max) {
        engine.emit('toast', { kind: 'info', message: `You can pick up to ${step.max}.` });
        return true;
      }
      engine.setValue(path, has ? list.filter((x) => JSON.stringify(x) !== JSON.stringify(v)) : [...list, v], quiet);
      return true;
    }
    case 'navigate': {
      const url = text(step.url, ctx);
      if (!url) return true;
      if (step.target === 'route' && ctx.navigate) ctx.navigate(url, { reason: 'action' });
      else if (typeof window !== 'undefined') {
        if (step.target === '_blank') window.open(url, '_blank', 'noopener');
        else window.location.assign(url);
      }
      return true;
    }
    case 'toast':
      engine.emit('toast', { kind: step.kind ?? 'info', message: text(step.message, ctx) });
      return true;
    case 'event': {
      const payload = step.payload === undefined ? undefined : resolveValue(step.payload, ctx);
      ctx.emit('customEvent', { type: step.name, component: ctx.component, data: engine.getData(), payload });
      engine.emit(step.name, { component: ctx.component, payload });
      return true;
    }
    case 'validate':
      return ctx.showErrors().length === 0;
    case 'submit':
      await ctx.submit(step.state ? { state: step.state } : undefined);
      return true;
    case 'reset':
      ctx.reset();
      return true;
    case 'when': {
      const yes = !!resolveValue(step.if, ctx);
      return runActions(yes ? step.then : step.else, ctx);
    }
    case 'wait':
      await new Promise((r) => setTimeout(r, Math.max(0, Number(step.ms) || 0)));
      return true;
    case 'animate': {
      const target = text(step.target, ctx);
      if (target) (await import('./motion.js')).playOn(target, step.preset);
      return true;
    }
    case 'scroll': {
      const key = text(step.to, ctx);
      if (key && typeof document !== 'undefined') {
        const k = key.replace(/["\\]/g, '\\$&');
        const el = document.querySelector(`[data-key="${k}"], [data-path="${k}"], .formio-component-${k.replace(/[^\w-]/g, '')}`);
        const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        el?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      }
      return true;
    }
    case 'stop':
      return false;
    case 'script':
      return runScoped(engine, step.code, ctx.nodeId, ctx.scope) !== false;
    default:
      return true;
  }
}
