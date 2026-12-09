/**
 * FormX's JSON Logic compiler (spec 8.4 rule 6).
 *
 * A rule is compiled once into a tree of closures, so evaluation never re-walks or
 * re-interprets the JSON. Semantics match json-logic-js 2.0 (which Form.io uses),
 * including its truthiness ("[]" is falsy), loose ==, and the scoped data used by
 * map / filter / reduce / all / some / none.
 *
 * Compilation also records the `var` paths the rule reads. The change engine uses
 * them as the rule's dependencies (spec 8.4 rule 4).
 */

export type Scope = unknown;
export type Evaluate = (scope: Scope) => unknown;

/** A plain operation: receives evaluated arguments plus the evaluation scope. */
export type OperationFn = (args: unknown[], scope: Scope) => unknown;

export interface OperationMeta {
  /** Number of arguments, for builder autocomplete. */
  args?: Array<{ name: string; type?: string; optional?: boolean }>;
  returns?: string;
  /** false = has side effects; rejected outside logic and button actions (spec 8.5). */
  pure?: boolean;
  description?: string;
}

export interface Operation {
  fn: OperationFn;
  meta?: OperationMeta;
}

export interface CompiledLogic {
  evaluate: Evaluate;
  /** `var` paths read by the rule, e.g. ["data.qty", "row.price"]. "*" = dynamic. */
  deps: string[];
  /** Names of impure operations the rule calls. */
  effects: string[];
}

export interface OperationTable {
  get(name: string): Operation | undefined;
}

/** json-logic-js truthiness: empty arrays are false. */
export function truthy(value: unknown): boolean {
  if (Array.isArray(value) && value.length === 0) return false;
  return !!value;
}

function isLogic(rule: unknown): rule is Record<string, unknown> {
  return typeof rule === 'object' && rule !== null && !Array.isArray(rule) && Object.keys(rule).length === 1;
}

/** json-logic-js `var` lookup: dot path, numeric segments index arrays, "" = whole scope. */
export function lookupVar(scope: Scope, path: unknown, fallback: unknown = null): unknown {
  if (path === null || path === undefined || path === '') return scope;
  const parts = String(path).split('.');
  let cur: unknown = scope;
  for (const part of parts) {
    if (cur === null || cur === undefined) return fallback;
    cur = (cur as Record<string, unknown>)[part];
    if (cur === undefined) return fallback;
  }
  // json-logic-js returns a found null as null (the fallback applies only to missing values).
  return cur;
}

interface CompileState {
  deps: Set<string>;
  effects: Set<string>;
  ops: OperationTable;
}

const CONST = (v: unknown): Evaluate => () => v;

function compileNode(rule: unknown, st: CompileState): Evaluate {
  if (Array.isArray(rule)) {
    const items = rule.map((r) => compileNode(r, st));
    return (s) => items.map((f) => f(s));
  }
  if (!isLogic(rule)) return CONST(rule);

  const op = Object.keys(rule)[0]!;
  let rawArgs = (rule as Record<string, unknown>)[op];
  if (!Array.isArray(rawArgs)) rawArgs = [rawArgs];
  const args = rawArgs as unknown[];

  switch (op) {
    case 'var': {
      const [pathRule, defRule] = args;
      if (typeof pathRule === 'string' || typeof pathRule === 'number') st.deps.add(String(pathRule));
      else if (pathRule === undefined || pathRule === null) st.deps.add('');
      else st.deps.add('*');
      const path = compileNode(pathRule, st);
      const def = defRule === undefined ? CONST(null) : compileNode(defRule, st);
      return (s) => lookupVar(s, path(s), def(s));
    }
    case 'missing': {
      for (const a of args) if (typeof a === 'string') st.deps.add(a);
      const list = args.map((a) => compileNode(a, st));
      return (s) => {
        const keys = list.length === 1 && Array.isArray(list[0]!(s)) ? (list[0]!(s) as unknown[]) : list.map((f) => f(s));
        return keys.filter((k) => {
          const v = lookupVar(s, k, null);
          return v === null || v === '';
        });
      };
    }
    case 'missing_some': {
      const need = compileNode(args[0], st);
      const keysRule = args[1];
      if (Array.isArray(keysRule)) for (const k of keysRule) if (typeof k === 'string') st.deps.add(k);
      const keysF = compileNode(keysRule, st);
      return (s) => {
        const keys = keysF(s) as unknown[];
        const missing = keys.filter((k) => {
          const v = lookupVar(s, k, null);
          return v === null || v === '';
        });
        return keys.length - missing.length >= (need(s) as number) ? [] : missing;
      };
    }
    case 'if':
    case '?:': {
      const parts = args.map((a) => compileNode(a, st));
      return (s) => {
        let i = 0;
        for (; i < parts.length - 1; i += 2) if (truthy(parts[i]!(s))) return parts[i + 1]!(s);
        return i === parts.length - 1 ? parts[i]!(s) : null;
      };
    }
    case 'and': {
      const parts = args.map((a) => compileNode(a, st));
      return (s) => {
        let cur: unknown;
        for (const p of parts) {
          cur = p(s);
          if (!truthy(cur)) return cur;
        }
        return cur;
      };
    }
    case 'or': {
      const parts = args.map((a) => compileNode(a, st));
      return (s) => {
        let cur: unknown;
        for (const p of parts) {
          cur = p(s);
          if (truthy(cur)) return cur;
        }
        return cur;
      };
    }
    case 'filter':
    case 'map':
    case 'all':
    case 'none':
    case 'some': {
      const listF = compileNode(args[0], st);
      // Inside the iteration, var paths are relative to the item, not the form.
      const inner: CompileState = { deps: new Set(), effects: st.effects, ops: st.ops };
      const body = compileNode(args[1], inner);
      return (s) => {
        const list = listF(s);
        const arr = Array.isArray(list) ? list : [];
        if (op === 'map') return arr.map((item) => body(item));
        if (op === 'filter') return arr.filter((item) => truthy(body(item)));
        if (op === 'all') return arr.length ? arr.every((item) => truthy(body(item))) : false;
        if (op === 'none') return !arr.some((item) => truthy(body(item)));
        return arr.some((item) => truthy(body(item)));
      };
    }
    case 'reduce': {
      const listF = compileNode(args[0], st);
      const inner: CompileState = { deps: new Set(), effects: st.effects, ops: st.ops };
      const body = compileNode(args[1], inner);
      const init = compileNode(args[2], st);
      return (s) => {
        const list = listF(s);
        const arr = Array.isArray(list) ? list : [];
        return arr.reduce((accumulator, current) => body({ current, accumulator }), init(s));
      };
    }
    default: {
      const operation = st.ops.get(op);
      if (!operation) {
        throw new Error(`Unrecognized JSON Logic operation: ${op}`);
      }
      if (operation.meta?.pure === false) st.effects.add(op);
      const parts = args.map((a) => compileNode(a, st));
      const fn = operation.fn;
      return (s) => fn(parts.map((p) => p(s)), s);
    }
  }
}

/** Compiles a JSON Logic rule against an operation table. */
export function compileLogic(rule: unknown, ops: OperationTable): CompiledLogic {
  const st: CompileState = { deps: new Set(), effects: new Set(), ops };
  const evaluate = compileNode(rule, st);
  return { evaluate, deps: [...st.deps], effects: [...st.effects] };
}

/** True when the value is a JSON Logic rule (an object with one key) rather than a literal. */
export function isJsonLogic(value: unknown): boolean {
  return isLogic(value);
}
