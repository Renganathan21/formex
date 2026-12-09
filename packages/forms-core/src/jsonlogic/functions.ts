import { formLibs } from '../libs.js';
import { deepEqual } from '../utils/equal.js';
import { getIn, toSegments } from '../utils/path.js';
import type { Operation, OperationFn, OperationMeta, OperationTable } from './compiler.js';
import { truthy } from './compiler.js';
import { dateOperations } from './dates.js';

/**
 * The one operation library both expression languages share (spec 8.5).
 * Every entry is a JSON Logic op `{ "<name>": [...] }` and a JS function `fn.<name>(...)`.
 */
export interface FunctionRegistry extends OperationTable {
  register(name: string, fn: (...args: any[]) => unknown, meta?: OperationMeta): void;
  /** Ops that receive the evaluation scope (side effects need the engine). */
  registerScoped(name: string, fn: OperationFn, meta?: OperationMeta): void;
  names(): string[];
  /** `fn` object handed to JS expressions: fn.sum(...), fn.addDays(...). */
  jsFunctions(scope: unknown): Record<string, (...args: unknown[]) => unknown>;
  meta(name: string): OperationMeta | undefined;
}

const num = (v: unknown) => parseFloat(v as string);

/** json-logic-js 2.0 core operations, same semantics. */
const CORE: Record<string, OperationFn> = {
  // JSON Logic == and != are loose by definition.
  '==': ([a, b]) => a == b,
  '===': ([a, b]) => a === b,
  '!=': ([a, b]) => a != b,
  '!==': ([a, b]) => a !== b,
  '!': ([a]) => !truthy(a),
  '!!': ([a]) => truthy(a),
  '>': ([a, b]) => (a as number) > (b as number),
  '>=': ([a, b]) => (a as number) >= (b as number),
  '<': ([a, b, c]) => (c === undefined ? (a as number) < (b as number) : (a as number) < (b as number) && (b as number) < (c as number)),
  '<=': ([a, b, c]) => (c === undefined ? (a as number) <= (b as number) : (a as number) <= (b as number) && (b as number) <= (c as number)),
  '%': ([a, b]) => (a as number) % (b as number),
  log: ([a]) => {
    console.log(a);
    return a;
  },
  in: ([a, b]) => (b && typeof (b as { indexOf?: unknown }).indexOf === 'function' ? (b as string).indexOf(a as string) !== -1 : false),
  cat: (args) => args.map((a) => (a === null || a === undefined ? '' : String(a))).join(''),
  substr: ([source, start, end]) => {
    const s = String(source);
    if ((end as number) < 0) {
      const t = s.substr(start as number);
      return t.substr(0, t.length + (end as number));
    }
    return s.substr(start as number, end as number);
  },
  '+': (args) => args.reduce<number>((acc, b) => acc + num(b), 0),
  '*': (args) => (args.length ? args.reduce((acc, b) => num(acc) * num(b)) : undefined),
  '-': ([a, b]) => (b === undefined ? -(a as number) : (a as number) - (b as number)),
  '/': ([a, b]) => (a as number) / (b as number),
  min: (args) => Math.min(...(args as number[])),
  max: (args) => Math.max(...(args as number[])),
  merge: (args) => args.reduce<unknown[]>((acc, b) => acc.concat(b as unknown[]), []),
};

/** Lodash functions Form.io exposes as `_<name>` operations (@formio/core jsonlogic/operators). */
const LODASH_OPS = 'chunk compact concat difference drop dropRight findIndex findLastIndex first flatten flattenDeep flattenDepth fromPairs head indexOf initial intersection intersectionBy intersectionWith join last lastIndexOf nth slice sortedIndex sortedIndexBy sortedIndexOf sortedLastIndex sortedLastIndexBy sortedLastIndexOf sortedUniq sortedUniqBy tail take takeRight takeRightWhile takeWhile union unionBy unionWith uniq uniqBy uniqWith unzip unzipWith without xor xorBy xorWith zip zipObject zipObjectDeep zipWith countBy every filter find findLast flatMap flatMapDeep flatMapDepth groupBy includes invokeMap keyBy map orderBy partition reduce reduceRight reject sample sampleSize shuffle size some sortBy now flip negate overArgs partial partialRight rearg rest spread castArray clone cloneDeepWith cloneDeep conformsTo eq gt gte isArguments isArray isArrayBuffer isArrayLike isArrayLikeObject isBoolean isBuffer isDate isElement isEmpty isEqual isEqualWith isError isFinite isFunction isInteger isLength isMap isMatch isMatchWith isNaN isNative isNil isNull isNumber isObject isObjectLike isPlainObject isRegExp isSafeInteger isSet isString isSymbol isTypedArray isUndefined isWeakMap isWeakSet lt lte toArray toFinite toInteger toLength toNumber toPlainObject toSafeInteger toString add ceil divide floor max maxBy mean meanBy min minBy multiply round subtract sum sumBy clamp inRange random at entries entriesIn findKey findLastKey functions functionsIn get has hasIn invert invertBy invoke keys keysIn mapKeys mapValues omit omitBy pick pickBy result toPairs toPairsIn transform values valuesIn camelCase capitalize deburr endsWith escape escapeRegExp kebabCase lowerCase lowerFirst pad padEnd padStart parseInt repeat replace snakeCase split startCase startsWith toLower toUpper trim trimEnd trimStart truncate unescape upperCase upperFirst words cond conforms constant defaultTo flow flowRight identity iteratee matches matchesProperty method methodOf nthArg over overEvery overSome property propertyOf range rangeRight stubArray stubFalse stubObject stubString stubTrue times toPath uniqueId'.split(' ');

// ---------- FormX additions (spec 8.5) ----------

/** Resolves a field path inside a row: "amount" or "item.qty". */
const field = (row: unknown, path: unknown): unknown => (path === undefined || path === null || path === '' ? row : getIn(row, toSegments(String(path))));
const rowsOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const toNum = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(v as string);
  return Number.isFinite(n) ? n : 0;
};

const AGGREGATES: Record<string, (...a: any[]) => unknown> = {
  sum: (rows: unknown, path?: string) => rowsOf(rows).reduce<number>((s, r) => s + toNum(field(r, path)), 0),
  avg: (rows: unknown, path?: string) => {
    const list = rowsOf(rows);
    return list.length ? list.reduce<number>((s, r) => s + toNum(field(r, path)), 0) / list.length : 0;
  },
  count: (rows: unknown) => rowsOf(rows).length,
  countIf: (rows: unknown, path: string, value: unknown) => rowsOf(rows).filter((r) => deepEqual(field(r, path), value)).length,
  sumIf: (rows: unknown, path: string, whenPath: string, value: unknown) =>
    rowsOf(rows).reduce<number>((s, r) => (deepEqual(field(r, whenPath), value) ? s + toNum(field(r, path)) : s), 0),
  minOf: (rows: unknown, path?: string) => {
    const vals = rowsOf(rows).map((r) => field(r, path)).filter((v) => v !== null && v !== undefined && v !== '').map(toNum);
    return vals.length ? Math.min(...vals) : null;
  },
  maxOf: (rows: unknown, path?: string) => {
    const vals = rowsOf(rows).map((r) => field(r, path)).filter((v) => v !== null && v !== undefined && v !== '').map(toNum);
    return vals.length ? Math.max(...vals) : null;
  },
  distinct: (rows: unknown, path?: string) => rowsOf(rows).map((r) => field(r, path)).filter((v, i, all) => all.findIndex((w) => deepEqual(w, v)) === i),
  lookup: (rows: unknown, keyPath: string, key: unknown, returnPath?: string) => {
    const hit = rowsOf(rows).find((r) => deepEqual(field(r, keyPath), key));
    return hit === undefined ? null : field(hit, returnPath);
  },
};

const STRINGS: Record<string, (...a: any[]) => unknown> = {
  upper: (s: unknown) => String(s ?? '').toUpperCase(),
  lower: (s: unknown) => String(s ?? '').toLowerCase(),
  trim: (s: unknown) => String(s ?? '').trim(),
  replace: (s: unknown, find: string, repl: string) => String(s ?? '').split(find).join(repl ?? ''),
  split: (s: unknown, sep: string) => String(s ?? '').split(sep),
  join: (list: unknown, sep = ',') => rowsOf(list).join(sep),
  padStart: (s: unknown, len: number, pad = ' ') => String(s ?? '').padStart(len, pad),
  contains: (s: unknown, part: unknown) => (Array.isArray(s) ? s.some((v) => deepEqual(v, part)) : String(s ?? '').includes(String(part))),
  regexTest: (s: unknown, pattern: string, flags?: string) => new RegExp(pattern, flags).test(String(s ?? '')),
  length: (s: unknown) => (Array.isArray(s) ? s.length : String(s ?? '').length),
};

const NUMBERS: Record<string, (...a: any[]) => unknown> = {
  round: (x: unknown, n = 0) => {
    const f = 10 ** n;
    return Math.round(toNum(x) * f + Number.EPSILON * Math.sign(toNum(x))) / f;
  },
  floor: (x: unknown) => Math.floor(toNum(x)),
  ceil: (x: unknown) => Math.ceil(toNum(x)),
  abs: (x: unknown) => Math.abs(toNum(x)),
  toFixed: (x: unknown, n = 2) => toNum(x).toFixed(n),
  /** Locale-aware parse: strips group separators, accepts "," as the decimal mark when `decimal` is ",". */
  parseNumber: (s: unknown, decimal = '.') => {
    if (typeof s === 'number') return s;
    const str = String(s ?? '').trim();
    if (!str) return null;
    // Group separators: "." or ",", spaces (incl. no-break space U+00A0) and apostrophes.
    const group = decimal === ',' ? /[.\s\u00a0']/g : /[,\s\u00a0']/g;
    const n = parseFloat(str.replace(group, '').replace(decimal, '.'));
    return Number.isFinite(n) ? n : null;
  },
};

export function createFunctionRegistry(): FunctionRegistry {
  const ops = new Map<string, Operation>();
  const add = (name: string, fn: OperationFn, meta?: OperationMeta) => ops.set(name, meta ? { fn, meta } : { fn });
  const plain = (fn: (...args: any[]) => unknown): OperationFn => (args) => fn(...args);

  for (const [name, fn] of Object.entries(CORE)) add(name, fn);
  for (const name of LODASH_OPS) {
    // lodash loads on demand (libs.ts): looked up when the operation runs.
    add(`_${name}`, (args) => {
      const fn = (formLibs()._ as Record<string, (...a: unknown[]) => unknown> | undefined)?.[name];
      if (typeof fn !== 'function') throw new Error(`_${name}: lodash is not loaded (await loadFormLibs() or provideFormLibs()).`);
      return fn(...args);
    });
  }
  const formxOps: Record<string, (...a: any[]) => unknown> = { ...AGGREGATES, ...STRINGS, ...NUMBERS };
  for (const [name, fn] of Object.entries(formxOps)) add(name, plain(fn), { pure: true });
  for (const [name, fn] of Object.entries(dateOperations)) add(name, plain(fn), { pure: true });

  const registry: FunctionRegistry = {
    get: (name) => ops.get(name),
    register(name, fn, meta) {
      add(name, plain(fn), meta);
    },
    registerScoped(name, fn, meta) {
      add(name, fn, meta);
    },
    names: () => [...ops.keys()].sort(),
    meta: (name) => ops.get(name)?.meta,
    jsFunctions(scope) {
      const out: Record<string, (...args: unknown[]) => unknown> = {};
      for (const [name, op] of ops) {
        if (/^[A-Za-z_$][\w$]*$/.test(name)) out[name] = (...args: unknown[]) => op.fn(args, scope);
      }
      return out;
    },
  };
  return registry;
}

/** Process-wide default library. `registerFunction` adds to it (spec section 11). */
export const defaultFunctions: FunctionRegistry = createFunctionRegistry();

export function registerFunction(name: string, fn: (...args: any[]) => unknown, meta?: OperationMeta): void {
  defaultFunctions.register(name, fn, meta);
}
