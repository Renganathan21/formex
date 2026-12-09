/**
 * Visual rule models ↔ JSON Logic. The builder edits these small models; the form stores
 * plain JSON Logic (Form.io-compatible), so anything built here also runs in stock Form.io
 * except blocks marked FormX-only (round). Unknown JSON Logic falls back to the raw editor.
 */

export type CondOp = '==' | '!=' | '>' | '>=' | '<' | '<=' | 'in' | 'contains' | 'empty' | 'notEmpty';

export interface CondRule {
  field: string;
  op: CondOp;
  value: string;
}

export interface CondGroup {
  join: 'and' | 'or';
  rules: CondRule[];
}

export const COND_OPS: Array<{ op: CondOp; label: string; needsValue: boolean }> = [
  { op: '==', label: 'is', needsValue: true },
  { op: '!=', label: 'is not', needsValue: true },
  { op: '>', label: '>', needsValue: true },
  { op: '>=', label: '≥', needsValue: true },
  { op: '<', label: '<', needsValue: true },
  { op: '<=', label: '≤', needsValue: true },
  { op: 'in', label: 'is one of', needsValue: true },
  { op: 'contains', label: 'contains', needsValue: true },
  { op: 'empty', label: 'is empty', needsValue: false },
  { op: 'notEmpty', label: 'is not empty', needsValue: false },
];

type Logic = Record<string, unknown> | unknown[] | string | number | boolean | null;

/** Typed literal from what the user typed: numbers and true / false become JSON values. */
export function literal(text: string): string | number | boolean {
  const t = text.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t !== '' && /^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return text;
}

export function ruleToLogic(r: CondRule): Logic {
  const v = { var: r.field };
  switch (r.op) {
    case 'empty':
      return { '!': [v] };
    case 'notEmpty':
      return { '!!': [v] };
    case 'in':
      return { in: [v, r.value.split(',').map((s) => literal(s.trim()))] };
    case 'contains':
      return { in: [literal(r.value), v] };
    default:
      return { [r.op]: [v, literal(r.value)] };
  }
}

export function groupToLogic(g: CondGroup): Logic {
  const parts = g.rules.filter((r) => r.field).map(ruleToLogic);
  if (parts.length === 0) return true;
  if (parts.length === 1) return parts[0]!;
  return { [g.join]: parts };
}

const varOf = (x: unknown): string | null => (x && typeof x === 'object' && !Array.isArray(x) && typeof (x as { var?: unknown }).var === 'string' ? (x as { var: string }).var : null);
const text = (x: unknown) => (Array.isArray(x) ? x.join(', ') : String(x));

/** JSON Logic → rule, when it has a shape the visual editor makes. */
export function logicToRule(l: unknown): CondRule | null {
  if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
  const [op, args] = Object.entries(l)[0] ?? [];
  if (!op || !Array.isArray(args)) return null;
  if (op === '!' && varOf(args[0])) return { field: varOf(args[0])!, op: 'empty', value: '' };
  if (op === '!!' && varOf(args[0])) return { field: varOf(args[0])!, op: 'notEmpty', value: '' };
  if (op === 'in' && varOf(args[0]) && Array.isArray(args[1])) return { field: varOf(args[0])!, op: 'in', value: text(args[1]) };
  if (op === 'in' && varOf(args[1])) return { field: varOf(args[1])!, op: 'contains', value: text(args[0]) };
  if (['==', '!=', '>', '>=', '<', '<=', '===', '!=='].includes(op) && varOf(args[0]) && (args[1] === null || typeof args[1] !== 'object')) {
    return { field: varOf(args[0])!, op: (op === '===' ? '==' : op === '!==' ? '!=' : op) as CondOp, value: String(args[1] ?? '') };
  }
  return null;
}

export function logicToGroup(l: unknown): CondGroup | null {
  if (l === true || l === undefined || l === null || l === '') return { join: 'and', rules: [] };
  const single = logicToRule(l);
  if (single) return { join: 'and', rules: [single] };
  if (l && typeof l === 'object' && !Array.isArray(l)) {
    const [op, args] = Object.entries(l)[0] ?? [];
    if ((op === 'and' || op === 'or') && Array.isArray(args)) {
      const rules = args.map(logicToRule);
      if (rules.every(Boolean)) return { join: op, rules: rules as CondRule[] };
    }
  }
  return null;
}

// ------------------------------------------------------------------ formulas

export type Formula =
  | { k: 'field'; ref: string }
  | { k: 'number'; value: number }
  | { k: 'text'; value: string }
  | { k: 'op'; op: '+' | '-' | '*' | '/' | 'min' | 'max'; args: Formula[] }
  | { k: 'round'; arg: Formula; places: number }
  | { k: 'sum'; grid: string; col: string }
  | { k: 'if'; cond: CondGroup; then: Formula; else: Formula };

export const FORMULA_KINDS: Array<{ k: Formula['k']; label: string; formxOnly?: boolean }> = [
  { k: 'field', label: 'Field value' },
  { k: 'number', label: 'Number' },
  { k: 'text', label: 'Text' },
  { k: 'op', label: 'Arithmetic (+ − × ÷ min max)' },
  { k: 'sum', label: 'Sum of a grid column' },
  { k: 'if', label: 'If … then … else' },
  { k: 'round', label: 'Round', formxOnly: true },
];

export function blank(k: Formula['k'], firstField = ''): Formula {
  switch (k) {
    case 'field':
      return { k, ref: firstField };
    case 'number':
      return { k, value: 0 };
    case 'text':
      return { k, value: '' };
    case 'op':
      return { k, op: '*', args: [{ k: 'field', ref: firstField }, { k: 'number', value: 1 }] };
    case 'round':
      return { k, arg: { k: 'field', ref: firstField }, places: 2 };
    case 'sum':
      return { k, grid: '', col: '' };
    case 'if':
      return { k, cond: { join: 'and', rules: [{ field: firstField, op: '==', value: '' }] }, then: { k: 'number', value: 1 }, else: { k: 'number', value: 0 } };
  }
}

export function formulaToLogic(f: Formula): Logic {
  switch (f.k) {
    case 'field':
      return { var: f.ref };
    case 'number':
      return f.value;
    case 'text':
      return f.value;
    case 'op':
      return { [f.op]: f.args.map(formulaToLogic) };
    case 'round':
      return { round: [formulaToLogic(f.arg), f.places] };
    case 'sum':
      // Standard JSON Logic (runs in stock Form.io too): reduce over the grid's rows.
      return { reduce: [{ var: f.grid }, { '+': [{ var: 'accumulator' }, { var: `current.${f.col}` }] }, 0] };
    case 'if':
      return { if: [groupToLogic(f.cond), formulaToLogic(f.then), formulaToLogic(f.else)] };
  }
}

export function logicToFormula(l: unknown): Formula | null {
  if (typeof l === 'number') return { k: 'number', value: l };
  if (typeof l === 'string') return { k: 'text', value: l };
  if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
  const v = varOf(l);
  if (v !== null) return { k: 'field', ref: v };
  const [op, args] = Object.entries(l)[0] ?? [];
  if (!op || !Array.isArray(args)) return null;
  if (['+', '-', '*', '/', 'min', 'max'].includes(op)) {
    const parts = args.map(logicToFormula);
    return parts.every(Boolean) ? { k: 'op', op: op as '+', args: parts as Formula[] } : null;
  }
  if (op === 'round' && typeof args[1] === 'number') {
    const arg = logicToFormula(args[0]);
    return arg ? { k: 'round', arg, places: args[1] } : null;
  }
  if (op === 'reduce' && varOf(args[0]) && args[2] === 0) {
    const body = args[1] as { '+'?: unknown[] } | undefined;
    const cur = body?.['+'] ? varOf(body['+'][1]) : null;
    if (body?.['+'] && varOf(body['+'][0]) === 'accumulator' && cur?.startsWith('current.')) return { k: 'sum', grid: varOf(args[0])!, col: cur.slice(8) };
  }
  if (op === 'if' && args.length === 3) {
    const cond = logicToGroup(args[0]);
    const t = logicToFormula(args[1]);
    const e = logicToFormula(args[2]);
    return cond && t && e ? { k: 'if', cond, then: t, else: e } : null;
  }
  return null;
}

const VISUAL_OPS = new Set(['var', '+', '-', '*', '/', 'min', 'max', 'round', 'reduce', 'if', '==', '===', '!=', '!==', '>', '>=', '<', '<=', '!', '!!', 'in', 'and', 'or']);

/** The first operator the visual editors cannot show (e.g. "map", "cat"), or a reason; null when all are shown. */
export function unsupportedReason(l: unknown): string | null {
  if (l === null || typeof l !== 'object') return null;
  if (Array.isArray(l)) {
    for (const x of l) {
      const r = unsupportedReason(x);
      if (r) return r;
    }
    return null;
  }
  const entries = Object.entries(l);
  if (entries.length !== 1) return 'an object with more than one key';
  const [op, args] = entries[0]!;
  if (!VISUAL_OPS.has(op)) return `the "${op}" operator`;
  return unsupportedReason(args);
}

// ------------------------------------------------------------------ reading JSON Logic

/** Every `var` a rule reads (reduce bodies' accumulator / current excluded). */
export function varsOf(l: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(l)) for (const x of l) varsOf(x, out);
  else if (l && typeof l === 'object') {
    for (const [op, args] of Object.entries(l)) {
      if (op === 'var') {
        const name = Array.isArray(args) ? args[0] : args;
        if (typeof name === 'string' && name && !name.startsWith('accumulator') && !name.startsWith('current')) out.add(name);
      } else varsOf(args, out);
    }
  }
  return out;
}

const OP_WORDS: Record<string, string> = { '==': '=', '===': '=', '!=': '≠', '!==': '≠', '>': '>', '>=': '≥', '<': '<', '<=': '≤', '+': '+', '-': '−', '*': '×', '/': '÷' };

/** A one-line, human reading of JSON Logic, for the canvas badges and the rule summary. */
export function describe(l: unknown, labelOf: (ref: string) => string = (r) => r): string {
  if (l === null || l === undefined) return '—';
  if (typeof l !== 'object') return typeof l === 'string' ? `"${l}"` : String(l);
  if (Array.isArray(l)) return `[${l.map((x) => describe(x, labelOf)).join(', ')}]`;
  const [op, raw] = Object.entries(l)[0] ?? [];
  const args = Array.isArray(raw) ? raw : [raw];
  const d = (x: unknown) => describe(x, labelOf);
  if (op === 'var') return labelOf(String(args[0]));
  if (op && OP_WORDS[op]) return args.length === 1 ? `${OP_WORDS[op]}${d(args[0])}` : `(${args.map(d).join(` ${OP_WORDS[op]} `)})`;
  if (op === 'and' || op === 'or') return args.map(d).join(op === 'and' ? ' and ' : ' or ');
  if (op === '!') return `${d(args[0])} is empty`;
  if (op === '!!') return `${d(args[0])} is not empty`;
  if (op === 'in') return `${d(args[0])} in ${d(args[1])}`;
  if (op === 'if') return `if ${d(args[0])} then ${d(args[1])} else ${d(args[2])}`;
  if (op === 'reduce') {
    const f = logicToFormula(l);
    return f?.k === 'sum' ? `sum of ${labelOf(f.grid)} → ${f.col}` : `reduce ${d(args[0])}`;
  }
  return `${op}(${args.map(d).join(', ')})`;
}
