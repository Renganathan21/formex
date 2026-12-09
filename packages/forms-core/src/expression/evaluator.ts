import { compileTemplate } from './template.js';
import { compileLogic, isJsonLogic, type CompiledLogic } from '../jsonlogic/compiler.js';
import { defaultFunctions, type FunctionRegistry } from '../jsonlogic/functions.js';
import type { UnifiedExpression } from '../types.js';
import { inferJsDeps, normalizeLogicDeps, type Dep } from './deps.js';

/**
 * One evaluator for every expression slot (spec 8.4).
 *
 *   "value = data.a + data.b"            JS string: Form.io semantics, assign to the slot variable
 *   { "+": [{ "var": "data.a" }, ...] }  JSON Logic object
 *   { "$expr": { lang, code|logic } }    unified: JS (bare expression or statements) or JSON Logic
 *
 * Both languages see the same context (spec section 6) and the same function library.
 */

export type ReturnVar = 'value' | 'show' | 'valid' | 'result' | 'values' | 'schema';

export interface CompiledExpression {
  kind: 'js' | 'jsonlogic' | 'none';
  /** Runs against a context object; returns the slot value. */
  run(context: Record<string, unknown>): unknown;
  /** Dependencies: data/row paths, or "*" (depends on everything). */
  deps: Dep[];
  /** True when the expression calls a side-effect operation. */
  hasEffects: boolean;
  source: unknown;
  /** Context names the code can reach; absent: any (JSON Logic, eval). Lets callers skip building unused values. */
  uses?: ReadonlySet<string>;
}

export interface EvaluatorOptions {
  functions?: FunctionRegistry;
  /**
   * "trusted": Form.io-compatible, full page access (spec 17, mode 1).
   * "sandboxed": globals such as window, document, fetch and Function are shadowed.
   * This is the fast, partial option the spec names; a QuickJS isolate is the strong one.
   */
  evaluator?: 'trusted' | 'sandboxed';
  /** Called when an expression throws. Form.io logs a warning and uses null. */
  onError?: (error: unknown, source: unknown) => void;
}

/** Variable names every JS expression receives, in a fixed order so compiled functions are reusable. */
export const CONTEXT_VARS = [
  'data', 'row', 'rowIndex', 'rows', 'rowIndexes', 'parentRow', 'component', 'instance', 'self', 'parent',
  'value', 'input', 'form', 'submission', 'options', 'config', 'user', 'token', 'mode', 'params', 'state', 'sources',
  '_', 'utils', 'util', 'moment', 'fn', 'show', 'valid', 'result', 'values', 'schema', 'item', 'scope',
  // Screen-only state (data.$page, never submitted).
  'page',
] as const;

/** Globals hidden from sandboxed JS (spec 17, rule 2). */
const SANDBOX_SHADOWED = [
  'window', 'document', 'globalThis', 'fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage',
  'indexedDB', 'navigator', 'location', 'eval', 'Function', 'importScripts', 'postMessage', 'opener', 'top', 'frames',
];

export function isUnifiedExpression(v: unknown): v is UnifiedExpression {
  return typeof v === 'object' && v !== null && '$expr' in v;
}

const NONE: CompiledExpression = { kind: 'none', run: () => undefined, deps: [], hasEffects: false, source: undefined };

export interface ExpressionEngine {
  compile(source: unknown, returns: ReturnVar, opts?: { extraVars?: string[] }): CompiledExpression;
  /** Lodash-template interpolation: {{ data.x }}, {% code %}, {{{ escaped }}}. */
  interpolate(text: string, context: Record<string, unknown>): string;
  functions: FunctionRegistry;
}

export function createExpressionEngine(options: EvaluatorOptions = {}): ExpressionEngine {
  const functions = options.functions ?? defaultFunctions;
  const sandboxed = options.evaluator === 'sandboxed';
  const onError =
    options.onError ??
    ((err: unknown, src: unknown) => {
      console.warn('[formx] expression error:', err instanceof Error ? err.message : err, '\n  in:', typeof src === 'string' ? src : JSON.stringify(src));
    });

  const jsCache = new Map<string, (...args: unknown[]) => unknown>();
  const logicCache = new WeakMap<object, CompiledLogic>();
  const exprCache = new Map<string, CompiledExpression>();

  /**
   * Which parameters a function body can name. Unused ones are passed as undefined, so lazily
   * built context values (the script instance, row lists) are not built for formulas that never
   * mention them. eval, arguments and with can reach any name: then all are passed.
   */
  function usedParams(body: string, params: string[]): { used: boolean[]; uses?: ReadonlySet<string> } {
    if (/\b(eval|arguments|with)\b/.test(body)) return { used: params.map(() => true) };
    const names = new Set(body.match(/[A-Za-z_$][\w$]*/g) ?? []);
    const used = params.map((p) => names.has(p));
    return { used, uses: new Set(params.filter((_, i) => used[i])) };
  }

  function paramList(extra: string[]): string[] {
    const params: string[] = [...CONTEXT_VARS, ...extra.filter((k) => !(CONTEXT_VARS as readonly string[]).includes(k))];
    return sandboxed ? [...params, ...SANDBOX_SHADOWED] : params;
  }

  function compileJsFunction(body: string, params: string[]): (...args: unknown[]) => unknown {
    const key = `${params.join(',')}\u0000${body}`;
    let fn = jsCache.get(key);
    if (!fn) {
      // The evaluator is the one place schema JS is compiled (spec 8.4 rule 6, section 17).
      fn = new Function(...params, body) as (...args: unknown[]) => unknown;
      jsCache.set(key, fn);
    }
    return fn;
  }

  /** Form.io semantics: the code assigns to `ret`; "return ret" is appended. */
  function compileLegacyJs(code: string, ret: ReturnVar, extra: string[]): CompiledExpression {
    const params = paramList(extra);
    const { used, uses } = usedParams(`${code}\n;return ${ret};`, params);
    let fn: (...args: unknown[]) => unknown;
    try {
      fn = compileJsFunction(`${code}\n;return ${ret};`, params);
    } catch (err) {
      onError(err, code);
      return { ...NONE, kind: 'js', source: code };
    }
    return {
      kind: 'js',
      source: code,
      deps: inferJsDeps(code),
      hasEffects: false,
      ...(uses ? { uses } : {}),
      run(ctx) {
        try {
          return fn(...params.map((p, i) => (used[i] ? ctx[p] : undefined)));
        } catch (err) {
          onError(err, code);
          return null;
        }
      },
    };
  }

  /** $expr JS: a bare expression, `return x`, or Form.io-style assignment all work (spec 8.4 rule 3). */
  function compileUnifiedJs(code: string, ret: ReturnVar, extra: string[], declaredDeps?: string[]): CompiledExpression {
    const params = paramList(extra);
    const { used, uses } = usedParams(`${code}\n;return ${ret};`, params);
    let fn: (...args: unknown[]) => unknown;
    try {
      fn = compileJsFunction(`return (${code}\n);`, params);
    } catch {
      try {
        fn = compileJsFunction(`${code}\n;return ${ret};`, params);
      } catch (err) {
        onError(err, code);
        return { ...NONE, kind: 'js', source: code };
      }
    }
    return {
      kind: 'js',
      source: code,
      deps: declaredDeps ? normalizeLogicDeps(declaredDeps) : inferJsDeps(code),
      hasEffects: false,
      ...(uses ? { uses } : {}),
      run(ctx) {
        try {
          return fn(...params.map((p, i) => (used[i] ? ctx[p] : undefined)));
        } catch (err) {
          onError(err, code);
          return null;
        }
      },
    };
  }

  function compileJsonLogic(rule: object, declaredDeps?: string[]): CompiledExpression {
    let compiled = logicCache.get(rule);
    if (!compiled) {
      try {
        compiled = compileLogic(rule, functions);
      } catch (err) {
        onError(err, rule);
        return { ...NONE, kind: 'jsonlogic', source: rule };
      }
      logicCache.set(rule, compiled);
    }
    const c = compiled;
    return {
      kind: 'jsonlogic',
      source: rule,
      deps: declaredDeps ? normalizeLogicDeps(declaredDeps) : normalizeLogicDeps(c.deps),
      hasEffects: c.effects.length > 0,
      run(ctx) {
        try {
          return c.evaluate(ctx);
        } catch (err) {
          onError(err, rule);
          return null;
        }
      },
    };
  }

  const engine: ExpressionEngine = {
    functions,
    compile(source, returns, opts = {}) {
      const extra = opts.extraVars ?? [];
      if (source === undefined || source === null || source === '') return NONE;
      if (typeof source === 'string') {
        const key = `legacy\u0000${returns}\u0000${extra.join(',')}\u0000${source}`;
        let hit = exprCache.get(key);
        if (!hit) exprCache.set(key, (hit = compileLegacyJs(source, returns, extra)));
        return hit;
      }
      if (isUnifiedExpression(source)) {
        const e = source.$expr;
        if (e.lang === 'jsonlogic') return compileJsonLogic((e.logic ?? null) as object, e.deps);
        if (e.lang === 'js') {
          const key = `unified\u0000${returns}\u0000${extra.join(',')}\u0000${e.code ?? ''}\u0000${(e.deps ?? []).join(',')}`;
          let hit = exprCache.get(key);
          if (!hit) exprCache.set(key, (hit = compileUnifiedJs(e.code ?? '', returns, extra, e.deps)));
          return hit;
        }
        onError(new Error(`$expr lang "${e.lang}" is not supported yet (formula is phase 3)`), source);
        return NONE;
      }
      if (typeof source === 'object' && isJsonLogic(source)) return compileJsonLogic(source);
      // Any other object is a literal (e.g. a defaultValue object): return it as-is.
      return { kind: 'none', run: () => source, deps: [], hasEffects: false, source };
    },
    interpolate(text, context) {
      return interpolate(text, context, onError);
    },
  };
  return engine;
}

const templateCache = new Map<string, (data: Record<string, unknown>) => string>();

/** Form.io interpolate(): lodash template with {{ }} and {% %}; failures render as the raw text. */
export function interpolate(text: string, context: Record<string, unknown>, onError?: (e: unknown, src: unknown) => void): string {
  if (typeof text !== 'string' || (!text.includes('{{') && !text.includes('{%'))) return text;
  let fn = templateCache.get(text);
  try {
    if (!fn) {
      fn = compileTemplate(text);
      templateCache.set(text, fn);
    }
    return fn(context);
  } catch (err) {
    onError?.(err, text);
    return text;
  }
}
