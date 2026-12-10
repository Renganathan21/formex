/**
 * Search queries (Phase 3): the filter model as a react-querybuilder query (host application's
 * PickList `searchspec`), as SQL "where" text (what host application's backend takes), and the
 * search fields as filter columns. Pure; shared by the Pick List, the grids and the builder.
 */
import { activeConditions, columnKind, customOperator, OPERATORS, type FilterItem, type FilterModel, type FilterOp } from './filters.js';
import type { ColumnEditor, SheetColumn } from './model.js';

/** A searchable field, as react-querybuilder / host application `searchspec.fields` describe it. */
export interface QueryField {
  name: string;
  label?: string;
  /** text | number | date | datetime-local | checkbox … */
  inputType?: string;
  valueEditorType?: string;
  values?: Array<{ name?: string; value?: unknown; label: string }>;
}

export interface QueryRule {
  field: string;
  operator: string;
  value?: unknown;
}

export interface QueryGroup {
  combinator: string;
  rules: Array<QueryRule | QueryGroup>;
  not?: boolean;
}

const isGroup = (r: QueryRule | QueryGroup): r is QueryGroup => Array.isArray((r as QueryGroup).rules);

function editorOf(f: QueryField): ColumnEditor {
  const t = String(f.inputType ?? '').toLowerCase();
  if (f.values?.length && (f.valueEditorType === 'select' || f.valueEditorType === 'radio' || f.valueEditorType === 'multiselect')) return 'select';
  if (t === 'number') return 'number';
  if (t === 'date' || t === 'datetime-local' || t === 'datetime') return 'date';
  if (t === 'checkbox' || t === 'boolean') return 'checkbox';
  return 'text';
}

/** Search fields as filter columns (the filter panel and the operators by kind work on columns). */
export function fieldColumns(fields: QueryField[]): SheetColumn[] {
  return fields
    .filter((f) => f && f.name)
    .map((f) => {
      const editor = editorOf(f);
      return {
        key: f.name,
        label: f.label ?? f.name,
        schema: { type: 'textfield', key: f.name, label: f.label ?? f.name, input: true, ...(f.inputType ? { inputType: f.inputType } : {}) },
        editor,
        width: 160,
        align: editor === 'number' ? 'right' : 'left',
        ...(editor === 'select' ? { options: f.values!.map((v) => ({ label: v.label, value: v.value ?? v.name })) } : {}),
      } satisfies SheetColumn;
    });
}

/** A plain text column for a field that is not in the list (a fixed filter's field). */
export function textColumn(key: string, label = key): SheetColumn {
  return { key, label, schema: { type: 'textfield', key, label, input: true }, editor: 'text', width: 160, align: 'left' };
}

// ---------------------------------------------------------------- react-querybuilder ↔ filter model

const TO_QB: Record<string, string> = {
  contains: 'contains', notContains: 'doesNotContain', equals: '=', notEquals: '!=', startsWith: 'beginsWith', endsWith: 'endsWith',
  '=': '=', '!=': '!=', '>': '>', '>=': '>=', '<': '<', '<=': '<=', between: 'between',
  on: '=', before: '<', after: '>',
  isTrue: '=', isFalse: '=',
  is: '=', isNot: '!=', isAnyOf: 'in',
  isEmpty: 'null', isNotEmpty: 'notNull',
};

/** Our operator for a react-querybuilder one on a column of that kind, if there is one. */
function fromQbOp(op: string, col: SheetColumn, value: unknown): FilterOp | undefined {
  const kind = columnKind(col);
  if (op === 'null') return 'isEmpty';
  if (op === 'notNull') return 'isNotEmpty';
  const custom = customOperator(op);
  if (custom && OPERATORS[kind].some((o) => o.op === custom.op)) return custom.op;
  switch (kind) {
    case 'text':
      return ({ '=': 'equals', '!=': 'notEquals', contains: 'contains', doesNotContain: 'notContains', beginsWith: 'startsWith', endsWith: 'endsWith' } as Record<string, FilterOp>)[op];
    case 'number':
      return ['=', '!=', '>', '>=', '<', '<=', 'between'].includes(op) ? (op as FilterOp) : undefined;
    case 'date':
      return ({ '=': 'on', '<': 'before', '>': 'after', between: 'between' } as Record<string, FilterOp>)[op];
    case 'boolean':
      return op === '=' ? (value === false || value === 'false' ? 'isFalse' : 'isTrue') : undefined;
    case 'choice':
      return ({ '=': 'is', '!=': 'isNot', in: 'isAnyOf' } as Record<string, FilterOp>)[op];
  }
}

const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : typeof v === 'string' && v !== '' ? v.split(',').map((s) => s.trim()) : []);

let seq = 0;
const nextId = () => `q${(seq += 1)}`;

/**
 * A react-querybuilder query as a filter model. Nested groups with the same combinator are
 * flattened; rules (and groups) the model cannot express are returned in `rest`, so they still
 * reach the server unchanged (`toWhere` takes them).
 */
export function fromQueryBuilder(query: QueryGroup | undefined, columns: SheetColumn[]): { filter: FilterModel; rest: Array<QueryRule | QueryGroup> } {
  const logic: 'and' | 'or' = String(query?.combinator ?? 'and').toLowerCase() === 'or' ? 'or' : 'and';
  const items: FilterItem[] = [];
  const rest: Array<QueryRule | QueryGroup> = [];
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const walk = (rules: Array<QueryRule | QueryGroup>) => {
    for (const r of rules ?? []) {
      if (isGroup(r)) {
        if (!r.not && String(r.combinator).toLowerCase() === logic) walk(r.rules);
        else rest.push(r);
        continue;
      }
      const col = byKey.get(r.field);
      const op = col ? fromQbOp(r.operator, col, r.value) : undefined;
      if (!col || !op) {
        // An unfilled placeholder rule (searchspec defaults: { operator: '=', value: '' }) is not a condition.
        if ((r.value === '' || r.value === undefined) && r.operator !== 'null' && r.operator !== 'notNull') continue;
        rest.push(r);
        continue;
      }
      const item: FilterItem = { id: nextId(), key: r.field, op };
      if (op === 'between') {
        const [a, b] = listOf(r.value);
        if (a !== undefined && a !== '') item.value = a;
        if (b !== undefined && b !== '') item.value2 = b;
      } else if (op === 'isAnyOf') item.value = listOf(r.value);
      else if (op !== 'isEmpty' && op !== 'isNotEmpty' && op !== 'isTrue' && op !== 'isFalse' && r.value !== undefined && r.value !== '') item.value = r.value;
      items.push(item);
    }
  };
  walk(query?.rules ?? []);
  return { filter: { items, logic }, rest };
}

/** The complete conditions of a filter model as a react-querybuilder query. */
export function toQueryBuilder(filter: FilterModel | undefined, columns: SheetColumn[]): QueryGroup {
  const rules = activeConditions(filter, columns).map(({ item }): QueryRule => {
    // A registered operator travels under its queryOperator, or its own name.
    const operator = TO_QB[item.op] ?? customOperator(item.op)?.queryOperator ?? item.op;
    if (item.op === 'isEmpty' || item.op === 'isNotEmpty') return { field: item.key, operator };
    if (item.op === 'isTrue' || item.op === 'isFalse') return { field: item.key, operator, value: item.op === 'isTrue' };
    if (item.op === 'between') return { field: item.key, operator, value: [item.value, item.value2] };
    return { field: item.key, operator, value: item.value };
  });
  return { combinator: filter?.logic === 'or' ? 'or' : 'and', rules };
}

/** Every given query joined with AND, empty ones left out. */
export function andQueries(...queries: Array<QueryGroup | undefined>): QueryGroup {
  const parts = queries.filter((q): q is QueryGroup => !!q && q.rules.length > 0);
  if (parts.length === 1) return parts[0]!;
  return { combinator: 'and', rules: parts };
}

// ---------------------------------------------------------------- SQL "where" text

export interface WhereOptions {
  /** Field info by name (inputType): text fields compare lower-cased, dates by day. */
  fields?: QueryField[];
  /** Text compared case-insensitively: LOWER(field) and a lower-cased value. Default true. */
  lowerText?: boolean;
  /** datetime-local fields compared by day: date(field) and yyyy-mm-dd. Default true. */
  dateOnly?: boolean;
  /** Text for "no conditions". Default "1=1". */
  empty?: string;
}

const isNum = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && /^-?\d+(\.\d+)?$/.test(v.trim()));
const quote = (v: unknown) => (typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : isNum(v) ? String(v).trim() : `'${String(v ?? '').replace(/'/g, "''")}'`);
const like = (v: unknown) => String(v ?? '').replace(/'/g, "''");
/** Field names are identifiers (letters, digits, _ and dots); anything else is not sent. */
const SAFE_FIELD = /^[A-Za-z_][\w.]*$/;

/**
 * SQL "where" text for a query, the way host application builds it (react-querybuilder's SQL
 * format with LOWER() for text and date() for datetime-local fields). Values are quoted with
 * single quotes doubled; rules on fields that are not plain identifiers are dropped.
 */
export function toWhere(query: QueryGroup | undefined, opts: WhereOptions = {}): string {
  const info = new Map((opts.fields ?? []).map((f) => [f.name, f]));
  const lowerText = opts.lowerText !== false;
  const dateOnly = opts.dateOnly !== false;
  const rule = (r: QueryRule): string => {
    if (!SAFE_FIELD.test(r.field)) return '';
    const f = info.get(r.field);
    const t = String(f?.inputType ?? '').toLowerCase();
    let field = r.field;
    let value = r.value;
    const map = (fn: (v: unknown) => unknown) => (value = Array.isArray(value) ? value.map(fn) : fn(value));
    if (lowerText && t === 'text') {
      field = `LOWER(${field})`;
      map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v));
    } else if (dateOnly && (t === 'datetime-local' || t === 'datetime')) {
      field = `date(${field})`;
      map((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : v));
    }
    switch (r.operator) {
      case 'null':
        return `${field} IS NULL`;
      case 'notNull':
        return `${field} IS NOT NULL`;
      case 'contains':
        return `${field} LIKE '%${like(value)}%'`;
      case 'beginsWith':
        return `${field} LIKE '${like(value)}%'`;
      case 'endsWith':
        return `${field} LIKE '%${like(value)}'`;
      case 'doesNotContain':
        return `${field} NOT LIKE '%${like(value)}%'`;
      case 'doesNotBeginWith':
        return `${field} NOT LIKE '${like(value)}%'`;
      case 'doesNotEndWith':
        return `${field} NOT LIKE '%${like(value)}'`;
      case 'in':
      case 'notIn': {
        const list = listOf(value);
        return list.length ? `${field} ${r.operator === 'in' ? 'IN' : 'NOT IN'} (${list.map(quote).join(', ')})` : '';
      }
      case 'between':
      case 'notBetween': {
        const [a, b] = listOf(value);
        return a === undefined || b === undefined || a === '' || b === '' ? '' : `${field} ${r.operator === 'between' ? 'BETWEEN' : 'NOT BETWEEN'} ${quote(a)} AND ${quote(b)}`;
      }
      case '=':
      case '!=':
      case '<':
      case '>':
      case '<=':
      case '>=':
        return `${field} ${r.operator} ${quote(value)}`;
      default: {
        const custom = customOperator(r.operator);
        return custom?.where ? custom.where(field, value, quote) : '';
      }
    }
  };
  const group = (g: QueryGroup, top: boolean): string => {
    const join = String(g.combinator).toLowerCase() === 'or' ? ' or ' : ' and ';
    const parts = g.rules.map((r) => (isGroup(r) ? group(r, false) : rule(r))).filter(Boolean);
    if (!parts.length) return '';
    const text = `(${parts.join(join)})`;
    return g.not ? `NOT ${text}` : top || parts.length > 1 ? text : parts[0]!;
  };
  return (query ? group(query, true) : '') || (opts.empty ?? '1=1');
}

/** One value per field (the first complete condition on it): for filters mapped to API params. */
export function filterValues(filter: FilterModel | undefined, columns: SheetColumn[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { item } of activeConditions(filter, columns)) {
    if (item.key in out) continue;
    if (item.op === 'isTrue' || item.op === 'isFalse') out[item.key] = String(item.op === 'isTrue');
    else if (item.op === 'between') out[item.key] = `${String(item.value)},${String(item.value2)}`;
    else if (Array.isArray(item.value)) out[item.key] = item.value.map(String).join(',');
    else if (item.value !== undefined && item.value !== null) out[item.key] = String(item.value);
  }
  return out;
}
