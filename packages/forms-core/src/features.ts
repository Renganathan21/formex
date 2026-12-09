import type { ComponentSchema } from './types.js';

/**
 * Features (Phase 1): every switchable behaviour of a component — a grid's "add row", a pick
 * list's "search dialog" — is configured the same way, at three levels:
 *
 *   app        options.features      { "*": { add: … }, "formxDataSheet": { add: … } }
 *   form       form.formx.features  same shape
 *   component  component.formx.features  { add: … }
 *
 * Later levels win (component over form over app). Within a level, a type-specific entry wins
 * over "*". A component's Form.io properties (e.g. disableAddingRemovingRows) count as its own
 * level, just below component.formx.features.
 *
 * Each feature setting is a boolean, a rule, or an object:
 *
 *   true / false                       on / off
 *   "data.status === 'Open'"           a JavaScript rule (an expression, or code setting `result`)
 *   { "==": [{ var: "row.x" }, 1] }    a JSON Logic rule
 *   { enabled, before, after, …opts }  rule + hooks + options (position, max, confirm, …)
 *
 * Hooks run around the action. `before` returns (or sets `result` to) false to block it, or a
 * string to block it with that message; anything else allows it. `after` runs for its side
 * effects. Both get the usual script variables plus `params` (the action's details).
 */

/** JavaScript (string) or JSON Logic (object). */
export type FeatureRule = string | Record<string, unknown>;

export interface FeatureSetting {
  enabled?: boolean | FeatureRule;
  before?: FeatureRule;
  after?: FeatureRule;
  [option: string]: unknown;
}

/** What may be written for a feature at any level. */
export type FeatureConfig = boolean | FeatureRule | FeatureSetting;

/** Feature configs for one component: { add: true, remove: { confirm: true } }. */
export type FeatureMap = Record<string, FeatureConfig>;

/** App / form level: by component type, with "*" for every type. */
export type FeatureDefaults = Record<string, FeatureMap>;

export interface FeatureOption {
  key: string;
  label: string;
  /** code: JSON or JavaScript (a textarea in the builder). */
  type: 'boolean' | 'number' | 'text' | 'select' | 'code';
  default?: unknown;
  choices?: Array<{ label: string; value: string | number }>;
  description?: string;
}

/** Declared by a component definition: what can be switched, with what options and hooks. */
export interface FeatureDescriptor {
  name: string;
  label: string;
  description?: string;
  /** On when nothing configures it. Default true. */
  default?: boolean;
  options?: FeatureOption[];
  /** Which hooks the component calls. */
  hooks?: Array<'before' | 'after'>;
  /** Hook details passed as `params`, for the builder's help text. */
  params?: string;
  /** The rule is checked for each row (`row` is that row), e.g. remove. */
  perRow?: boolean;
  /** Example hook code for the builder's placeholders. */
  examples?: { rule?: string; before?: string; after?: string };
  /** The feature as the component's Form.io properties express it (the "component" level). */
  fromSchema?: (schema: ComponentSchema) => FeatureConfig | undefined;
}

/** A feature as resolved for one component instance, rule evaluated. */
export interface ResolvedFeature {
  name: string;
  enabled: boolean;
  /** Descriptor defaults, overridden by every level's options. */
  options: Record<string, unknown>;
  hasBefore: boolean;
  hasAfter: boolean;
  /** The switch is a rule (not a plain on/off): it may change whenever data changes. */
  dynamic: boolean;
}

export interface HookOutcome {
  allowed: boolean;
  /** Why it was blocked, when the hook returned a message. */
  message?: string;
}

/** Standard JSON Logic operators: a one-key object with one of these is a rule, not options. */
const LOGIC_OPS = new Set([
  '==', '===', '!=', '!==', '>', '>=', '<', '<=', '!', '!!', 'and', 'or', 'if', '?:', 'var', 'missing', 'missing_some',
  'in', 'cat', 'substr', '+', '-', '*', '/', '%', 'min', 'max', 'merge', 'map', 'filter', 'reduce', 'all', 'none', 'some', 'log',
]);

/**
 * A string is a JavaScript rule. An object is a JSON Logic rule only when its single key is a
 * standard operator; anything else ({ position: 'top' }, { enabled, confirm }) is a setting.
 * For a custom operator, write { enabled: { myOp: [...] } }.
 */
const isRule = (v: unknown): v is FeatureRule => {
  if (typeof v === 'string') return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== 1 || !LOGIC_OPS.has(keys[0]!)) return false;
  // Operators take an argument list or an expression; { max: 5 } / { min: 2 } are options.
  const arg = (v as Record<string, unknown>)[keys[0]!];
  return Array.isArray(arg) || (!!arg && typeof arg === 'object') || (keys[0] === 'var' && (typeof arg === 'string' || typeof arg === 'number'));
};

/** Any FeatureConfig as a setting object. */
export function toSetting(config: FeatureConfig | undefined): FeatureSetting | undefined {
  if (config === undefined || config === null) return undefined;
  if (typeof config === 'boolean') return { enabled: config };
  if (isRule(config)) return { enabled: config };
  return config as FeatureSetting;
}

/** Merges levels, earliest first: later keys win; `enabled` from a later level replaces earlier. */
export function mergeSettings(levels: Array<FeatureConfig | undefined>): FeatureSetting {
  const out: FeatureSetting = {};
  for (const l of levels) {
    const s = toSetting(l);
    if (s) Object.assign(out, s);
  }
  return out;
}

/** Option defaults from the descriptor, overridden by the merged setting's option keys. */
export function optionsOf(descriptor: FeatureDescriptor | undefined, setting: FeatureSetting): Record<string, unknown> {
  const opts: Record<string, unknown> = {};
  for (const o of descriptor?.options ?? []) if (o.default !== undefined) opts[o.key] = o.default;
  for (const [k, v] of Object.entries(setting)) if (k !== 'enabled' && k !== 'before' && k !== 'after') opts[k] = v;
  return opts;
}
