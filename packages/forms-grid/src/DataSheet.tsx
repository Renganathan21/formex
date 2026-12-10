import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { deepEqual, type ComponentSchema, type FieldState, type FormEngine, type Node } from '@formx/forms-core';
import { CellContext, FeatureMessage, NodeView, RowContext, useFeature, useFeatureAction, useFormContext, useFormMode, type ComponentRenderProps } from '@formx/forms-react';
import { ColumnMenu, ColumnsPanel, FilterChips, FilterPanel, Popover, useLoadRows, type Aggregate } from '@formx/forms-react/grid';
import {
  columnsOf,
  editText,
  formatValue,
  move,
  optionsFromItems,
  parseText,
  parseTSV,
  pinnedOffsets,
  planPaste,
  rangeOf,
  single,
  toCSV,
  toTSV,
  viewOrder,
  virtualWindow,
  warmSearchText,
  type Move,
  type Range,
  type Selection,
  type SheetColumn,
  type SortSpec,
} from './model.js';
import { FORMX_SHEET_CSS } from './styles.js';
import { toXlsx, type XlsxCell } from './xlsx.js';
import type { ImportDialogProps } from './import-dialog.js';
import { createPortal } from 'react-dom';
import { activeConditions, EMPTY_FILTER, newCondition, type FilterModel } from './model.js';
import { HoistedStyle } from '@formx/forms-react';


/**
 * Data Sheet (`type: "formxDataSheet"`): a spreadsheet-style editor for array data.
 *
 * Same data shape, row calculations, logic and validation as `datagrid` (the engine sees
 * an ordinary array component), so a form switches by changing `type` only. What differs
 * is rendering and editing:
 *
 *  - Rows are virtualised: only the rows in view (plus overscan) exist in the DOM, so a
 *    5,000-row sheet costs the same to scroll as a 50-row one.
 *  - Cells are plain text until edited. One editor overlay serves the whole sheet, and
 *    typing stays local to it: the engine sees one write per committed cell, not per key.
 *  - Paste, fill, clear, undo and row deletes are one engine batch: one recalculation.
 *  - Large sheets commit after the next paint and show "Calculating…", so input never
 *    blocks on recalculation.
 *  - Sort and filter reorder the view only; stored row order never changes.
 *
 * Settings (all optional) live under `formx.sheet` in the component JSON:
 *   height (px, 440), rowHeight (px, 34), pinColumns (0), totals (true), allowAdd (true),
 *   allowRemove (true), deferCommitsAbove (rows, 150), columns: { [key]: { width, total } }.
 */

interface SheetSettings {
  height?: number;
  rowHeight?: number;
  pinColumns?: number;
  totals?: boolean;
  allowAdd?: boolean;
  allowRemove?: boolean;
  deferCommitsAbove?: number;
  /** Per column: width in px; total: false leaves a number column out of the Σ row (rates, ROE); aggregate picks the Σ function. */
  columns?: Record<string, { width?: number; total?: boolean; aggregate?: Aggregate }>;
  /** Starting density: compact, standard (default) or comfortable. */
  density?: Density;
  /** Header bands over consecutive columns: [{ label: "Original currency", columns: ["orig", "allocated"] }]. */
  columnGroups?: Array<{ label: string; columns: string[] }>;
}

interface Editing {
  row: number;
  col: number;
  draft: string;
  /** "enter": started by typing, arrows commit and move (Excel Enter mode). "edit": F2 / double click, arrows move the caret. */
  mode: 'enter' | 'edit';
}

type CellRender = ComponentType<{ value: unknown; node: Node }>;

type Density = 'compact' | 'standard' | 'comfortable';

/** The user's view of the sheet (never the data). */
interface ViewState {
  sorts: SortSpec[];
  filter: FilterModel;
  hidden: string[];
  order: string[];
  widths: Record<string, number>;
  pinned: number;
  density: Density;
  aggregates: Record<string, Aggregate>;
  /** Row grouping: the column key, and the groups collapsed. */
  groupBy: string | null;
  collapsed: string[];
}

const NO_SORTS: SortSpec[] = [];

function initialView(settings: SheetSettings): ViewState {
  return {
    sorts: [],
    filter: EMPTY_FILTER,
    hidden: [],
    order: [],
    widths: Object.fromEntries(Object.entries(settings.columns ?? {}).flatMap(([k, v]) => (v.width ? [[k, v.width]] : []))),
    pinned: settings.pinColumns ?? 0,
    density: settings.density ?? 'standard',
    aggregates: {},
    groupBy: null,
    collapsed: [],
  };
}

/** A saved view (saveView feature); anything unreadable falls back to the defaults. */
function readView(key: string | null): ViewState | null {
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<ViewState>;
    if (!v || typeof v !== 'object') return null;
    return {
      sorts: Array.isArray(v.sorts) ? v.sorts : [],
      filter: v.filter && Array.isArray(v.filter.items) ? v.filter : EMPTY_FILTER,
      hidden: Array.isArray(v.hidden) ? v.hidden : [],
      order: Array.isArray(v.order) ? v.order : [],
      widths: v.widths && typeof v.widths === 'object' ? v.widths : {},
      pinned: typeof v.pinned === 'number' ? v.pinned : 0,
      density: v.density === 'compact' || v.density === 'comfortable' ? v.density : 'standard',
      aggregates: v.aggregates && typeof v.aggregates === 'object' ? v.aggregates : {},
      groupBy: typeof v.groupBy === 'string' ? v.groupBy : null,
      collapsed: Array.isArray(v.collapsed) ? v.collapsed : [],
    };
  } catch {
    return null;
  }
}

function writeView(key: string, v: ViewState): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // storage full or blocked: the view still works, it just is not remembered
  }
}

/** Columns in the user's order (unknown keys ignored, new columns at their schema place), hidden ones dropped (one always stays). */
function arrange(all: SheetColumn[], order: string[], hidden: string[]): SheetColumn[] {
  const byKey = new Map(all.map((c) => [c.key, c]));
  const ordered = order.length ? [...order.flatMap((k) => (byKey.has(k) ? [byKey.get(k)!] : [])), ...all.filter((c) => !order.includes(c.key))] : all;
  const shown = ordered.filter((c) => !hidden.includes(c.key));
  return shown.length ? shown : ordered.slice(0, 1);
}

/** Σ row value for one column over the rows in view. */
/**
 * Σ / avg / min / max / count of a column over the given data rows, in one pass with no
 * intermediate arrays: the totals row is recomputed after every change, over every row.
 */
function aggregate(kind: Aggregate, list: readonly number[], rows: readonly unknown[], key: string): number | null {
  if (kind === 'none') return null;
  const path = key.split('.');
  let n = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const d of list) {
    let v: unknown = rows[d];
    for (const k of path) v = v !== null && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined;
    if (v === null || v === undefined || v === '') continue;
    const x = Number(v);
    if (!Number.isFinite(x)) continue;
    n++;
    sum += x;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  switch (kind) {
    case 'count':
      return n;
    case 'avg':
      return n ? sum / n : null;
    case 'min':
      return n ? min : null;
    case 'max':
      return n ? max : null;
    default:
      return sum;
  }
}

const GUTTER = 52;
const GROUP_BAND = 28;
const NO_ROWS: number[] = [];

/** A custom toolbar action (feature "actions", option "list"). */
interface SheetAction {
  label: string;
  /** Name of an action registered in code (registerSheetAction). */
  action?: string;
  /** JavaScript; params.rows / params.indexes. Returning an array of rows writes them back. */
  run?: string;
  /** Shown in the checked-rows bar (true) or the toolbar (false: runs on every row in view). */
  selection?: boolean;
  /** Asked first. */
  confirm?: string;
}

/** What a registered action receives. */
export interface SheetActionContext {
  /** Copies of the rows it runs on (the checked rows, or every row in view). */
  rows: Array<Record<string, unknown>>;
  /** Their indexes in the grid's data. */
  indexes: number[];
  component: ComponentSchema;
  engine: FormEngine;
}

/** A toolbar action written in code; a sheet lists it by name, or every sheet shows it (everywhere). */
export interface RegisteredSheetAction {
  label: string;
  /** Checked-rows bar (true) or the toolbar (false). */
  selection?: boolean;
  confirm?: string;
  /** On every Data Sheet, without listing it in the schema. A function decides per sheet. */
  everywhere?: boolean | ((component: ComponentSchema) => boolean);
  /** Return rows (same count and order) to write them back as one undo step. */
  run: (ctx: SheetActionContext) => Array<Record<string, unknown>> | void | Promise<Array<Record<string, unknown>> | void>;
}

const SHEET_ACTIONS = new Map<string, RegisteredSheetAction>();

/** Registers a toolbar action by name: list it with { "action": "<name>" } in a sheet's actions. */
export function registerSheetAction(name: string, def: RegisteredSheetAction): void {
  SHEET_ACTIONS.set(name, def);
}

function download(blob: Blob, name: string): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Consecutive visible columns of the same group (or of none), for the header band. */
function groupSegments(columns: SheetColumn[], groups: Array<{ label: string; columns: string[] }>): Array<{ label: string; start: number; end: number }> {
  const groupOf = (key: string) => groups.find((g) => g.columns.includes(key))?.label ?? '';
  const out: Array<{ label: string; start: number; end: number }> = [];
  columns.forEach((c, i) => {
    const label = groupOf(c.key);
    const last = out[out.length - 1];
    if (last && last.label === label && label !== '') last.end = i + 1;
    else out.push({ label, start: i, end: i + 1 });
  });
  return out;
}

/** A group header row: toggle, "Column: value (n)", and subtotals under number columns. */
function GroupRow(p: {
  viewRow: number;
  top: number;
  height: number;
  gutterW: number;
  label: string;
  count: number;
  expanded: boolean;
  columns: SheetColumn[];
  offsets: number[];
  subtotals: Array<number | null>;
  aggregateOf: (c: SheetColumn) => Aggregate;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <div className={`vf-sheet-tr vf-sheet-grouprow${p.selected ? ' vf-sheet-grouprow-sel' : ''}`} role="row" aria-rowindex={p.viewRow + 2} aria-expanded={p.expanded} style={{ transform: `translateY(${p.top}px)`, height: p.height }}>
      <div className="vf-sheet-gutter" style={{ width: p.gutterW }} role="rowheader" data-cell="" data-r={p.viewRow} data-c={0}>
        <button type="button" className="vf-sheet-detailsbtn" aria-label={`${p.expanded ? 'Collapse' : 'Expand'} ${p.label}`} onClick={p.onToggle}>
          {p.expanded ? '▾' : '▸'}
        </button>
      </div>
      {p.columns.map((c, i) => (
        <div
          key={c.key}
          role="gridcell"
          aria-colindex={i + 1}
          className={`vf-sheet-td${c.align === 'right' ? ' vf-sheet-right' : ''}${p.offsets[i]! >= 0 ? ' vf-sheet-pinned' : ''}${i === 0 ? ' vf-sheet-grouplabel' : ''}`}
          data-cell=""
          data-r={p.viewRow}
          data-c={i}
          style={{ width: c.width, ...(p.offsets[i]! >= 0 ? { left: p.offsets[i] } : {}) }}
        >
          {i === 0 ? (
            <>
              <strong>{p.label}</strong> <span className="vf-sheet-groupcount">({p.count})</span>
            </>
          ) : p.subtotals[i] === null || p.subtotals[i] === undefined ? (
            ''
          ) : p.aggregateOf(c) === 'count' ? (
            String(p.subtotals[i])
          ) : (
            formatValue(p.subtotals[i], { ...c, schema: { ...c.schema, requireDecimal: true, decimalLimit: c.schema.decimalLimit ?? 2, delimiter: true } })
          )}
        </div>
      ))}
    </div>
  );
}

/** The full form of one row in a side panel: every column's real component, previous / next row. */
function RowDetails({ title, nodes, canPrev, canNext, onPrev, onNext, onClose, t }: { title: string; nodes: Node[]; canPrev: boolean; canNext: boolean; onPrev: () => void; onNext: () => void; onClose: () => void; t: (s: string) => string }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="vf-sheet-pop vf-sheet-details" role="dialog" aria-modal="false" aria-label={title} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="vf-sheet-details-head">
        <strong>{title}</strong>
        <span className="vf-sheet-details-nav">
          <button type="button" className="vf-sheet-btn" aria-label={t('Previous row')} disabled={!canPrev} onClick={onPrev}>
            ‹
          </button>
          <button type="button" className="vf-sheet-btn" aria-label={t('Next row')} disabled={!canNext} onClick={onNext}>
            ›
          </button>
          <button type="button" className="vf-sheet-btn" aria-label={t('Close')} onClick={onClose}>
            ×
          </button>
        </span>
      </div>
      <div className="vf-sheet-details-body">
        <RowContext.Provider value={nodes[0] ?? null}>
          <CellContext.Provider value={false}>
            {nodes.map((n) => (
              <NodeView key={n.id} node={n} />
            ))}
          </CellContext.Provider>
        </RowContext.Provider>
      </div>
    </div>,
    document.body,
  );
}
const HEADER = 36;
const HISTORY = 100;
/** Header of the row number column exports carry when import is on. */
const ROW_HEADER = 'Row #';

const getIn = (row: Record<string, unknown> | undefined, key: string): unknown => {
  let cur: unknown = row;
  for (const k of key.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
};

const emptyFor = (col: SheetColumn): unknown => (col.editor === 'checkbox' ? false : col.editor === 'number' || col.editor === 'popover' ? null : '');

export function DataSheet({ node, state }: ComponentRenderProps) {
  const { engine, registry, translator, emit } = useFormContext();
  const mode = useFormMode();
  // Re-render on every engine change; rows below are memoised by row identity, so only
  // rows whose data or cell state changed re-render.
  const version = useSyncExternalStore(engine.subscribe, engine.getVersion, engine.getVersion);
  const schema = state.schema;
  const settings = (schema.formx as { sheet?: SheetSettings } | undefined)?.sheet ?? {};
  // The user's view: sort levels, filters, column order / visibility / widths, pinning, density
  // and Σ functions. It never changes the data; with the saveView feature it is kept per user.
  const saveViewFeature = useFeature(node, 'saveView');
  const storageKey = saveViewFeature.enabled ? `formx-sheet-view:${String(saveViewFeature.options.storageKey || `${typeof location === 'undefined' ? '' : location.pathname}|${node.pathStr}`)}` : null;
  const [viewState, setViewState] = useState<ViewState>(() => readView(storageKey) ?? initialView(settings));
  useEffect(() => {
    if (storageKey) writeView(storageKey, viewState);
  }, [storageKey, viewState]);
  const baseRow = settings.rowHeight ?? 34;
  const rowHeight = viewState.density === 'compact' ? Math.max(26, baseRow - 8) : viewState.density === 'comfortable' ? baseRow + 10 : baseRow;
  // Features (Phase 1 system): each view tool can be switched off or tied to a rule.
  const sortFeature = useFeature(node, 'sort');
  const filterFeature = useFeature(node, 'filter');
  const searchFeature = useFeature(node, 'search');
  const menuFeature = useFeature(node, 'columnMenu');
  const hideFeature = useFeature(node, 'hideColumns');
  const moveFeature = useFeature(node, 'reorderColumns');
  const resizeFeature = useFeature(node, 'resizeColumns');
  const pinFeature = useFeature(node, 'pinColumns');
  const densityFeature = useFeature(node, 'density');
  const exportFeature = useFeature(node, 'export');
  const excelFeature = useFeature(node, 'exportExcel');
  const importFeature = useFeature(node, 'import');
  const printFeature = useFeature(node, 'print');
  const checkFeature = useFeature(node, 'checkboxSelection');
  const detailsFeature = useFeature(node, 'details');
  const actionsFeature = useFeature(node, 'actions');
  const pagingFeature = useFeature(node, 'pagination');
  const groupFeature = useFeature(node, 'groupBy');
  // The row-number column also holds the row checkbox and the details button when those are on.
  const gutterW = GUTTER + (checkFeature.enabled ? 24 : 0) + (detailsFeature.enabled ? 26 : 0);
  // Column groups add a band above the headers.
  const groups = settings.columnGroups?.length ? settings.columnGroups : null;
  const headerH = HEADER + (groups ? GROUP_BAND : 0);
  const height = settings.height ?? 440;
  const readOnly = mode === 'view' || state.disabled;
  const gridPath = node.pathStr;
  const rows = useMemo(() => (Array.isArray(state.value) ? (state.value as Array<Record<string, unknown>>) : []), [state.value]);

  const allColumns = useMemo(
    () =>
      columnsOf((schema.components ?? []) as ComponentSchema[], viewState.widths).map((c) => {
        // A custom component says which filter operators its column offers.
        const kind = registry.get(c.schema.type)?.cell?.filterKind ?? (registry.core.get(c.schema.type).filterKind as SheetColumn['kind']);
        return kind ? { ...c, kind } : c;
      }),
    [schema.components, viewState.widths, registry],
  );
  const columns = useMemo(() => arrange(allColumns, viewState.order, viewState.hidden), [allColumns, viewState.order, viewState.hidden]);
  const pinned = pinFeature.enabled ? Math.min(viewState.pinned, columns.length) : Math.min(settings.pinColumns ?? 0, columns.length);
  const offsets = useMemo(() => pinnedOffsets(columns, pinned, gutterW), [columns, pinned, gutterW]);
  const lefts = useMemo(() => {
    const out: number[] = [];
    let x = gutterW;
    for (const c of columns) {
      out.push(x);
      x += c.width;
    }
    return { at: out, total: x };
  }, [columns, gutterW]);

  const groupCol = groupFeature.enabled && viewState.groupBy ? columns.find((c) => c.key === viewState.groupBy) : undefined;
  const userSorts = sortFeature.enabled ? viewState.sorts : NO_SORTS;
  // Grouped rows are sorted by the group column first, then by the user's sort levels.
  const sorts = useMemo(() => (groupCol ? [{ key: groupCol.key, dir: 'asc' as const }, ...userSorts.filter((x) => x.key !== groupCol.key)] : userSorts), [groupCol, userSorts]);
  const filter = filterFeature.enabled ? viewState.filter : EMPTY_FILTER;
  const [query, setQuery] = useState('');
  const filtering = useMemo(() => activeConditions(filter, columns).length > 0, [filter, columns]);
  // A sorted or filtered view keeps its order while cells are edited (Excel / Sheets do not
  // re-sort under the cursor); it is recomputed when the sort, the search or the row count
  // changes. The unsorted view is the stored order and always live.
  const natural = useMemo(() => Array.from({ length: rows.length }, (_, i) => i), [rows.length]);
  const [frozen, setFrozen] = useState<{ order: number[]; len: number; sorts: SortSpec[]; filter: FilterModel; query: string; columns: SheetColumn[] } | null>(null);
  const isNatural = !sorts.length && !query.trim() && !filtering && !groupCol;
  const stale = !isNatural && (!frozen || frozen.len !== rows.length || frozen.sorts !== sorts || frozen.filter !== filter || frozen.query !== query || frozen.columns !== columns);
  const recomputed = stale ? viewOrder(rows, columns, sorts, query, getIn, filter) : null;
  if (recomputed) setFrozen({ order: recomputed, len: rows.length, sorts, filter, query, columns });
  // Build each row's search text when the browser is idle, so the first keystroke in the search
  // box does not format every cell. Cached per row object: edited rows are rebuilt, others kept.
  useEffect(() => {
    if (!searchFeature.enabled || typeof requestIdleCallback !== 'function') return;
    let at = 0;
    let id = 0;
    const step = (deadline: IdleDeadline) => {
      at = warmSearchText(rows, columns, getIn, at, () => deadline.timeRemaining() > 1);
      if (at < rows.length) id = requestIdleCallback(step);
    };
    id = requestIdleCallback(step);
    return () => cancelIdleCallback(id);
  }, [rows, columns, searchFeature.enabled]);
  const [panel, setPanel] = useState<null | 'filters' | 'columns' | { menu: string }>(null);
  const filtersBtn = useRef<HTMLButtonElement>(null);
  const columnsBtn = useRef<HTMLButtonElement>(null);
  const menuAnchor = useRef<HTMLButtonElement | null>(null);
  const fullView = isNatural ? natural : (recomputed ?? frozen?.order ?? natural);
  // Paging (feature, off by default): the grid shows one page of the view; totals, exports and
  // "select all" use the whole view.
  const pageSize = Math.max(1, Number(pagingFeature.options.pageSize) || 50);
  const groupList = useMemo(() => {
    if (!groupCol) return null;
    const out: Array<{ key: string; rows: number[] }> = [];
    for (const d of fullView) {
      const key = formatValue(getIn(rows[d], groupCol.key), groupCol) || '';
      const last = out[out.length - 1];
      if (last && last.key === key) last.rows.push(d);
      else out.push({ key, rows: [d] });
    }
    return out;
  }, [groupCol, fullView, rows]);
  const display = useMemo(() => {
    if (!groupList) return fullView;
    const out: number[] = [];
    groupList.forEach((g, gi) => {
      out.push(-(gi + 2));
      if (!viewState.collapsed.includes(g.key)) out.push(...g.rows);
    });
    return out;
  }, [groupList, fullView, viewState.collapsed]);
  const toggleGroup = useCallback(
    (code: number) => {
      const g = groupList?.[-code - 2];
      if (!g) return;
      setViewState((v) => ({ ...v, collapsed: v.collapsed.includes(g.key) ? v.collapsed.filter((k) => k !== g.key) : [...v.collapsed, g.key] }));
    },
    [groupList],
  );
  const pageCount = pagingFeature.enabled ? Math.max(1, Math.ceil(display.length / pageSize)) : 1;
  const [pageState, setPage] = useState(0);
  const page = Math.min(pageState, pageCount - 1);
  const view = useMemo(() => (pagingFeature.enabled ? display.slice(page * pageSize, page * pageSize + pageSize) : display), [pagingFeature.enabled, display, page, pageSize]);
  // Checked rows (checkboxSelection): data indexes; cleared when the row count changes.
  const [checkedState, setCheckedState] = useState<{ len: number; list: number[] }>({ len: 0, list: [] });
  const checked = checkFeature.enabled && checkedState.len === rows.length ? checkedState.list : NO_ROWS;
  const setChecked = useCallback((list: number[]) => setCheckedState({ len: rows.length, list }), [rows.length]);
  // Rows are memoised: their checkbox handler must not depend on the render it was created in.
  const rowCount = useRef(rows.length);
  useEffect(() => {
    rowCount.current = rows.length;
  });
  const toggleChecked = useCallback((row: number) => {
    setCheckedState((st) => {
      const len = rowCount.current;
      const list = st.len === len ? st.list : [];
      return { len, list: list.includes(row) ? list.filter((x) => x !== row) : [...list, row] };
    });
  }, []);
  const checkedSet = useMemo(() => new Set(checked), [checked]);
  const [detailsRow, setDetailsRow] = useState<number | null>(null);

  const [sel, setSel] = useState<Selection | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [popover, setPopover] = useState<{ row: number; col: number } | null>(null);
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** "Also applied to N rows" after a formx.sync edit; kept until the next edit. */
  const [syncInfo, setSyncInfo] = useState<string | null>(null);
  const [fillTo, setFillTo] = useState<number | null>(null);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });

  const scroller = useRef<HTMLDivElement>(null);
  const undoStack = useRef<unknown[]>([]);
  const redoStack = useRef<unknown[]>([]);
  const dragging = useRef<'select' | 'fill' | null>(null);
  /** Grid value when the popover editor opened: its edits become one undo step. */
  const popoverBefore = useRef<unknown>(undefined);
  /** Set when the current edit session has finished: the editor's unmount blur must not commit again. */
  const editClosed = useRef(true);

  const win = virtualWindow(scroll.top, height - headerH, rowHeight, view.length);
  const range = sel ? rangeOf(sel) : null;
  const dataIndex = useCallback((viewRow: number) => view[viewRow] ?? -1, [view]);
  const cellPath = useCallback((dataRow: number, col: SheetColumn) => `${gridPath}[${dataRow}].${col.key}`, [gridPath]);

  // Cell states (disabled, errors from logic reading data outside the grid), the add-button
  // condition and the error count are read from the engine during render: follow every
  // change. Only the ~20 visible rows render, and unchanged rows are memoised.
  useSyncExternalStore(engine.subscribe, engine.getVersion, engine.getVersion);

  // Permissions (Form.io datagrid options plus formx.sheet overrides).
  // Features: Form.io properties and formx.sheet settings, then app / form / component settings.
  // (The sheet already follows every change, so rules that read other data stay current.)
  const addFeature = useFeature(node, 'add');
  const removeFeature = useFeature(node, 'remove');
  const totalsFeature = useFeature(node, 'totals');
  const duplicateFeature = useFeature(node, 'duplicate');
  const load = useLoadRows(node);
  const actions = useFeatureAction(node);
  const maxRows = Number(addFeature.options.max) || Infinity;
  const minRows = Number(removeFeature.options.min) || 0;
  const canAdd = !readOnly && addFeature.enabled && rows.length < maxRows;
  const canRemove = !readOnly && (removeFeature.enabled || removeFeature.dynamic) && rows.length > minRows;

  const fieldAt = useCallback((dataRow: number, col: SheetColumn): FieldState | undefined => (dataRow < 0 ? undefined : engine.getField(cellPath(dataRow, col))), [engine, cellPath]);
  const editable = useCallback(
    (dataRow: number, col: SheetColumn) => {
      if (readOnly) return false;
      const f = fieldAt(dataRow, col);
      return !!f && f.visible && !f.disabled;
    },
    [readOnly, fieldAt],
  );

  // ------------------------------------------------------------ committing to the engine

  /**
   * Runs one user operation as one engine batch with an undo snapshot. Copy-on-write data
   * makes the snapshot free: it is the previous array reference. Big sheets run the batch
   * after the next paint so "Calculating…" shows instead of a frozen page.
   */
  const commit = useCallback(
    (op: () => void, after?: (before: unknown) => void) => {
      const before = engine.getValue(gridPath);
      const run = () => {
        engine.batch(op);
        after?.(before);
        if (engine.getValue(gridPath) !== before) {
          undoStack.current.push(before);
          if (undoStack.current.length > HISTORY) undoStack.current.shift();
          redoStack.current = [];
          setHistory({ undo: undoStack.current.length, redo: 0 });
        }
        setBusy(false);
      };
      if (rows.length > (settings.deferCommitsAbove ?? 150) && typeof requestAnimationFrame === 'function') {
        setBusy(true);
        requestAnimationFrame(() => setTimeout(run, 0));
      } else run();
    },
    [engine, gridPath, rows.length, settings.deferCommitsAbove],
  );

  const restore = useCallback(
    (from: 'undo' | 'redo') => {
      const src = from === 'undo' ? undoStack.current : redoStack.current;
      const dst = from === 'undo' ? redoStack.current : undoStack.current;
      const target = src.pop();
      if (target === undefined) return;
      dst.push(engine.getValue(gridPath));
      engine.setValue(gridPath, target, { userEdit: true });
      setHistory({ undo: undoStack.current.length, redo: redoStack.current.length });
    },
    [engine, gridPath],
  );

  const writeCells = useCallback(
    (cells: Array<{ row: number; col: number; value: unknown }>, extraRows = 0) => {
      setSyncInfo(null);
      commit(() => {
        for (let i = 0; i < extraRows; i++) engine.addRow(gridPath);
        for (const c of cells) {
          const col = columns[c.col];
          if (!col) continue;
          engine.setValue(cellPath(c.row, col), c.value, { userEdit: true });
        }
      }, (before) => {
        // formx.sync columns copy an edit to matching rows: say so, a silent change elsewhere surprises people.
        const synced = [...new Set(cells.map((c) => c.col))].filter((ci) => (columns[ci]?.schema.formx as { sync?: { matchOn?: string[] } } | undefined)?.sync?.matchOn?.length);
        if (!synced.length || !Array.isArray(before)) return;
        const now = engine.getValue(gridPath);
        if (!Array.isArray(now)) return;
        const written = new Set(cells.map((c) => `${c.row}:${c.col}`));
        let copied = 0;
        for (const ci of synced) {
          const key = columns[ci]!.key;
          for (let r = 0; r < Math.min(before.length, now.length); r++) {
            if (!written.has(`${r}:${ci}`) && getIn(before[r] as Record<string, unknown>, key) !== getIn(now[r] as Record<string, unknown>, key)) copied++;
          }
        }
        if (copied) {
          const col = columns[synced[0]!]!;
          const on = ((col.schema.formx as { sync: { matchOn: string[] } }).sync.matchOn).map((k) => columns.find((c) => c.key === k)?.label ?? k).join(' + ');
          setSyncInfo(`${col.label}: also applied to ${copied} other row${copied === 1 ? '' : 's'} with the same ${on}. Ctrl+Z undoes all of it.`);
        }
      });
    },
    [commit, engine, gridPath, columns, cellPath],
  );

  // ------------------------------------------------------------ selection helpers

  const focusGrid = useCallback(() => scroller.current?.focus({ preventScroll: true }), []);

  const select = useCallback(
    (next: Selection | null) => {
      setSel(next);
      setNotice(null);
      const el = scroller.current;
      if (!next || !el) return;
      // Keep the focus cell in view (pinned columns and the header are excluded from the scrollport).
      const top = next.focus.row * rowHeight;
      const viewTop = el.scrollTop;
      const viewH = height - headerH - rowHeight;
      if (top < viewTop) el.scrollTop = top;
      else if (top > viewTop + viewH) el.scrollTop = top - viewH;
      const col = columns[next.focus.col];
      if (col && next.focus.col >= pinned) {
        const x = lefts.at[next.focus.col]!;
        const pinnedW = (offsets[pinned - 1] ?? gutterW) + (pinned ? columns[pinned - 1]!.width : 0);
        if (x - el.scrollLeft < pinnedW) el.scrollLeft = x - pinnedW;
        else if (x + col.width > el.scrollLeft + el.clientWidth && el.clientWidth > 0) el.scrollLeft = x + col.width - el.clientWidth;
      }
    },
    [rowHeight, height, columns, pinned, lefts, offsets, gutterW, headerH],
  );

  const startEdit = useCallback(
    (row: number, col: number, initial: string | null, how: Editing['mode']) => {
      const c = columns[col];
      const d = dataIndex(row);
      if (d < -1) {
        toggleGroup(d);
        return;
      }
      if (!c || d < 0) return;
      if (!editable(d, c)) {
        const f = fieldAt(d, c);
        setNotice(readOnly ? 'This sheet is read-only.' : f?.disabled ? `${c.label} is calculated or locked in this row.` : null);
        return;
      }
      if (c.editor === 'popover') {
        popoverBefore.current = engine.getValue(gridPath);
        setPopover({ row, col });
        return;
      }
      if (c.editor === 'checkbox') {
        writeCells([{ row: d, col, value: !getIn(rows[d], c.key) }]);
        return;
      }
      editClosed.current = false;
      setEditing({ row, col, draft: initial ?? editText(getIn(rows[d], c.key), c), mode: how });
    },
    [columns, dataIndex, editable, fieldAt, readOnly, rows, writeCells, engine, gridPath, toggleGroup],
  );

  const editOpts = editing ? selectOptions(engine, engine.getNode(cellPath(dataIndex(editing.row), columns[editing.col]!)), columns[editing.col]!) : undefined;

  /** Commits the editor's draft. Returns false (and keeps editing) when the text does not parse. */
  const finishEdit = useCallback(
    (then?: Move, cancel = false): boolean => {
      if (!editing || editClosed.current) return true;
      const col = columns[editing.col]!;
      const d = dataIndex(editing.row);
      if (!cancel) {
        const parsed = parseText(editing.draft, editOpts ? { ...col, options: editOpts } : col);
        if (!parsed.ok) {
          setNotice(parsed.reason);
          return false;
        }
        setNotice(null);
        if (JSON.stringify(parsed.value ?? null) !== JSON.stringify(getIn(rows[d], col.key) ?? null)) writeCells([{ row: d, col: editing.col, value: parsed.value }]);
      } else setNotice(null);
      editClosed.current = true;
      setEditing(null);
      if (then && sel) select(move(sel, then, view.length, columns.length));
      focusGrid();
      return true;
    },
    [editing, columns, dataIndex, rows, writeCells, sel, select, view.length, focusGrid, editOpts],
  );

  // ------------------------------------------------------------ range operations

  const clearRange = useCallback(() => {
    if (!range || readOnly) return;
    const cells: Array<{ row: number; col: number; value: unknown }> = [];
    for (let r = range.r0; r <= range.r1; r++) {
      const d = dataIndex(r);
      for (let c = range.c0; c <= range.c1; c++) if (editable(d, columns[c]!)) cells.push({ row: d, col: c, value: emptyFor(columns[c]!) });
    }
    if (cells.length) writeCells(cells);
  }, [range, readOnly, dataIndex, editable, columns, writeCells]);

  const copyText = useCallback(
    (r: Range) => {
      const m: string[][] = [];
      for (let row = r.r0; row <= r.r1; row++) {
        const d = dataIndex(row);
        const line: string[] = [];
        for (let c = r.c0; c <= r.c1; c++) line.push(formatValue(getIn(rows[d], columns[c]!.key), columns[c]!));
        m.push(line);
      }
      return toTSV(m);
    },
    [dataIndex, rows, columns],
  );

  const paste = useCallback(
    (text: string) => {
      if (!range || readOnly) return;
      const { cells, rowsNeeded } = planPaste(parseTSV(text), range, columns.length);
      // Rows past the end are appended only in the natural (unsorted, unfiltered) view.
      const natural = isNatural;
      const extra = natural && canAdd ? Math.min(Math.max(0, rowsNeeded - view.length), maxRows - rows.length) : 0;
      const writes: Array<{ row: number; col: number; value: unknown }> = [];
      const rejected: string[] = [];
      for (const cell of cells) {
        const col = columns[cell.col]!;
        const isNew = cell.row >= view.length;
        if (isNew && cell.row - view.length >= extra) continue;
        const d = isNew ? rows.length + (cell.row - view.length) : dataIndex(cell.row);
        if (!isNew && !editable(d, col)) continue;
        if (col.editor === 'popover') continue;
        const parsed = parseText(cell.text, col);
        if (!parsed.ok) {
          rejected.push(parsed.reason);
          continue;
        }
        writes.push({ row: d, col: cell.col, value: parsed.value });
      }
      if (writes.length || extra) writeCells(writes, extra);
      setNotice(rejected.length ? `${rejected.length} pasted value${rejected.length > 1 ? 's were' : ' was'} skipped: ${rejected[0]}` : null);
    },
    [range, readOnly, columns, isNatural, canAdd, maxRows, view.length, rows.length, dataIndex, editable, writeCells],
  );

  /** Fills rows below the selection with the selection's values, repeating them (Ctrl+D and the fill handle). */
  const fill = useCallback(
    (source: Range, toRow: number) => {
      if (readOnly || toRow <= source.r1) return;
      const span = source.r1 - source.r0 + 1;
      const cells: Array<{ row: number; col: number; value: unknown }> = [];
      for (let r = source.r1 + 1; r <= toRow; r++) {
        const from = dataIndex(source.r0 + ((r - source.r1 - 1) % span));
        const d = dataIndex(r);
        for (let c = source.c0; c <= source.c1; c++) {
          const col = columns[c]!;
          if (editable(d, col)) cells.push({ row: d, col: c, value: structuredClone(getIn(rows[from], col.key) ?? emptyFor(col)) });
        }
      }
      if (cells.length) writeCells(cells);
    },
    [readOnly, dataIndex, columns, editable, rows, writeCells],
  );

  const addRow = useCallback(
    (at?: number) => {
      if (!canAdd) return;
      const index = at ?? rows.length;
      const ran = actions.run('add', { index, row: engine.newRow(gridPath, index) }, (p) => commit(() => engine.addRow(gridPath, p.row as Record<string, unknown>, at)));
      if (!ran) return;
      if (!isNatural) return;
      if (pagingFeature.enabled) {
        setPage(Math.floor(index / pageSize));
        select(single(index % pageSize, sel?.focus.col ?? 0));
      } else select(single(at === undefined ? view.length : at, sel?.focus.col ?? 0));
    },
    [canAdd, actions, rows.length, commit, engine, gridPath, view.length, isNatural, select, sel, pagingFeature.enabled, pageSize],
  );

  /**
   * Deletes the selected rows: rows a per-row rule protects are skipped, the minimum row count is
   * kept, and the user confirms / the before hook decides once for the whole selection
   * (params.indexes, params.rows; params.index / params.row are the first of them).
   */
  const removeIndexes = useCallback((list: number[]): number => {
    if (!canRemove) return 0;
    const selected = [...new Set(list)].filter((d) => d >= 0 && d < rows.length).sort((a, b) => b - a);
    const allowed = removeFeature.dynamic ? selected.filter((d) => engine.feature(node.id, 'remove', { rowIndex: d })?.enabled !== false) : selected;
    const targets = allowed.slice(0, Math.max(0, rows.length - minRows));
    if (!targets.length) return 0;
    const first = targets[targets.length - 1]!;
    const ran = actions.run(
      'remove',
      { index: first, row: rows[first], indexes: [...targets].reverse(), rows: [...targets].reverse().map((d) => rows[d]) },
      () =>
        commit(() => {
          for (const d of targets) engine.removeRow(gridPath, d);
        }),
      { rowIndex: first },
    );
    return ran ? targets.length : 0;
  }, [canRemove, removeFeature.dynamic, engine, node.id, rows, minRows, actions, commit, gridPath]);

  const removeRows = useCallback(() => {
    if (!range) return;
    const removed = removeIndexes(Array.from({ length: range.r1 - range.r0 + 1 }, (_, i) => dataIndex(range.r0 + i)));
    if (!removed) return;
    select(view.length - removed > 0 ? single(Math.min(range.r0, view.length - removed - 1), range.c0) : null);
  }, [range, removeIndexes, dataIndex, select, view.length]);

  /** Inserts a copy of each selected row (in view order) below the last of them; one undo step. */
  const duplicateIndexes = useCallback((list: number[]) => {
    if (readOnly) return;
    const picked = [...new Set(list)].filter((d) => d >= 0 && d < rows.length).sort((a, b) => a - b);
    const allowed = duplicateFeature.dynamic ? picked.filter((d) => engine.feature(node.id, 'duplicate', { rowIndex: d })?.enabled !== false) : picked;
    const room = Math.max(0, maxRows - rows.length);
    const copies = allowed.slice(0, room).map((d) => structuredClone(rows[d] ?? {}));
    if (!copies.length) return;
    const after = Math.max(...allowed) + 1;
    actions.run(
      'duplicate',
      { index: allowed[0], row: copies[0], indexes: allowed, rows: copies },
      (p) =>
        commit(() => {
          (p.rows as Record<string, unknown>[]).forEach((r, k) => engine.addRow(gridPath, r, after + k));
        }),
      { rowIndex: allowed[0]! },
    );
  }, [readOnly, duplicateFeature.dynamic, engine, node.id, maxRows, rows, actions, commit, gridPath]);
  const duplicateRows = useCallback(() => {
    if (range) duplicateIndexes(Array.from({ length: range.r1 - range.r0 + 1 }, (_, i) => dataIndex(range.r0 + i)));
  }, [range, duplicateIndexes, dataIndex]);

  /** CSV (formatted text) or .xlsx (numbers / yes-no typed) of the given rows, in view order, visible columns. */
  const exportRows = useCallback(
    (kind: 'csv' | 'xlsx', list: number[] = fullView) => {
      // With import on, a "Row #" column brings the file back to the same rows, whatever the view order.
      const ids = importFeature.enabled;
      const header = [...(ids ? [translator.t(ROW_HEADER)] : []), ...columns.map((c) => translator.t(c.label))];
      let blob: Blob;
      if (kind === 'csv') {
        const m = [header, ...list.map((d) => [...(ids ? [String(d + 1)] : []), ...columns.map((c) => formatValue(getIn(rows[d], c.key), c))])];
        // Byte order mark so Excel opens the UTF-8 CSV with the right encoding.
        blob = new Blob([String.fromCharCode(0xfeff), toCSV(m)], { type: 'text/csv;charset=utf-8' });
      } else {
        const cell = (v: unknown, c: SheetColumn): XlsxCell => {
          if (v === null || v === undefined || v === '') return null;
          if (c.editor === 'number' && Number.isFinite(Number(v))) return Number(v);
          if (c.editor === 'checkbox') return v === true || v === 'true';
          return formatValue(v, c);
        };
        const bytes = toXlsx(
          header,
          list.map((d) => [...(ids ? [d + 1] : []), ...columns.map((c) => cell(getIn(rows[d], c.key), c))]),
          String(schema.label || schema.key || 'Sheet'),
          [...(ids ? [60] : []), ...columns.map((c) => c.width)],
        );
        blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      }
      download(blob, `${schema.key || 'sheet'}.${kind}`);
    },
    [columns, fullView, rows, schema.key, schema.label, translator, importFeature.enabled],
  );
  const exportCsv = useCallback(() => exportRows('csv'), [exportRows]);

  // ------------------------------------------------------------ import (CSV / TSV / .xlsx), reviewed before it is applied

  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState<{ name: string; bytes: Uint8Array; Dialog: ComponentType<ImportDialogProps> } | null>(null);
  const canImport = importFeature.enabled && !readOnly;
  const pickFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const [bytes, mod] = await Promise.all([file.arrayBuffer(), import('./import-dialog.js')]);
      setImporting({ name: file.name, bytes: new Uint8Array(bytes), Dialog: mod.ImportDialog });
    },
    [],
  );
  /** Prints the rows in view (all pages) as a plain table, from a hidden frame. */
  const printView = useCallback(() => {
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const title = esc(translator.t(String(schema.label ?? schema.key ?? '')));
    const head = columns.map((c) => `<th>${esc(translator.t(c.label))}</th>`).join('');
    const body = fullView.map((d) => `<tr>${columns.map((c) => `<td${c.align === 'right' ? ' style="text-align:right"' : ''}>${esc(formatValue(getIn(rows[d], c.key), c))}</td>`).join('')}</tr>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>body{font:12px system-ui,sans-serif;margin:16px}h1{font-size:16px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#f3f5f8}tr{break-inside:avoid}</style></head><body><h1>${title}</h1><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (!doc || !frame.contentWindow) return frame.remove();
    doc.open();
    doc.write(html);
    doc.close();
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  }, [columns, fullView, rows, schema.label, schema.key, translator]);

  /**
   * Custom actions (feature "actions", option list): toolbar buttons that run JavaScript with
   * params.rows / params.indexes (the checked rows, or every row in view). Returning an array of
   * rows writes them back (one undo step); a "sheetAction" event always reaches the host.
   */
  const actionList = useMemo(() => {
    const raw = actionsFeature.options.list;
    let list: unknown = raw;
    if (typeof raw === 'string') {
      try {
        list = JSON.parse(raw);
      } catch {
        list = [];
      }
    }
    const listed = (Array.isArray(list) ? (list as SheetAction[]) : [])
      .map((a) => {
        const reg = a?.action ? SHEET_ACTIONS.get(a.action) : undefined;
        return reg ? { selection: reg.selection, confirm: reg.confirm, ...a, label: a.label ?? reg.label } : a;
      })
      .filter((a): a is SheetAction => !!a && typeof a.label === 'string');
    const named = new Set(listed.map((a) => a.action));
    for (const [name, reg] of SHEET_ACTIONS) {
      const on = typeof reg.everywhere === 'function' ? reg.everywhere(schema) : reg.everywhere;
      if (on && !named.has(name)) listed.push({ label: reg.label, action: name, ...(reg.selection ? { selection: true } : {}), ...(reg.confirm ? { confirm: reg.confirm } : {}) });
    }
    return listed;
  }, [actionsFeature.options.list, schema]);
  const runAction = useCallback(
    (a: SheetAction, indexes: number[]) => {
      if (a.confirm && typeof window !== 'undefined' && !window.confirm(translator.t(a.confirm))) return;
      const params = { label: a.label, indexes, rows: indexes.map((d) => structuredClone(rows[d] ?? {})) };
      let out: unknown;
      const reg = a.action ? SHEET_ACTIONS.get(a.action) : undefined;
      if (reg && !readOnly) {
        try {
          out = reg.run({ rows: params.rows, indexes, component: schema, engine });
        } catch (e) {
          console.error(`FormX: sheet action "${a.action}" threw.`, e);
        }
        if (out && typeof (out as Promise<unknown>).then === 'function') {
          void (out as Promise<unknown>).then((rows) => applyRows(rows), (e: unknown) => console.error(`FormX: sheet action "${a.action}" failed.`, e));
          out = undefined;
        }
      } else if (a.run && !readOnly) {
        const code = /\breturn\b/.test(a.run) ? `value = (function () { ${a.run}\n})();` : a.run;
        out = engine.evaluate(code, node.id, 'value', { params });
      }
      function applyRows(result: unknown) {
        if (!Array.isArray(result) || result.length !== indexes.length) return;
        // Write only the fields that changed: replacing whole row objects would rebuild the grid.
        commit(() => {
          indexes.forEach((d, k) => {
            const before = (rows[d] ?? {}) as Record<string, unknown>;
            const after = (result[k] ?? {}) as Record<string, unknown>;
            for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
              if (!deepEqual(before[key], after[key])) engine.setValue(`${gridPath}[${d}].${key}`, after[key], { userEdit: true });
            }
          });
        });
      }
      applyRows(out);
      emit('sheetAction', { component: schema, action: a.label, indexes, rows: params.rows });
    },
    [translator, rows, readOnly, engine, node.id, commit, gridPath, emit, schema],
  );

  // ------------------------------------------------------------ keyboard

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (editing || popover || e.target !== e.currentTarget) return;
      const mod = e.ctrlKey || e.metaKey;
      const rowsN = view.length;
      const colsN = columns.length;
      if (!sel) {
        if (rowsN && colsN && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.key)) {
          e.preventDefault();
          select(single(0, 0));
        }
        return;
      }
      const go = (m: Move, extend = e.shiftKey) => {
        e.preventDefault();
        select(move(sel, m, rowsN, colsN, extend, Math.max(1, Math.floor((height - headerH) / rowHeight) - 1)));
      };
      switch (e.key) {
        case 'ArrowUp':
          return go(mod ? 'top' : 'up');
        case 'ArrowDown':
          return go(mod ? 'bottom' : 'down');
        case 'ArrowLeft':
          return go(mod ? 'home' : 'left');
        case 'ArrowRight':
          return go(mod ? 'end' : 'right');
        case 'Home':
          return go(mod ? 'top' : 'home');
        case 'End':
          return go(mod ? 'bottom' : 'end');
        case 'PageUp':
          return go('pageUp');
        case 'PageDown':
          return go('pageDown');
        case 'Tab':
          return go(e.shiftKey ? 'prev' : 'next', false);
        case 'Enter':
        case 'F2':
          e.preventDefault();
          return startEdit(sel.focus.row, sel.focus.col, null, 'edit');
        case 'Delete':
        case 'Backspace':
          e.preventDefault();
          return clearRange();
        case 'Escape':
          setNotice(null);
          return select(single(sel.focus.row, sel.focus.col));
        case ' ':
          if (columns[sel.focus.col]?.editor === 'checkbox') {
            e.preventDefault();
            const cells: Array<{ row: number; col: number; value: unknown }> = [];
            const r = rangeOf(sel);
            const target = !getIn(rows[dataIndex(sel.focus.row)], columns[sel.focus.col]!.key);
            for (let row = r.r0; row <= r.r1; row++)
              for (let c = r.c0; c <= r.c1; c++) if (columns[c]!.editor === 'checkbox' && editable(dataIndex(row), columns[c]!)) cells.push({ row: dataIndex(row), col: c, value: target });
            if (cells.length) writeCells(cells);
            return;
          }
          break;
      }
      if (mod) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          return restore('undo');
        }
        if (k === 'y' || (k === 'z' && e.shiftKey)) {
          e.preventDefault();
          return restore('redo');
        }
        if (k === 'a') {
          e.preventDefault();
          return setSel({ anchor: { row: 0, col: 0 }, focus: { row: rowsN - 1, col: colsN - 1 } });
        }
        if (k === 'd') {
          e.preventDefault();
          const r = rangeOf(sel);
          return r.r1 > r.r0 ? fill({ ...r, r1: r.r0 }, r.r1) : undefined;
        }
        return; // copy / cut / paste arrive as clipboard events
      }
      // Typing a character starts editing with it (Excel Enter mode).
      if (e.key.length === 1 && !e.altKey) {
        e.preventDefault();
        startEdit(sel.focus.row, sel.focus.col, e.key, 'enter');
      }
    },
    [editing, popover, view.length, columns, sel, select, height, rowHeight, headerH, startEdit, clearRange, rows, dataIndex, editable, writeCells, restore, fill],
  );

  // ------------------------------------------------------------ mouse

  const cellFromEvent = (e: { target: EventTarget | null }): { row: number; col: number } | null => {
    const el = (e.target as HTMLElement | null)?.closest?.('[data-cell]') as HTMLElement | null;
    if (!el) return null;
    return { row: Number(el.dataset.r), col: Number(el.dataset.c) };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.vf-sheet-fill')) {
      e.preventDefault();
      dragging.current = 'fill';
      return;
    }
    if ((e.target as HTMLElement).closest('.vf-sheet-check, .vf-sheet-detailsbtn')) return;
    const hit = cellFromEvent(e);
    if (!hit || e.button > 0) return;
    if (editing) finishEdit();
    dragging.current = 'select';
    select(e.shiftKey && sel ? { anchor: sel.anchor, focus: hit } : single(hit.row, hit.col));
  };
  const onPointerOver = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current || !sel) return;
    const hit = cellFromEvent(e);
    if (!hit) return;
    if (dragging.current === 'select') setSel({ anchor: sel.anchor, focus: hit });
    else setFillTo(hit.row);
  };
  const endDrag = () => {
    if (dragging.current === 'fill' && range && fillTo !== null) fill(range, fillTo);
    dragging.current = null;
    setFillTo(null);
  };

  // A drag that ends outside the sheet still ends.
  useEffect(() => {
    const up = () => {
      if (dragging.current === 'select') dragging.current = null;
    };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  // ------------------------------------------------------------ column resize

  const startResize = (e: ReactPointerEvent, col: SheetColumn) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = col.width;
    const moveFn = (ev: PointerEvent) => setViewState((v) => ({ ...v, widths: { ...v.widths, [col.key]: Math.max(60, w0 + ev.clientX - x0) } }));
    const up = () => {
      window.removeEventListener('pointermove', moveFn);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', moveFn);
    window.addEventListener('pointerup', up);
  };

  const openDetails = (d: number) => {
    popoverBefore.current = engine.getValue(gridPath);
    setDetailsRow(d);
  };
  const closeDetails = () => {
    const before = popoverBefore.current;
    if (before !== undefined && engine.getValue(gridPath) !== before) {
      undoStack.current.push(before);
      redoStack.current = [];
      setHistory({ undo: undoStack.current.length, redo: 0 });
    }
    popoverBefore.current = undefined;
    setDetailsRow(null);
    focusGrid();
  };

  const closePopover = () => {
    const before = popoverBefore.current;
    if (before !== undefined && engine.getValue(gridPath) !== before) {
      undoStack.current.push(before);
      redoStack.current = [];
      setHistory({ undo: undoStack.current.length, redo: 0 });
    }
    popoverBefore.current = undefined;
    setPopover(null);
    focusGrid();
  };

  /** Click: sort by this column (asc, desc, off). Shift+click: add / cycle it as a further sort level. */
  const toggleSort = (col: SheetColumn, additive: boolean) =>
    setViewState((v) => {
      const cur = v.sorts.find((x) => x.key === col.key);
      const dir: SortSpec['dir'] | null = !cur ? 'asc' : cur.dir === 'asc' ? 'desc' : null;
      if (!additive) return { ...v, sorts: dir ? [{ key: col.key, dir }] : [] };
      if (!dir) return { ...v, sorts: v.sorts.filter((x) => x.key !== col.key) };
      return { ...v, sorts: cur ? v.sorts.map((x) => (x.key === col.key ? { ...x, dir } : x)) : [...v.sorts, { key: col.key, dir }] };
    });
  const setSortDir = (col: SheetColumn, dir: SortSpec['dir'] | null) => setViewState((v) => ({ ...v, sorts: dir ? [{ key: col.key, dir }] : v.sorts.filter((x) => x.key !== col.key) }));
  const setFilter = (f: FilterModel) => setViewState((v) => ({ ...v, filter: f }));
  const moveColumn = (col: SheetColumn, delta: -1 | 1) =>
    setViewState((v) => {
      const keys = arrange(allColumns, v.order, []).map((c) => c.key);
      const visible = keys.filter((k) => !v.hidden.includes(k));
      const at = visible.indexOf(col.key);
      const swapWith = visible[at + delta];
      if (swapWith === undefined) return v;
      const i = keys.indexOf(col.key);
      const j = keys.indexOf(swapWith);
      [keys[i], keys[j]] = [keys[j]!, keys[i]!];
      return { ...v, order: keys };
    });
  const viewAggregates = viewState.aggregates;
  const columnSettings = settings.columns;
  const aggregateOf = useCallback((c: SheetColumn): Aggregate => viewAggregates[c.key] ?? columnSettings?.[c.key]?.aggregate ?? (columnSettings?.[c.key]?.total === false ? 'none' : 'sum'), [viewAggregates, columnSettings]);

  // ------------------------------------------------------------ render

  const errorsInSheet = useMemo(() => {
    void version;
    return engine.getErrors().filter((er: { formattedKeyOrPath: string }) => er.formattedKeyOrPath.startsWith(`${gridPath}[`)).length;
  }, [engine, gridPath, version]);

  const totals = useMemo(() => {
    if (!totalsFeature.enabled || !columns.some((c) => c.editor === 'number')) return null;
    return columns.map((c) => (c.editor === 'number' ? aggregate(aggregateOf(c), fullView, rows, c.key) : null));
  }, [totalsFeature.enabled, columns, fullView, rows, aggregateOf]);

  const label = translator.t(String(schema.label ?? ''));
  const activeId = sel ? `${node.id}-cell-${sel.focus.row}-${sel.focus.col}` : undefined;
  const visibleRows: number[] = [];
  for (let r = win.start; r < win.end; r++) visibleRows.push(r);

  const popCol = popover ? columns[popover.col] : undefined;
  const popNode = popover && popCol ? engine.getNode(cellPath(dataIndex(popover.row), popCol)) : undefined;
  // A custom component's own cell editor (cell.edit), when it has one.
  const PopEdit = popCol ? registry.get(popCol.schema.type)?.cell?.edit : undefined;

  return (
    <div className="vf-sheet" data-path={gridPath} data-version={version}>
      <HoistedStyle id="formx-sheet" css={FORMX_SHEET_CSS} />
      <div className="vf-sheet-toolbar">
        {label && !schema.hideLabel && <div className="vf-sheet-title">{label}</div>}
        {searchFeature.enabled && <input className="vf-sheet-search" type="search" placeholder={translator.t('Search')} aria-label={`Search ${label || 'sheet'}`} value={query} onChange={(e) => setQuery(e.target.value)} />}
        <div className="vf-sheet-actions vf-sheet-viewtools">
          {filterFeature.enabled && (
            <button ref={filtersBtn} type="button" className={`vf-sheet-btn${filtering ? ' vf-sheet-btn-on' : ''}`} aria-expanded={panel === 'filters'} aria-haspopup="dialog" onClick={() => setPanel(panel === 'filters' ? null : 'filters')}>
              {translator.t('Filters')}
              {filtering && <span className="vf-sheet-badge">{activeConditions(filter, columns).length}</span>}
            </button>
          )}
          {hideFeature.enabled && (
            <button ref={columnsBtn} type="button" className={`vf-sheet-btn${viewState.hidden.length ? ' vf-sheet-btn-on' : ''}`} aria-expanded={panel === 'columns'} aria-haspopup="dialog" onClick={() => setPanel(panel === 'columns' ? null : 'columns')}>
              {translator.t('Columns')}
              {viewState.hidden.length > 0 && <span className="vf-sheet-badge">{allColumns.length - viewState.hidden.length}/{allColumns.length}</span>}
            </button>
          )}
          {densityFeature.enabled && (
            <select className="vf-sheet-btn vf-sheet-density" aria-label={translator.t('Row density')} value={viewState.density} onChange={(e) => setViewState((v) => ({ ...v, density: e.target.value as Density }))}>
              <option value="compact">{translator.t('Compact')}</option>
              <option value="standard">{translator.t('Standard')}</option>
              <option value="comfortable">{translator.t('Comfortable')}</option>
            </select>
          )}
        </div>
        <div className="vf-sheet-actions">
          {canAdd && (
            <button type="button" className="vf-sheet-btn" onClick={() => addRow()}>
              {translator.t('Add row')}
            </button>
          )}
          {canAdd && range && isNatural && (
            <button type="button" className="vf-sheet-btn" onClick={() => addRow(dataIndex(range.r1) + 1)}>
              {translator.t('Insert below')}
            </button>
          )}
          {canAdd && range && isNatural && !readOnly && (duplicateFeature.enabled || duplicateFeature.dynamic) && (
            <button type="button" className="vf-sheet-btn" onClick={duplicateRows}>
              {range.r1 > range.r0 ? translator.t(`Duplicate ${range.r1 - range.r0 + 1} rows`) : translator.t('Duplicate row')}
            </button>
          )}
          {canRemove && range && (
            <button type="button" className="vf-sheet-btn vf-sheet-danger" onClick={removeRows}>
              {range.r1 > range.r0 ? translator.t(`Delete ${range.r1 - range.r0 + 1} rows`) : translator.t('Delete row')}
            </button>
          )}
          {!readOnly && (
            <>
              <button type="button" className="vf-sheet-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!history.undo} onClick={() => restore('undo')}>
                ↶
              </button>
              <button type="button" className="vf-sheet-btn" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!history.redo} onClick={() => restore('redo')}>
                ↷
              </button>
            </>
          )}
          {load.button}
          {actionList.filter((a) => !a.selection).map((a) => (
            <button key={a.label} type="button" className="vf-sheet-btn" onClick={() => runAction(a, fullView)}>
              {translator.t(a.label)}
            </button>
          ))}
          {exportFeature.enabled && (
            <button type="button" className="vf-sheet-btn" onClick={exportCsv}>
              {translator.t('Export CSV')}
            </button>
          )}
          {excelFeature.enabled && (
            <button type="button" className="vf-sheet-btn" onClick={() => exportRows('xlsx')}>
              {translator.t('Export Excel')}
            </button>
          )}
          {canImport && (
            <>
              <button type="button" className="vf-sheet-btn" onClick={() => fileInput.current?.click()}>
                {translator.t('Import')}
              </button>
              <input
                ref={fileInput}
                type="file"
                hidden
                aria-label={translator.t('Import file')}
                accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  void pickFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </>
          )}
          {printFeature.enabled && (
            <button type="button" className="vf-sheet-btn" onClick={printView}>
              {translator.t('Print')}
            </button>
          )}
        </div>
        <div className="vf-sheet-status" aria-live="polite">
          {busy ? (
            <span className="vf-sheet-busy">
              <span className="vf-sheet-spinner" aria-hidden="true" />
              {translator.t('Calculating…')}
            </span>
          ) : (
            <>
              {fullView.length === rows.length ? `${rows.length} rows` : `${fullView.length} of ${rows.length} rows`}
              {errorsInSheet > 0 && <span className="vf-sheet-errcount"> · {errorsInSheet} {errorsInSheet === 1 ? 'error' : 'errors'}</span>}
            </>
          )}
        </div>
      </div>
      <FeatureMessage actions={actions} />
      {importing && (
        <importing.Dialog
          file={importing}
          host={{
            engine, gridPath, columns, rows: rows as Array<Record<string, unknown> | undefined>, rowHeader: ROW_HEADER, cellPath, editable, commit, canRemove, minRows,
            maxAdd: canAdd ? maxRows - rows.length : 0,
            format: formatValue, parse: parseText, notify: setNotice, t: (s) => translator.t(s),
          }}
          onClose={() => {
            setImporting(null);
            focusGrid();
          }}
        />
      )}
      {load.status && <div className="vf-sheet-notice vf-sheet-info">{load.status}</div>}
      {checked.length > 0 && (
        <div className="vf-sheet-bulk" role="toolbar" aria-label={translator.t('Checked rows')}>
          <span className="vf-sheet-bulk-count">
            {checked.length} {translator.t(checked.length === 1 ? 'row checked' : 'rows checked')}
          </span>
          {canRemove && (
            <button type="button" className="vf-sheet-btn vf-sheet-danger" onClick={() => removeIndexes(checked) && setChecked([])}>
              {translator.t('Delete')}
            </button>
          )}
          {canAdd && (duplicateFeature.enabled || duplicateFeature.dynamic) && (
            <button
              type="button"
              className="vf-sheet-btn"
              onClick={() => {
                duplicateIndexes(checked);
                setChecked([]);
              }}
            >
              {translator.t('Duplicate')}
            </button>
          )}
          {exportFeature.enabled && (
            <button type="button" className="vf-sheet-btn" onClick={() => exportRows('csv', fullView.filter((d) => checkedSet.has(d)))}>
              {translator.t('Export CSV')}
            </button>
          )}
          {excelFeature.enabled && (
            <button type="button" className="vf-sheet-btn" onClick={() => exportRows('xlsx', fullView.filter((d) => checkedSet.has(d)))}>
              {translator.t('Export Excel')}
            </button>
          )}
          {actionList.filter((a) => a.selection).map((a) => (
            <button key={a.label} type="button" className="vf-sheet-btn" onClick={() => runAction(a, fullView.filter((d) => checkedSet.has(d)))}>
              {translator.t(a.label)}
            </button>
          ))}
          <button type="button" className="vf-sheet-linkbtn" onClick={() => setChecked([])}>
            {translator.t('Clear')}
          </button>
        </div>
      )}
      {groupCol && groupList && (
        <div className="vf-sheet-chips" role="group" aria-label={translator.t('Grouping')}>
          <span className="vf-sheet-chip">
            {translator.t('Grouped by')} {translator.t(groupCol.label)} · {groupList.length} {translator.t(groupList.length === 1 ? 'group' : 'groups')}
            <button type="button" className="vf-sheet-chip-x" aria-label={translator.t('Stop grouping')} onClick={() => setViewState((v) => ({ ...v, groupBy: null, collapsed: [] }))}>
              ×
            </button>
          </span>
          <button type="button" className="vf-sheet-linkbtn" onClick={() => setViewState((v) => ({ ...v, collapsed: [] }))}>
            {translator.t('Expand all')}
          </button>
          <button type="button" className="vf-sheet-linkbtn" onClick={() => setViewState((v) => ({ ...v, collapsed: groupList.map((g) => g.key) }))}>
            {translator.t('Collapse all')}
          </button>
        </div>
      )}
      {filterFeature.enabled && <FilterChips columns={columns} filter={filter} onChange={setFilter} t={translator.t} />}
      {panel === 'filters' && (
        <Popover anchor={filtersBtn} label={translator.t('Filters')} onClose={() => setPanel(null)} width={640}>
          <FilterPanel columns={columns} filter={filter} onChange={setFilter} t={translator.t} />
        </Popover>
      )}
      {panel === 'columns' && (
        <Popover anchor={columnsBtn} label={translator.t('Columns')} onClose={() => setPanel(null)} width={260}>
          <ColumnsPanel all={arrange(allColumns, viewState.order, [])} hidden={viewState.hidden} onChange={(hidden) => setViewState((v) => ({ ...v, hidden }))} t={translator.t} />
        </Popover>
      )}
      {panel && typeof panel === 'object' && (() => {
        const i = columns.findIndex((c) => c.key === panel.menu);
        const c = columns[i];
        if (!c) return null;
        return (
          <Popover anchor={menuAnchor} role="menu" label={`${c.label} ${translator.t('column menu')}`} onClose={() => setPanel(null)} width={220}>
            <ColumnMenu
              col={c}
              index={i}
              count={columns.length}
              sorts={sorts}
              pinned={pinned}
              aggregate={aggregateOf(c)}
              can={{ sort: sortFeature.enabled, filter: filterFeature.enabled, hide: hideFeature.enabled, reorder: moveFeature.enabled, pin: pinFeature.enabled, totals: totalsFeature.enabled }}
              t={translator.t}
              onSort={(dir) => setSortDir(c, dir)}
              onFilter={() => {
                setFilter({ ...filter, items: [...filter.items, newCondition(c)] });
                setTimeout(() => setPanel('filters'), 0);
              }}
              onHide={() => setViewState((v) => ({ ...v, hidden: [...v.hidden, c.key] }))}
              onMove={(d) => moveColumn(c, d)}
              onPin={(n) => setViewState((v) => ({ ...v, pinned: n }))}
              onAggregate={(a) => setViewState((v) => ({ ...v, aggregates: { ...v.aggregates, [c.key]: a } }))}
              {...(groupFeature.enabled
                ? {
                    group: {
                      active: groupCol?.key === c.key,
                      onGroup: () => setViewState((v) => ({ ...v, groupBy: c.key, collapsed: [] })),
                      onUngroup: () => setViewState((v) => ({ ...v, groupBy: null, collapsed: [] })),
                    },
                  }
                : {})}
              onClose={() => setPanel(null)}
            />
          </Popover>
        );
      })()}
      {(notice ?? syncInfo) && (
        <div className={notice ? 'vf-sheet-notice' : 'vf-sheet-notice vf-sheet-info'} role="status">
          {notice ?? syncInfo}
        </div>
      )}
      <div
        ref={scroller}
        className="vf-sheet-scroll"
        style={{ height }}
        role="grid"
        aria-label={label || schema.key}
        aria-rowcount={view.length + 1}
        aria-colcount={columns.length}
        aria-readonly={readOnly || undefined}
        aria-busy={busy || undefined}
        aria-multiselectable="true"
        aria-activedescendant={activeId}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft })}
        onPointerDown={onPointerDown}
        onPointerOver={onPointerOver}
        onPointerUp={endDrag}
        onDoubleClick={(e) => {
          const hit = cellFromEvent(e);
          if (hit) startEdit(hit.row, hit.col, null, 'edit');
        }}
        onCopy={(e) => {
          if (editing || !range) return;
          e.preventDefault();
          e.clipboardData.setData('text/plain', copyText(range));
        }}
        onCut={(e) => {
          if (editing || !range) return;
          e.preventDefault();
          e.clipboardData.setData('text/plain', copyText(range));
          clearRange();
        }}
        onPaste={(e) => {
          if (editing) return;
          e.preventDefault();
          paste(e.clipboardData.getData('text/plain'));
        }}
      >
        <div className="vf-sheet-canvas" style={{ width: lefts.total, height: headerH + view.length * rowHeight + (totals ? rowHeight : 0) }}>
          {groups && (
            <div className="vf-sheet-groupband" aria-hidden="true" style={{ width: lefts.total, height: GROUP_BAND }}>
              <div className="vf-sheet-gutter vf-sheet-corner" style={{ width: gutterW }} />
              {groupSegments(columns, groups).map((g) => (
                <div
                  key={g.start}
                  className={`vf-sheet-group${g.label ? '' : ' vf-sheet-group-none'}${g.start < pinned ? ' vf-sheet-pinned' : ''}`}
                  style={{ width: columns.slice(g.start, g.end).reduce((w, c) => w + c.width, 0), ...(g.start < pinned ? { left: offsets[g.start] } : {}) }}
                >
                  {g.label ? translator.t(g.label) : ''}
                </div>
              ))}
            </div>
          )}
          <div className="vf-sheet-head" role="row" aria-rowindex={1} style={{ width: lefts.total, height: HEADER, ...(groups ? { top: GROUP_BAND } : {}) }}>
            <div className="vf-sheet-gutter vf-sheet-corner" style={{ width: gutterW }}>
              {checkFeature.enabled && (
                <input
                  type="checkbox"
                  className="vf-sheet-check"
                  aria-label={translator.t('Check all rows')}
                  checked={fullView.length > 0 && fullView.every((d) => checkedSet.has(d))}
                  ref={(el) => {
                    if (el) el.indeterminate = checked.length > 0 && !fullView.every((d) => checkedSet.has(d));
                  }}
                  onChange={(e) => setChecked(e.target.checked ? [...fullView] : [])}
                />
              )}
            </div>
            {columns.map((c, i) => (
              <div
                key={c.key}
                role="columnheader"
                aria-colindex={i + 1}
                aria-sort={sorts[0]?.key === c.key ? (sorts[0].dir === 'asc' ? 'ascending' : 'descending') : undefined}
                className={`vf-sheet-th${i < pinned ? ' vf-sheet-pinned' : ''}${c.align === 'right' ? ' vf-sheet-right' : ''}`}
                style={{ width: c.width, ...(i < pinned ? { left: offsets[i] } : {}) }}
              >
                <button
                  type="button"
                  className="vf-sheet-sort"
                  disabled={!sortFeature.enabled}
                  onClick={(e) => toggleSort(c, e.shiftKey)}
                  title={sortFeature.enabled ? translator.t('Sort (Shift+click adds a sort level)') : undefined}
                >
                  <span className="vf-sheet-thlabel">{translator.t(c.label)}</span>
                  {(c.schema.validate as { required?: boolean } | undefined)?.required && <span className="vf-required-mark"> *</span>}
                  {(() => {
                    const k = sorts.findIndex((x) => x.key === c.key);
                    if (k < 0) return null;
                    return (
                      <span className="vf-sheet-sortmark" aria-hidden="true">
                        {sorts[k]!.dir === 'asc' ? '▲' : '▼'}
                        {sorts.length > 1 && <sub>{k + 1}</sub>}
                      </span>
                    );
                  })()}
                  {filter.items.some((it) => it.key === c.key) && filtering && <span className="vf-sheet-filtermark" aria-label={translator.t('filtered')} />}
                </button>
                {menuFeature.enabled && (
                  <button
                    type="button"
                    className="vf-sheet-colmenu"
                    aria-label={`${c.label} ${translator.t('column menu')}`}
                    aria-haspopup="menu"
                    aria-expanded={!!panel && typeof panel === 'object' && panel.menu === c.key}
                    onClick={(e) => {
                      menuAnchor.current = e.currentTarget;
                      setPanel(panel && typeof panel === 'object' && panel.menu === c.key ? null : { menu: c.key });
                    }}
                  >
                    ⋮
                  </button>
                )}
                {resizeFeature.enabled && <span className="vf-sheet-resize" onPointerDown={(e) => startResize(e, c)} aria-hidden="true" />}
              </div>
            ))}
          </div>
          {visibleRows.map((r) => {
            const d = view[r]!;
            if (d < -1) {
              const g = groupList?.[-d - 2];
              if (!g) return null;
              return (
                <GroupRow
                  key={`g-${g.key}`}
                  viewRow={r}
                  top={headerH + r * rowHeight}
                  height={rowHeight}
                  gutterW={gutterW}
                  label={`${translator.t(groupCol!.label)}: ${g.key || translator.t('(empty)')}`}
                  count={g.rows.length}
                  expanded={!viewState.collapsed.includes(g.key)}
                  columns={columns}
                  offsets={offsets}
                  subtotals={columns.map((c) => (c.editor === 'number' && totalsFeature.enabled ? aggregate(aggregateOf(c), g.rows, rows, c.key) : null))}
                  aggregateOf={aggregateOf}
                  selected={!!range && r >= range.r0 && r <= range.r1}
                  onToggle={() => toggleGroup(d)}
                />
              );
            }
            const inSel = range && r >= range.r0 && r <= range.r1 ? `${range.c0}:${range.c1}` : '';
            const active = sel && sel.focus.row === r ? sel.focus.col : -1;
            const filling = range && fillTo !== null && r > range.r1 && r <= fillTo ? `${range.c0}:${range.c1}` : '';
            const handle = !readOnly && !editing && range && r === range.r1 ? range.c1 : -1;
            return (
              <SheetRow
                key={d}
                nodeId={node.id}
                viewRow={r}
                dataRow={d}
                top={headerH + r * rowHeight}
                height={rowHeight}
                row={rows[d]}
                cells={columns.map((c) => fieldAt(d, c))}
                columns={columns}
                offsets={offsets}
                inSel={inSel}
                active={active}
                filling={filling}
                handle={handle}
                readOnly={readOnly}
                cellViews={columns.map((c) => registry.get(c.schema.type)?.cell?.render)}
                cellNode={(c) => engine.getNode(cellPath(d, c))}
                onToggle={(col) => startEdit(r, col, null, 'edit')}
                gutterW={gutterW}
                checked={checkFeature.enabled ? checkedSet.has(d) : undefined}
                onCheck={toggleChecked}
                onDetails={detailsFeature.enabled ? (row) => openDetails(row) : undefined}
              />
            );
          })}
          {totals && (
            // A spacer (not a margin) puts the row below the data: sticky may move a box but not its margins.
            <div className="vf-sheet-spacer" style={{ height: view.length * rowHeight }} aria-hidden="true" />
          )}
          {totals && (
            <div className="vf-sheet-totals" role="row" style={{ width: lefts.total, height: rowHeight }}>
              <div className="vf-sheet-gutter" style={{ width: gutterW }}>
                Σ
              </div>
              {columns.map((c, i) => (
                <div key={c.key} role="gridcell" className={`vf-sheet-td vf-sheet-right${i < pinned ? ' vf-sheet-pinned' : ''}`} style={{ width: c.width, ...(i < pinned ? { left: offsets[i] } : {}) }}>
                  {totals[i] === null ? '' : aggregateOf(c) === 'count' ? String(totals[i]) : formatValue(totals[i], { ...c, schema: { ...c.schema, requireDecimal: true, decimalLimit: c.schema.decimalLimit ?? 2, delimiter: true } })}
                </div>
              ))}
            </div>
          )}
          {editing && (
            <CellEditor
              key={`${editing.row}:${editing.col}`}
              editing={editing}
              column={columns[editing.col]!}
              top={headerH + editing.row * rowHeight}
              left={editing.col < pinned ? scroll.left + offsets[editing.col]! : lefts.at[editing.col]!}
              height={rowHeight}
              options={editOpts}
              onDraft={(draft) => setEditing((ed) => (ed ? { ...ed, draft } : ed))}
              onFinish={finishEdit}
            />
          )}
        </div>
        {view.length === 0 && (
          <div className="vf-sheet-empty">
            {rows.length ? translator.t('No rows match the search or filters.') : translator.t('No rows yet.')}
            {rows.length > 0 && (filtering || query.trim()) && (
              <button
                type="button"
                className="vf-sheet-linkbtn"
                onClick={() => {
                  setQuery('');
                  setFilter(EMPTY_FILTER);
                }}
              >
                {translator.t('Clear search and filters')}
              </button>
            )}
          </div>
        )}
      </div>
      {pagingFeature.enabled && pageCount > 1 && (
        <nav className="vf-sheet-pager" aria-label={translator.t('Pages')}>
          <button type="button" className="vf-sheet-btn" aria-label={translator.t('First page')} disabled={page === 0} onClick={() => setPage(0)}>
            «
          </button>
          <button type="button" className="vf-sheet-btn" aria-label={translator.t('Previous page')} disabled={page === 0} onClick={() => setPage(page - 1)}>
            ‹
          </button>
          <span className="vf-sheet-muted">
            {translator.t('Page')} {page + 1} {translator.t('of')} {pageCount}
          </span>
          <button type="button" className="vf-sheet-btn" aria-label={translator.t('Next page')} disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>
            ›
          </button>
          <button type="button" className="vf-sheet-btn" aria-label={translator.t('Last page')} disabled={page >= pageCount - 1} onClick={() => setPage(pageCount - 1)}>
            »
          </button>
        </nav>
      )}
      {detailsRow !== null && detailsRow < rows.length && (
        <RowDetails
          title={`${translator.t(String(schema.label ?? ''))} — ${translator.t('row')} ${detailsRow + 1}`}
          nodes={allColumns.map((c) => engine.getNode(cellPath(detailsRow, c))).filter((n): n is Node => !!n)}
          canPrev={fullView.indexOf(detailsRow) > 0}
          canNext={fullView.indexOf(detailsRow) >= 0 && fullView.indexOf(detailsRow) < fullView.length - 1}
          onPrev={() => setDetailsRow(fullView[fullView.indexOf(detailsRow) - 1] ?? detailsRow)}
          onNext={() => setDetailsRow(fullView[fullView.indexOf(detailsRow) + 1] ?? detailsRow)}
          onClose={closeDetails}
          t={translator.t}
        />
      )}
      {popover && popNode && popCol && (
        <div className="vf-sheet-popover" role="dialog" aria-label={`Edit ${popCol.label}, row ${popover.row + 1}`} onKeyDown={(e) => {
            if (e.key === 'Escape') closePopover();
          }}>
          {PopEdit ? (
            <PopEdit
              value={engine.getValue(popNode.pathStr)}
              schema={popNode.schema}
              commit={(v) => {
                engine.setValue(popNode.pathStr, v, { userEdit: true });
                closePopover();
              }}
              cancel={closePopover}
            />
          ) : (
            <RowContext.Provider value={popNode}>
              <CellContext.Provider value={false}>
                <NodeView node={popNode} />
              </CellContext.Provider>
            </RowContext.Provider>
          )}
          <div className="vf-sheet-popover-actions">
            <button
              type="button"
              className="vf-sheet-btn vf-sheet-primary"
              onClick={closePopover}
            >
              {translator.t('Done')}
            </button>
          </div>
        </div>
      )}
      {state.errors.length > 0 && state.dirty && <div className="vf-errors">{state.errors[0]?.message}</div>}
    </div>
  );
}

/** Options for an inline select editor: static, or a "custom" dataSrc evaluated for this row. */
function selectOptions(engine: FormEngine, cell: Node | undefined, col: SheetColumn): Array<{ label: string; value: unknown }> | undefined {
  if (col.editor !== 'select') return undefined;
  if (col.options) return col.options;
  const custom = (col.schema.data as { custom?: string } | undefined)?.custom;
  if (custom && cell) {
    const values = engine.evaluate(custom, cell.id, 'values', { values: [] });
    return optionsFromItems(Array.isArray(values) ? values : [], col.schema);
  }
  return [];
}

// ---------------------------------------------------------------- one row

interface SheetRowProps {
  nodeId: string;
  viewRow: number;
  dataRow: number;
  top: number;
  height: number;
  row: Record<string, unknown> | undefined;
  cells: Array<FieldState | undefined>;
  columns: SheetColumn[];
  offsets: number[];
  /** "c0:c1" when this row is inside the selection. */
  inSel: string;
  active: number;
  filling: string;
  handle: number;
  readOnly: boolean;
  cellViews: Array<CellRender | undefined>;
  cellNode: (col: SheetColumn) => Node | undefined;
  onToggle: (col: number) => void;
  gutterW: number;
  /** undefined: no checkbox column. */
  checked: boolean | undefined;
  onCheck: (dataRow: number) => void;
  onDetails: ((dataRow: number) => void) | undefined;
}

const sameRow = (a: SheetRowProps, b: SheetRowProps) =>
  a.row === b.row &&
  a.viewRow === b.viewRow &&
  a.dataRow === b.dataRow &&
  a.top === b.top &&
  a.inSel === b.inSel &&
  a.active === b.active &&
  a.filling === b.filling &&
  a.handle === b.handle &&
  a.readOnly === b.readOnly &&
  a.columns === b.columns &&
  a.offsets === b.offsets &&
  a.gutterW === b.gutterW &&
  a.checked === b.checked &&
  !!a.onDetails === !!b.onDetails &&
  a.cells.length === b.cells.length &&
  a.cells.every((c, i) => c === b.cells[i]);

const SheetRow = memo(function SheetRow(p: SheetRowProps) {
  const [c0, c1] = p.inSel ? p.inSel.split(':').map(Number) : [-1, -2];
  const [f0, f1] = p.filling ? p.filling.split(':').map(Number) : [-1, -2];
  const rowInvalid = p.cells.some((c) => c && c.dirty && c.errors.length > 0);
  return (
    <div className={`vf-sheet-tr${p.viewRow % 2 ? ' vf-sheet-odd' : ''}`} role="row" aria-rowindex={p.viewRow + 2} style={{ transform: `translateY(${p.top}px)`, height: p.height }}>
      <div className={`vf-sheet-gutter${rowInvalid ? ' vf-sheet-gutter-invalid' : ''}${p.inSel ? ' vf-sheet-gutter-sel' : ''}`} style={{ width: p.gutterW }} role="rowheader" data-cell="" data-r={p.viewRow} data-c={0}>
        {p.checked !== undefined && (
          <input type="checkbox" className="vf-sheet-check" aria-label={`Check row ${p.dataRow + 1}`} checked={p.checked} onChange={() => p.onCheck(p.dataRow)} />
        )}
        {p.onDetails && (
          <button type="button" className="vf-sheet-detailsbtn" aria-label={`Details of row ${p.dataRow + 1}`} title="Details" onClick={() => p.onDetails!(p.dataRow)}>
            ⤢
          </button>
        )}
        <span className="vf-sheet-rownum">{p.dataRow + 1}</span>
      </div>
      {p.columns.map((col, i) => {
        const f = p.cells[i];
        const value = getIn(p.row, col.key);
        const hidden = f ? !f.visible : false;
        const disabled = p.readOnly || !f || f.disabled;
        const error = f && f.dirty && f.errors.length ? f.errors[0]!.message : undefined;
        const selected = i >= c0! && i <= c1!;
        const cls = [
          'vf-sheet-td',
          col.align === 'right' ? 'vf-sheet-right' : col.align === 'center' ? 'vf-sheet-center' : '',
          p.offsets[i]! >= 0 ? 'vf-sheet-pinned' : '',
          selected ? 'vf-sheet-sel' : '',
          p.active === i ? 'vf-sheet-active' : '',
          disabled ? 'vf-sheet-locked' : '',
          error ? 'vf-sheet-invalid' : '',
          i >= f0! && i <= f1! ? 'vf-sheet-filling' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const Render = p.cellViews[i];
        const cellNode = Render ? p.cellNode(col) : undefined;
        return (
          <div
            key={col.key}
            id={`${p.nodeId}-cell-${p.viewRow}-${i}`}
            role="gridcell"
            aria-colindex={i + 1}
            aria-selected={selected || undefined}
            aria-readonly={disabled || undefined}
            aria-invalid={error ? true : undefined}
            title={error}
            className={cls}
            data-cell=""
            data-r={p.viewRow}
            data-c={i}
            style={{ width: col.width, ...(p.offsets[i]! >= 0 ? { left: p.offsets[i] } : {}) }}
          >
            {hidden ? null : Render && cellNode ? (
              <Render value={value} node={cellNode} />
            ) : col.editor === 'checkbox' ? (
              <input type="checkbox" tabIndex={-1} aria-label={col.label} checked={!!value} disabled={disabled} onChange={() => p.onToggle(i)} />
            ) : (
              <span className="vf-sheet-text">{formatValue(value, col)}</span>
            )}
            {p.handle === i && <span className="vf-sheet-fill" aria-hidden="true" />}
          </div>
        );
      })}
    </div>
  );
}, sameRow);

// ---------------------------------------------------------------- the editor overlay

interface CellEditorProps {
  editing: Editing;
  column: SheetColumn;
  top: number;
  left: number;
  height: number;
  options: Array<{ label: string; value: unknown }> | undefined;
  onDraft: (draft: string) => void;
  onFinish: (then?: Move, cancel?: boolean) => boolean;
}

function CellEditor({ editing, column, top, left, height, options, onDraft, onFinish }: CellEditorProps) {
  const style = { top, left, width: column.width, minHeight: height };
  const keys = (e: ReactKeyboardEvent<HTMLElement>) => {
    const multiline = column.editor === 'textarea';
    if (e.key === 'Escape') {
      e.preventDefault();
      onFinish(undefined, true);
    } else if (e.key === 'Enter' && !(multiline && e.altKey)) {
      e.preventDefault();
      onFinish(e.shiftKey ? 'up' : 'down');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      onFinish(e.shiftKey ? 'prev' : 'next');
    } else if (editing.mode === 'enter' && column.editor !== 'select') {
      const m: Record<string, Move> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
      const mv = m[e.key];
      if (mv && !(multiline && (mv === 'left' || mv === 'right'))) {
        e.preventDefault();
        onFinish(mv);
      }
    }
  };
  // Blur commits like Excel; a failed parse keeps the editor open.
  const blur = () => {
    onFinish();
  };
  if (column.editor === 'select') {
    const opts = options ?? [];
    const current = opts.findIndex((o) => o.label === editing.draft || String(o.value) === editing.draft);
    return (
      <select
        className="vf-sheet-editor"
        style={style}
        autoFocus
        aria-label={column.label}
        value={current >= 0 ? String(current) : ''}
        onChange={(e) => onDraft(e.target.value === '' ? '' : (opts[Number(e.target.value)]?.label ?? ''))}
        onKeyDown={keys}
        onBlur={blur}
      >
        <option value="" />
        {opts.map((o, i) => (
          <option key={i} value={String(i)}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  if (column.editor === 'textarea') {
    return <textarea className="vf-sheet-editor vf-sheet-editor-area" style={style} autoFocus aria-label={column.label} value={editing.draft} onChange={(e) => onDraft(e.target.value)} onKeyDown={keys} onBlur={blur} />;
  }
  const type = column.editor === 'date' && editing.mode === 'edit' ? 'date' : column.editor === 'datetime' && editing.mode === 'edit' ? 'datetime-local' : 'text';
  return (
    <input
      className={`vf-sheet-editor${column.align === 'right' ? ' vf-sheet-right' : ''}`}
      style={style}
      autoFocus
      type={type}
      inputMode={column.editor === 'number' ? 'decimal' : undefined}
      aria-label={column.label}
      value={editing.draft}
      onChange={(e) => onDraft(e.target.value)}
      onKeyDown={keys}
      onBlur={blur}
      onFocus={(e) => {
        // Typed-in: caret after the first character. F2 / double click: select all.
        if (editing.mode === 'edit' && type === 'text') e.currentTarget.select();
      }}
    />
  );
}
