/**
 * Column filters (Phase 2): MUI-style per-column conditions with operators by column type,
 * combined with AND / OR. Pure functions, shared by the Data Sheet, the classic grids and the
 * Pick List search dialog.
 */
import { formatValue, type SheetColumn } from './model.js';

export type ColumnKind = 'text' | 'number' | 'date' | 'boolean' | 'choice';

export type FilterOp =
  | 'contains' | 'notContains' | 'equals' | 'notEquals' | 'startsWith' | 'endsWith'
  | '=' | '!=' | '>' | '>=' | '<' | '<=' | 'between'
  | 'on' | 'before' | 'after'
  | 'isTrue' | 'isFalse'
  | 'is' | 'isNot' | 'isAnyOf'
  | 'isEmpty' | 'isNotEmpty'
  // Operators an app registers (registerFilterOperator).
  | (string & {});

export interface FilterItem {
  /** Stable id for UI lists. */
  id: string;
  /** Column key. */
  key: string;
  op: FilterOp;
  value?: unknown;
  /** Upper bound for "between". */
  value2?: unknown;
}

export interface FilterModel {
  items: FilterItem[];
  logic: 'and' | 'or';
}

export const EMPTY_FILTER: FilterModel = { items: [], logic: 'and' };

/** How many values an operator takes: 0 (isEmpty), 1, 2 (between), or a list (isAnyOf). */
export type Arity = 0 | 1 | 2 | 'list';

export interface OperatorInfo {
  op: FilterOp;
  label: string;
  arity: Arity;
}

const EMPTY_OPS: OperatorInfo[] = [
  { op: 'isEmpty', label: 'is empty', arity: 0 },
  { op: 'isNotEmpty', label: 'is not empty', arity: 0 },
];

/** Operators offered per column kind (the first is the default). */
export const OPERATORS: Record<ColumnKind, OperatorInfo[]> = {
  text: [
    { op: 'contains', label: 'contains', arity: 1 },
    { op: 'notContains', label: 'does not contain', arity: 1 },
    { op: 'equals', label: 'equals', arity: 1 },
    { op: 'notEquals', label: 'does not equal', arity: 1 },
    { op: 'startsWith', label: 'starts with', arity: 1 },
    { op: 'endsWith', label: 'ends with', arity: 1 },
    ...EMPTY_OPS,
  ],
  number: [
    { op: '=', label: '=', arity: 1 },
    { op: '!=', label: '≠', arity: 1 },
    { op: '>', label: '>', arity: 1 },
    { op: '>=', label: '≥', arity: 1 },
    { op: '<', label: '<', arity: 1 },
    { op: '<=', label: '≤', arity: 1 },
    { op: 'between', label: 'between', arity: 2 },
    ...EMPTY_OPS,
  ],
  date: [
    { op: 'on', label: 'is on', arity: 1 },
    { op: 'before', label: 'is before', arity: 1 },
    { op: 'after', label: 'is after', arity: 1 },
    { op: 'between', label: 'is between', arity: 2 },
    ...EMPTY_OPS,
  ],
  boolean: [
    { op: 'isTrue', label: 'is yes', arity: 0 },
    { op: 'isFalse', label: 'is no', arity: 0 },
  ],
  choice: [
    { op: 'is', label: 'is', arity: 1 },
    { op: 'isNot', label: 'is not', arity: 1 },
    { op: 'isAnyOf', label: 'is any of', arity: 'list' },
    ...EMPTY_OPS,
  ],
};

/** A filter operator an app adds for one or more column kinds. */
export interface CustomOperator extends OperatorInfo {
  kinds: ColumnKind[];
  /** Whether a cell value passes; value / value2 are what the user typed or picked. */
  test: (value: unknown, item: FilterItem, col: SheetColumn) => boolean;
  /** How the condition reaches a server as a query rule (react-querybuilder operator name). */
  queryOperator?: string;
  /**
   * SQL "where" text for the condition (toWhere). `field` is already safe and wrapped
   * (LOWER(), date()); `quote` makes a value a SQL literal. Without it the rule is not sent.
   */
  where?: (field: string, value: unknown, quote: (v: unknown) => string) => string;
}

const CUSTOM = new Map<string, CustomOperator>();

/**
 * Adds a filter operator everywhere filters are offered (the Data Sheet, the classic grids and
 * the Pick List dialog), e.g. "is within 7 days of" for dates or "matches IBAN country" for text.
 * Registering the same op again replaces it.
 */
export function registerFilterOperator(def: CustomOperator): void {
  CUSTOM.set(def.op, def);
  for (const kind of Object.keys(OPERATORS) as ColumnKind[]) {
    const list = OPERATORS[kind].filter((o) => o.op !== def.op);
    // After the built-ins, before "is empty" / "is not empty".
    if (def.kinds.includes(kind)) {
      const at = list.findIndex((o) => o.op === 'isEmpty');
      list.splice(at < 0 ? list.length : at, 0, { op: def.op, label: def.label, arity: def.arity });
    }
    OPERATORS[kind] = list;
  }
}

/** A registered operator, by its own name or its query operator name. */
export function customOperator(op: string): CustomOperator | undefined {
  return CUSTOM.get(op) ?? [...CUSTOM.values()].find((c) => c.queryOperator === op);
}

export function columnKind(col: SheetColumn): ColumnKind {
  if (col.kind) return col.kind;
  switch (col.editor) {
    case 'number':
      return 'number';
    case 'date':
    case 'datetime':
      return 'date';
    case 'checkbox':
      return 'boolean';
    case 'select':
      return col.options?.length ? 'choice' : 'text';
    default:
      return 'text';
  }
}

export function operatorInfo(kind: ColumnKind, op: FilterOp): OperatorInfo | undefined {
  return OPERATORS[kind].find((o) => o.op === op);
}

const isBlank = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

/** A condition is applied only once it has the values its operator needs. */
export function isComplete(item: FilterItem, col: SheetColumn | undefined): boolean {
  if (!col) return false;
  const info = operatorInfo(columnKind(col), item.op);
  if (!info) return false;
  if (info.arity === 0) return true;
  if (info.arity === 'list') return Array.isArray(item.value) && item.value.length > 0;
  if (info.arity === 2) return !isBlank(item.value) && !isBlank(item.value2);
  return !isBlank(item.value);
}

const toNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

/** yyyy-mm-dd of a stored date / datetime, or null. */
const dayOf = (v: unknown): string | null => {
  if (typeof v !== 'string' || !v) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(v);
  if (m) return m[1]!;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

const same = (a: unknown, b: unknown) => a === b || String(a) === String(b) || (typeof a === 'object' && a !== null && JSON.stringify(a) === JSON.stringify(b));

/** Whether a cell value satisfies one condition. */
export function matches(value: unknown, item: FilterItem, col: SheetColumn): boolean {
  if (item.op === 'isEmpty') return isBlank(value);
  if (item.op === 'isNotEmpty') return !isBlank(value);
  const custom = CUSTOM.get(item.op);
  if (custom) {
    try {
      return custom.test(value, item, col);
    } catch {
      return false;
    }
  }
  const kind = columnKind(col);
  switch (kind) {
    case 'number': {
      const n = toNumber(value);
      const a = toNumber(item.value);
      if (n === null || a === null) return item.op === '!=' && n !== a;
      switch (item.op) {
        case '=': return n === a;
        case '!=': return n !== a;
        case '>': return n > a;
        case '>=': return n >= a;
        case '<': return n < a;
        case '<=': return n <= a;
        case 'between': {
          const b = toNumber(item.value2);
          return b !== null && n >= Math.min(a, b) && n <= Math.max(a, b);
        }
        default: return true;
      }
    }
    case 'date': {
      const d = dayOf(value);
      const a = dayOf(item.value);
      if (!d || !a) return false;
      switch (item.op) {
        case 'on': return d === a;
        case 'before': return d < a;
        case 'after': return d > a;
        case 'between': {
          const b = dayOf(item.value2);
          return !!b && d >= (a < b ? a : b) && d <= (a < b ? b : a);
        }
        default: return true;
      }
    }
    case 'boolean':
      return item.op === 'isTrue' ? value === true || value === 'true' : !(value === true || value === 'true');
    case 'choice': {
      if (item.op === 'is') return same(value, item.value);
      if (item.op === 'isNot') return !same(value, item.value);
      if (item.op === 'isAnyOf') return Array.isArray(item.value) && item.value.some((v) => same(value, v));
      return true;
    }
    default: {
      const text = formatValue(value, col).toLowerCase();
      const q = String(item.value ?? '').toLowerCase();
      switch (item.op) {
        case 'contains': return text.includes(q);
        case 'notContains': return !text.includes(q);
        case 'equals': return text === q;
        case 'notEquals': return text !== q;
        case 'startsWith': return text.startsWith(q);
        case 'endsWith': return text.endsWith(q);
        default: return true;
      }
    }
  }
}

/** The conditions that are complete and refer to existing columns, with their column. */
export function activeConditions(filter: FilterModel | undefined, columns: SheetColumn[]): Array<{ item: FilterItem; col: SheetColumn }> {
  if (!filter?.items.length) return [];
  const byKey = new Map(columns.map((c) => [c.key, c]));
  return filter.items.flatMap((item) => {
    const col = byKey.get(item.key);
    return col && isComplete(item, col) ? [{ item, col }] : [];
  });
}

/** Whether a row passes the filter (AND: every condition, OR: any). No conditions: every row. */
export function rowPasses(
  row: Record<string, unknown> | undefined,
  conditions: Array<{ item: FilterItem; col: SheetColumn }>,
  logic: 'and' | 'or',
  valueAt: (row: Record<string, unknown> | undefined, key: string) => unknown,
): boolean {
  if (!conditions.length) return true;
  const test = (c: { item: FilterItem; col: SheetColumn }) => matches(valueAt(row, c.col.key), c.item, c.col);
  return logic === 'or' ? conditions.some(test) : conditions.every(test);
}

/** Short text for a filter chip: "Qty > 5", "Status is any of Open, Hold". */
export function describeCondition(item: FilterItem, col: SheetColumn): string {
  const info = operatorInfo(columnKind(col), item.op);
  const show = (v: unknown) => (col.options?.find((o) => same(o.value, v))?.label ?? (v === undefined ? '' : String(v)));
  if (!info) return col.label;
  if (info.arity === 0) return `${col.label} ${info.label}`;
  if (info.arity === 2) return `${col.label} ${info.label} ${show(item.value)} and ${show(item.value2)}`;
  if (info.arity === 'list') return `${col.label} ${info.label} ${(item.value as unknown[]).map(show).join(', ')}`;
  return `${col.label} ${info.label} ${show(item.value)}`;
}

let nextId = 0;
/** A new condition for a column, with its kind's default operator. */
export function newCondition(col: SheetColumn): FilterItem {
  nextId += 1;
  return { id: `f${Date.now().toString(36)}${nextId}`, key: col.key, op: OPERATORS[columnKind(col)][0]!.op };
}
