/**
 * Grid model shared by every grid (Data Sheet, Data Grid, Edit Grid, Pick List dialog): columns
 * from component schemas, value formatting and parsing, and the view (filters, search, sort).
 * Pure and framework-free.
 */
import type { ComponentSchema } from '../types.js';
import { activeConditions, rowPasses, type FilterModel } from './filters.js';

// ---------------------------------------------------------------- columns

export type ColumnEditor = 'text' | 'textarea' | 'number' | 'checkbox' | 'select' | 'date' | 'datetime' | 'popover';

export interface SheetColumn {
  /** Path of the cell inside its row ("qty", or "address.city" for a container in the row). */
  key: string;
  label: string;
  schema: ComponentSchema;
  editor: ColumnEditor;
  width: number;
  align: 'left' | 'right' | 'center';
  /** Static options for select columns (dataSrc values / json); custom and url resolve per cell. */
  options?: Array<{ label: string; value: unknown }>;
  /** Filter kind, when the component says (a custom component's filterKind); else from the editor. */
  kind?: 'text' | 'number' | 'date' | 'boolean' | 'choice';
}

const LAYOUT_TYPES = new Set(['panel', 'fieldset', 'columns', 'table', 'tabs', 'well']);
const CONTENT_TYPES = new Set(['htmlelement', 'content', 'button']);

function editorFor(schema: ComponentSchema): ColumnEditor {
  switch (schema.type) {
    case 'textfield':
    case 'email':
    case 'url':
    case 'phoneNumber':
    case 'password':
      return 'text';
    case 'textarea':
      // Rich-text editors need their full component.
      return schema.editor || schema.wysiwyg ? 'popover' : 'textarea';
    case 'number':
    case 'currency':
      return 'number';
    case 'checkbox':
      return schema.inputType === 'radio' ? 'popover' : 'checkbox';
    case 'select': {
      const src = String(schema.dataSrc ?? 'values');
      return src === 'values' || src === 'json' || src === 'custom' ? 'select' : 'popover';
    }
    case 'radio':
      return 'select';
    case 'datetime':
      return schema.enableTime === false || schema.enableTime === undefined ? (schema.enableDate === false ? 'popover' : 'date') : 'datetime';
    default:
      return 'popover';
  }
}

function staticOptions(schema: ComponentSchema): Array<{ label: string; value: unknown }> | undefined {
  if (schema.type === 'radio') return ((schema.values as Array<{ label: string; value: unknown }>) ?? []).filter((v) => v.label !== '' || v.value !== '');
  if (schema.type !== 'select') return undefined;
  const src = String(schema.dataSrc ?? 'values');
  const data = (schema.data ?? {}) as { values?: Array<{ label: string; value: unknown }>; json?: unknown };
  if (src === 'values') return (data.values ?? []).filter((v) => v.label !== '' || v.value !== '');
  if (src === 'json') {
    let items = data.json;
    if (typeof items === 'string') {
      try {
        items = JSON.parse(items);
      } catch {
        items = [];
      }
    }
    return optionsFromItems(Array.isArray(items) ? items : [], schema);
  }
  return undefined;
}

/** Select items → options, honouring valueProperty and the `{{ item.label }}` template default. */
export function optionsFromItems(items: unknown[], schema: ComponentSchema): Array<{ label: string; value: unknown }> {
  const vp = schema.valueProperty as string | undefined;
  return items.map((item) => {
    if (item === null || typeof item !== 'object') return { label: String(item), value: item };
    const o = item as Record<string, unknown>;
    const value = vp ? o[vp] : item;
    return { label: String(o.label ?? o.name ?? o.value ?? value ?? ''), value };
  });
}

const DEFAULT_WIDTH: Partial<Record<ColumnEditor, number>> = { number: 150, checkbox: 90, date: 140, datetime: 190, select: 170 };

/**
 * Columns of a sheet from its child components. Layout components are flattened (their
 * inputs become columns); content and buttons are skipped; hidden: true columns are left
 * out, as Form.io's datagrid hides the column of a statically hidden component.
 */
export function columnsOf(components: ComponentSchema[], widths: Record<string, number> = {}): SheetColumn[] {
  const out: SheetColumn[] = [];
  const walk = (list: ComponentSchema[], prefix: string) => {
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      if (LAYOUT_TYPES.has(c.type)) {
        if (c.type === 'columns') for (const col of (c.columns ?? []) as Array<{ components?: ComponentSchema[] }>) walk(col.components ?? [], prefix);
        else if (c.type === 'table') for (const row of (c.rows ?? []) as Array<Array<{ components?: ComponentSchema[] }>>) for (const cell of row) walk(cell.components ?? [], prefix);
        else walk((c.components ?? []) as ComponentSchema[], prefix);
        continue;
      }
      if (CONTENT_TYPES.has(c.type) || !c.key) continue;
      if (c.hidden === true) continue;
      const key = prefix ? `${prefix}.${c.key}` : c.key;
      const editor = editorFor(c);
      const options = staticOptions(c);
      out.push({
        key,
        label: String(c.label ?? c.key),
        schema: c,
        editor,
        width: widths[key] ?? (c.formx as { width?: number } | undefined)?.width ?? DEFAULT_WIDTH[editor] ?? 180,
        align: editor === 'number' ? 'right' : editor === 'checkbox' ? 'center' : 'left',
        ...(options ? { options } : {}),
      });
    }
  };
  walk(components, '');
  return out;
}

/** Left offsets for pinned columns (position: sticky). The row-number gutter comes first. */
export function pinnedOffsets(columns: SheetColumn[], pinned: number, gutter: number): number[] {
  const out: number[] = [];
  let left = gutter;
  for (let i = 0; i < columns.length; i++) {
    out.push(i < pinned ? left : -1);
    if (i < pinned) left += columns[i]!.width;
  }
  return out;
}

// ---------------------------------------------------------------- formatting and parsing

const numberFormats = new Map<string, Intl.NumberFormat>();
/** Per schema object: the formatter, and whether plain integers can skip it (no grouping, no forced decimals). */
const formatsBySchema = new WeakMap<ComponentSchema, { f: Intl.NumberFormat; plainInts: boolean }>();

/** A number as the cell shows it. Called for every cell when a column is sorted or searched. */
function formatNumber(n: number, schema: ComponentSchema): string {
  let hit = formatsBySchema.get(schema);
  if (!hit) {
    const grouped = !!schema.delimiter || schema.type === 'currency';
    const forced = !!schema.requireDecimal && typeof schema.decimalLimit === 'number' && schema.decimalLimit > 0;
    hit = { f: numberFormat(schema), plainInts: !grouped && !forced };
    formatsBySchema.set(schema, hit);
  }
  // Same text as Intl for a safe integer without grouping or forced decimals (not -0: Intl writes "-0").
  if (hit.plainInts && Number.isSafeInteger(n) && !Object.is(n, -0)) return String(n);
  return hit.f.format(n);
}

function numberFormat(schema: ComponentSchema): Intl.NumberFormat {
  const decimals = typeof schema.decimalLimit === 'number' ? schema.decimalLimit : undefined;
  const key = `${schema.delimiter ? 1 : 0}|${decimals ?? ''}|${schema.requireDecimal ? 1 : 0}|${schema.type === 'currency' ? (schema.currency ?? 'USD') : ''}`;
  let f = numberFormats.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-US', {
      useGrouping: !!schema.delimiter || schema.type === 'currency',
      minimumFractionDigits: schema.requireDecimal && decimals !== undefined ? decimals : 0,
      maximumFractionDigits: decimals ?? 20,
    });
    numberFormats.set(key, f);
  }
  return f;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Form.io / flatpickr style date format ("dd-MM-yyyy hh:mm a") applied to an ISO-ish string. */
export function formatDate(value: string, format: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value);
  if (!m) return value;
  const [, y, mo, d, h = '00', mi = '00'] = m;
  const hour = Number(h);
  return format
    .replace(/yyyy/g, y!)
    .replace(/MM/g, mo!)
    .replace(/dd/g, d!)
    .replace(/HH/g, h)
    .replace(/hh/g, pad(hour % 12 || 12))
    .replace(/mm/g, mi)
    .replace(/\ba\b/g, hour < 12 ? 'AM' : 'PM');
}

/** Text shown in a cell. Objects (PickList and other customs) show relateDisplay / label / name. */
export function formatValue(value: unknown, col: SheetColumn): string {
  if (value === null || value === undefined || value === '') return '';
  if (col.editor === 'number') {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? formatNumber(n, col.schema) : String(value);
  }
  if (col.editor === 'checkbox') return value ? 'Yes' : 'No';
  if ((col.editor === 'date' || col.editor === 'datetime') && typeof value === 'string') {
    return formatDate(value, String(col.schema.format ?? (col.editor === 'date' ? 'yyyy-MM-dd' : 'yyyy-MM-dd hh:mm a')));
  }
  if (col.options) {
    const hit = col.options.find((o) => o.value === value || (typeof o.value === 'object' && JSON.stringify(o.value) === JSON.stringify(value)));
    if (hit) return hit.label;
  }
  if (Array.isArray(value)) return value.map((v) => formatValue(v, col)).join(', ');
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>;
    const shown = o.relateDisplay ?? o.label ?? o.name ?? o.value ?? o.id;
    return shown === undefined || typeof shown === 'object' ? '' : String(shown);
  }
  return String(value);
}

/** Text for the in-cell editor (raw, unformatted). */
export function editText(value: unknown, col: SheetColumn): string {
  if (value === null || value === undefined) return '';
  if (col.editor === 'date' && typeof value === 'string') return value.slice(0, 10);
  if (col.editor === 'datetime' && typeof value === 'string') return value.slice(0, 16);
  if (typeof value === 'object') return formatValue(value, col);
  return String(value);
}

export type Parsed = { ok: true; value: unknown } | { ok: false; reason: string };

const TRUE = new Set(['true', 'yes', 'y', '1', 'x', '✓', 'on']);

/**
 * Typed or pasted text → stored value. Numbers accept grouping ("1,234.5"), currency
 * symbols and accounting negatives ("(12)"); selects match a label or a value.
 */
export function parseText(text: string, col: SheetColumn): Parsed {
  const t = text.trim();
  switch (col.editor) {
    case 'number': {
      if (t === '') return { ok: true, value: null };
      const neg = /^\(.*\)$/.test(t);
      // Grouping commas, spaces (incl. no-break space), accounting parentheses, leading currency symbols.
      const n = Number(t.replace(/[(),\s\u00a0]/g, '').replace(/^[^\d.+-]+/, ''));
      if (!Number.isFinite(n) || !/\d/.test(t)) return { ok: false, reason: `"${text}" is not a number` };
      const d = col.schema.decimalLimit;
      const v = neg ? -Math.abs(n) : n;
      return { ok: true, value: typeof d === 'number' ? Number(v.toFixed(d)) : v };
    }
    case 'checkbox':
      return { ok: true, value: TRUE.has(t.toLowerCase()) };
    case 'select': {
      if (t === '') return { ok: true, value: '' };
      const opts = col.options ?? [];
      const hit = opts.find((o) => o.label.toLowerCase() === t.toLowerCase()) ?? opts.find((o) => String(o.value).toLowerCase() === t.toLowerCase());
      if (hit) return { ok: true, value: hit.value };
      return opts.length ? { ok: false, reason: `"${text}" is not one of the options` } : { ok: true, value: t };
    }
    case 'date': {
      if (t === '') return { ok: true, value: '' };
      const iso = toIsoDate(t, String(col.schema.format ?? ''));
      return iso ? { ok: true, value: `${iso}T00:00:00` } : { ok: false, reason: `"${text}" is not a date` };
    }
    case 'datetime': {
      if (t === '') return { ok: true, value: '' };
      const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(t);
      if (m) return { ok: true, value: `${m[1]}T${m[2]}:00` };
      const iso = toIsoDate(t, String(col.schema.format ?? ''));
      return iso ? { ok: true, value: `${iso}T00:00:00` } : { ok: false, reason: `"${text}" is not a date` };
    }
    default:
      return { ok: true, value: text };
  }
}

/** "2026-03-01", or dd-MM-yyyy / dd/MM/yyyy / MM/dd/yyyy following the column's format. */
function toIsoDate(t: string, format: string): string | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (!m) return null;
  const monthFirst = /^MM/.test(format);
  const [a, b, y] = [Number(m[1]), Number(m[2]), m[3]];
  const [d, mo] = monthFirst ? [b, a] : [a, b];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

// ---------------------------------------------------------------- view: sort and filter

export interface SortSpec {
  key: string;
  dir: 'asc' | 'desc';
}

/** One collator for every sort: much faster than localeCompare with options per comparison. */
const collator = new Intl.Collator(undefined, { numeric: true });

/**
 * Lower-cased searchable text of a row, cached per row object and column set. Data is
 * copy-on-write, so an edit replaces only the edited row's object: re-filtering after an edit
 * formats one row, not all of them.
 */
const rowText = new WeakMap<object, { columns: SheetColumn[]; text: string }>();
function searchText(row: Record<string, unknown> | undefined, columns: SheetColumn[], valueAt: (row: Record<string, unknown> | undefined, key: string) => unknown): string {
  if (!row) return '';
  const hit = rowText.get(row);
  if (hit && hit.columns === columns) return hit.text;
  const text = columns.map((c) => formatValue(valueAt(row, c.key), c)).join('').toLowerCase();
  rowText.set(row, { columns, text });
  return text;
}

/**
 * Fills the quick-search cache for rows from `from` on while `more()` holds; returns where it
 * stopped. Grids call it when idle, so the first keystroke in the search box does not have to
 * format every cell.
 */
export function warmSearchText(
  rows: ReadonlyArray<Record<string, unknown> | undefined>,
  columns: SheetColumn[],
  valueAt: (row: Record<string, unknown> | undefined, key: string) => unknown,
  from: number,
  more: () => boolean,
): number {
  let i = from;
  for (; i < rows.length && more(); i++) searchText(rows[i], columns, valueAt);
  return i;
}

/**
 * Indexes of data rows in display order. Sorting and filtering change only the view,
 * never the stored row order, so row calculations and saved data are unaffected.
 * Filter conditions (AND / OR) apply first, then the quick search, then the sort levels in order.
 * Sort keys are computed once per row (not per comparison); empties sort last both ways.
 */
export function viewOrder(
  rows: ReadonlyArray<Record<string, unknown> | undefined>,
  columns: SheetColumn[],
  sort: SortSpec | SortSpec[] | null,
  query: string,
  valueAt: (row: Record<string, unknown> | undefined, key: string) => unknown,
  filter?: FilterModel,
): number[] {
  let idx = rows.map((_, i) => i);
  const conditions = activeConditions(filter, columns);
  if (conditions.length) idx = idx.filter((i) => rowPasses(rows[i], conditions, filter!.logic, valueAt));
  const q = query.trim().toLowerCase();
  if (q) idx = idx.filter((i) => searchText(rows[i], columns, valueAt).includes(q));
  const specs = (Array.isArray(sort) ? sort : sort ? [sort] : []).flatMap((s) => {
    const col = columns.find((c) => c.key === s.key);
    if (!col) return [];
    const raw = rows.map((r) => valueAt(r, col.key));
    const empty = raw.map((v) => v === null || v === undefined || v === '');
    const numeric = raw.every((v, i) => empty[i] || typeof v === 'number');
    const text = numeric ? null : raw.map((v, i) => (empty[i] ? '' : formatValue(v, col)));
    return [{ sign: s.dir === 'asc' ? 1 : -1, raw, empty, text }];
  });
  if (specs.length) {
    idx.sort((a, b) => {
      // Each sort level breaks the previous level's ties; the stored order breaks the last.
      for (const s of specs) {
        const ea = s.empty[a]!;
        const eb = s.empty[b]!;
        if (ea || eb) {
          if (ea === eb) continue;
          return ea ? 1 : -1;
        }
        const c = s.text ? collator.compare(s.text[a]!, s.text[b]!) : (s.raw[a] as number) - (s.raw[b] as number);
        if (c) return c * s.sign;
      }
      return a - b;
    });
  }
  return idx;
}
