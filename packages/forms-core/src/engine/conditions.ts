import { deepEqual as isEqual, includesValue as includes } from '../utils/equal.js';
import type { ComponentSchema, Conditional } from '../types.js';
import { isComponentValueEmpty } from '../validation/rules.js';

/**
 * Conditional visibility (spec 8.2), same precedence as Form.io's checkCondition:
 *   customConditional (JS) → legacy { when, eq } → conditional.json → simple { conjunction, conditions }
 */

export interface ConditionHost {
  /** Value of the component at `ref` (key, data path or row-relative), resolved like Form.io. */
  valueOf(ref: string): unknown;
  /** Schema of the component at `ref`, for type-aware operators (selectboxes, day). */
  schemaOf(ref: string): ComponentSchema | undefined;
  emptyValueOf(schema: ComponentSchema): unknown;
  /** Runs a JS or JSON Logic expression for `show` (or `result` for logic triggers). */
  evaluate(source: unknown, returns: 'show' | 'result'): unknown;
}

export function isLegacyConditional(c: Conditional | undefined): boolean {
  return !!c && !!c.when;
}
export function isSimpleConditional(c: Conditional | undefined): boolean {
  return !!c && !!c.conjunction && Array.isArray(c.conditions);
}

/** Legacy { show, when, eq } (Form.io checkLegacyConditional). */
export function checkLegacy(c: Conditional, host: ConditionHost): boolean {
  const value = host.valueOf(String(c.when));
  const eq = String(c.eq);
  const show = String(c.show);
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.prototype.hasOwnProperty.call(value, eq)) {
    return String((value as Record<string, unknown>)[eq]) === show;
  }
  if (Array.isArray(value) && value.map(String).includes(eq)) return show === 'true';
  return (String(value) === eq) === (show === 'true');
}

const toTime = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const t = new Date(v as string).getTime();
  return Number.isNaN(t) ? null : t;
};

type OperatorFn = (args: { value: unknown; compared: unknown; schema: ComponentSchema | undefined; host: ConditionHost }) => boolean;

function isEqualTo({ value, compared, schema }: Parameters<OperatorFn>[0]): boolean {
  if (schema?.type === 'selectboxes' && value && typeof value === 'object') {
    return !!(value as Record<string, unknown>)[String(compared)];
  }
  let cmp = compared;
  if ((value || value === false) && cmp && typeof value !== typeof cmp && typeof cmp === 'string') {
    try {
      cmp = JSON.parse(cmp);
    } catch {
      // keep the string
    }
  }
  return isEqual(value, cmp);
}

const dateCompare = (fn: (a: number, b: number) => boolean): OperatorFn => ({ value, compared }) => {
  const a = toTime(value);
  const b = toTime(compared);
  return a !== null && b !== null && fn(a, b);
};

/** Operators of Form.io 5 simple conditionals (@formio/core utils/operators). */
const OPERATORS: Record<string, { fn: OperatorFn; wholeValue?: boolean }> = {
  isEqual: { fn: isEqualTo },
  isNotEqual: { fn: (a) => !isEqualTo(a), wholeValue: true },
  isEmpty: { fn: ({ value, schema, host }) => (schema ? isComponentValueEmpty(schema, value, host.emptyValueOf(schema)) : value === null || value === undefined || value === ''), wholeValue: true },
  isNotEmpty: { fn: ({ value, schema, host }) => !(schema ? isComponentValueEmpty(schema, value, host.emptyValueOf(schema)) : value === null || value === undefined || value === ''), wholeValue: true },
  includes: { fn: ({ value, compared }) => includes(value as string, compared) },
  notIncludes: { fn: ({ value, compared }) => !includes(value as string, compared), wholeValue: true },
  startsWith: { fn: ({ value, compared }) => typeof value === 'string' && value.startsWith(String(compared)) },
  endsWith: { fn: ({ value, compared }) => typeof value === 'string' && value.endsWith(String(compared)) },
  lessThan: { fn: ({ value, compared }) => typeof value === 'number' && value < (compared as number) },
  lessThanOrEqual: { fn: ({ value, compared }) => typeof value === 'number' && value <= (compared as number) },
  greaterThan: { fn: ({ value, compared }) => typeof value === 'number' && value > (compared as number) },
  greaterThanOrEqual: { fn: ({ value, compared }) => typeof value === 'number' && value >= (compared as number) },
  dateGreaterThan: { fn: dateCompare((a, b) => a > b) },
  dateLessThan: { fn: dateCompare((a, b) => a < b) },
  dateGreaterThanOrEqual: { fn: dateCompare((a, b) => a >= b) },
  dateLessThanOrEqual: { fn: dateCompare((a, b) => a <= b) },
  isDateEqual: { fn: dateCompare((a, b) => a === b) },
  isNotDateEqual: { fn: dateCompare((a, b) => a !== b), wholeValue: true },
};

export const CONDITION_OPERATORS = Object.keys(OPERATORS);

/** Simple { show, conjunction, conditions } (Form.io checkSimpleConditional). Null = no conditions. */
export function checkSimple(c: Conditional, host: ConditionHost): boolean | null {
  const conditions = c.conditions ?? [];
  if (!conditions.length) return null;
  const results: boolean[] = [];
  for (const cond of conditions) {
    if (!cond.component) continue;
    const schema = host.schemaOf(cond.component);
    const value = schema ? host.valueOf(cond.component) : null;
    const op = OPERATORS[cond.operator];
    if (!op) {
      results.push(true);
      continue;
    }
    const run = (v: unknown) => op.fn({ value: v, compared: cond.value, schema, host });
    // Form.io ConditionOperator.getResult: arrays match when any item matches.
    results.push(Array.isArray(value) && !op.wholeValue ? value.some(run) : run(value));
  }
  const result = c.conjunction === 'any' ? results.some(Boolean) : results.every(Boolean);
  let show: unknown = c.show ?? true;
  if (typeof show === 'string') {
    try {
      show = JSON.parse(show);
    } catch {
      // keep string
    }
  }
  return show ? result : !result;
}

/** Full Form.io precedence. Returns true when the component should be shown. */
export function checkComponentCondition(component: ComponentSchema, host: ConditionHost): boolean {
  if (component.customConditional) {
    const v = host.evaluate(`show = true; ${component.customConditional};`, 'show');
    return v === null || v === undefined ? true : !!v;
  }
  const c = component.conditional;
  if (c && isLegacyConditional(c)) return checkLegacy(c, host);
  if (c && c.json) {
    const v = host.evaluate(c.json, 'show');
    return v === null || v === undefined ? true : !!v;
  }
  if (c && isSimpleConditional(c)) return checkSimple(c, host) ?? true;
  return true;
}

export function hasCondition(component: ComponentSchema): boolean {
  const c = component.conditional;
  return !!component.customConditional || (!!c && (isLegacyConditional(c) || !!c.json || (isSimpleConditional(c) && (c.conditions?.length ?? 0) > 0)));
}
