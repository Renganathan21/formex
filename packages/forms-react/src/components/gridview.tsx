import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { type ComponentSchema, type FilterModel, type Node, type SheetColumn, type SortSpec } from '@formx/forms-core';
import { activeConditions, columnsOf, EMPTY_FILTER, newCondition, viewOrder } from '@formx/forms-core/grid';
import { useFormContext } from '../context.js';
import { useFeature } from '../features.js';
import { ColumnMenu, FilterChips, FilterPanel, Popover } from './gridtools.js';

import { IconArrowUp, IconArrowDown, IconChevronDown } from '../icons.js';
/**
 * View tools for the classic Data Grid / Edit Grid, on by default like the Data Sheet's: quick
 * search, filters (panel, chips, per column from the column menu), sorting by header, and pages
 * (off by default). The view never changes the data or the row order stored.
 *
 * Like the Data Sheet, a sorted / filtered order is kept while cells are edited (rows do not jump
 * under the cursor); it is recomputed when the sort, filters, search or row count change.
 *
 * Large grids stay fast: without pages, the first rows render at once and the rest a chunk per
 * idle moment (so typing is never blocked), and an error in a row not yet shown brings it in.
 */

const valueAt = (row: Record<string, unknown> | undefined, key: string): unknown => {
  let cur: unknown = row;
  for (const k of key.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
};

/** Rows rendered at once; the rest follow a chunk per idle period. */
const FIRST_ROWS = 60;
const CHUNK = 120;
const PAGE_SIZES = [10, 25, 50, 100];

export interface GridView {
  /** Data row indexes in display order (every page). */
  order: number[];
  /** The rows to render now: the current page, or the rows built so far. */
  rows: number[];
  /** True while the view differs from the stored order (sorted, filtered or searched). */
  active: boolean;
  /** The toolbar (search, Filters, chips, "n of m rows"), or null when every tool is off. */
  tools: ReactNode;
  /** Page buttons under the grid, or null. */
  pager: ReactNode;
  /** Header content for a column: a sort button and a column menu when on, the label otherwise. */
  header(col: ComponentSchema, label: string): ReactNode;
  /** aria-sort for a column header. */
  ariaSort(key: string): 'ascending' | 'descending' | undefined;
  columns: SheetColumn[];
  sorts: SortSpec[];
  setSorts(s: SortSpec[]): void;
}

const canDefer = () => typeof IntersectionObserver !== 'undefined';
type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

export function useGridView(node: Node, schema: ComponentSchema, values: Array<Record<string, unknown>>): GridView {
  const { translator, reveal } = useFormContext();
  const t = (s: string) => translator.t(s);
  const sortF = useFeature(node, 'sort');
  const filterF = useFeature(node, 'filter');
  const searchF = useFeature(node, 'search');
  const menuF = useFeature(node, 'columnMenu');
  const pageF = useFeature(node, 'pagination');
  const columns = useMemo(() => columnsOf((schema.components ?? []) as ComponentSchema[]), [schema.components]);
  const [sortState, setSortState] = useState<SortSpec[]>([]);
  const [filterState, setFilterState] = useState<FilterModel>(EMPTY_FILTER);
  const [query, setQueryState] = useState('');
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const filtersBtn = useRef<HTMLButtonElement>(null);
  const menuAnchor = useRef<HTMLElement | null>(null);
  const [page, setPage] = useState(0);
  const [pageSizeState, setPageSize] = useState<number | null>(null);
  // Any change of the view starts again at the first page.
  const setSorts = (s: SortSpec[]) => {
    setSortState(s);
    setPage(0);
  };
  const setFilter = (f: FilterModel) => {
    setFilterState(f);
    setPage(0);
  };
  const setQuery = (q: string) => {
    setQueryState(q);
    setPage(0);
  };

  const sorts = sortF.enabled ? sortState : NONE;
  const filter = filterF.enabled ? filterState : EMPTY_FILTER;
  const q = searchF.enabled ? query : '';
  const conditions = activeConditions(filter, columns);
  const filtering = conditions.length > 0;
  const active = sorts.length > 0 || q.trim() !== '' || filtering;

  const [frozen, setFrozen] = useState<{ order: number[]; len: number; sorts: SortSpec[]; filter: FilterModel; q: string } | null>(null);
  const stale = active && (!frozen || frozen.len !== values.length || frozen.sorts !== sorts || frozen.filter !== filter || frozen.q !== q);
  const recomputed = stale ? viewOrder(values, columns, sorts, q, valueAt, filter) : null;
  if (recomputed) setFrozen({ order: recomputed, len: values.length, sorts, filter, q });
  const count = values.length;
  const natural = useMemo(() => Array.from({ length: count }, (_, i) => i), [count]);
  const order = active ? (recomputed ?? frozen?.order ?? natural) : natural;

  // Pages.
  const paged = pageF.enabled;
  const pageSize = Math.max(1, pageSizeState ?? (Number(pageF.options.pageSize) || 25));
  const pages = Math.max(1, Math.ceil(order.length / pageSize));
  const current = Math.min(page, pages - 1);

  // Without pages: the first rows now, the rest a chunk per idle period.
  const [built, setBuilt] = useState(() => (canDefer() ? FIRST_ROWS : Infinity));
  const growing = !paged && built < order.length;
  useEffect(() => {
    if (!growing) return;
    const w = window as IdleWindow;
    const next = () => setBuilt((b) => b + CHUNK);
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(next, { timeout: 300 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = setTimeout(next, 16);
    return () => clearTimeout(id);
  }, [growing, built]);

  // An error in a row on another page, filtered out or not built yet: show that row.
  const depth = node.rowIndexes.length;
  const view = useRef({ order, paged, pageSize, built });
  useEffect(() => {
    view.current = { order, paged, pageSize, built };
  });
  useEffect(
    () =>
      reveal.add((target) => {
        if (!target.pathStr.startsWith(`${node.pathStr}[`)) return;
        const row = target.rowIndexes[depth];
        if (row === undefined) return;
        const v = view.current;
        let at = v.order.indexOf(row);
        if (at < 0) {
          setQueryState('');
          setFilterState(EMPTY_FILTER);
          at = row;
        }
        if (v.paged) setPage(Math.floor(at / v.pageSize));
        else if (at >= v.built) setBuilt(at + CHUNK);
      }),
    [reveal, node.pathStr, depth],
  );

  // The same array while nothing about the view changes, so the rows can skip rendering.
  const shown = paged ? current * pageSize : 0;
  const upTo = paged ? shown + pageSize : built;
  const rows = useMemo(() => (shown === 0 && upTo >= order.length ? order : order.slice(shown, upTo)), [order, shown, upTo]);

  const toggle = (key: string, additive: boolean) => {
    const cur = sortState.find((x) => x.key === key);
    const dir: SortSpec['dir'] | null = !cur ? 'asc' : cur.dir === 'asc' ? 'desc' : null;
    if (!additive) setSorts(dir ? [{ key, dir }] : []);
    else if (!dir) setSorts(sortState.filter((x) => x.key !== key));
    else setSorts(cur ? sortState.map((x) => (x.key === key ? { ...x, dir } : x)) : [...sortState, { key, dir }]);
  };

  const anyTool = searchF.enabled || filterF.enabled;
  const menuCol = menu ? columns.find((c) => c.key === menu) : undefined;
  const tools = anyTool ? (
    <div className="vf-gridtools">
      {searchF.enabled && <input className="vf-sheet-search" type="search" placeholder={t('Search')} aria-label={`${t('Search')} ${String(schema.label ?? schema.key)}`} value={query} onChange={(e) => setQuery(e.target.value)} />}
      {filterF.enabled && (
        <button ref={filtersBtn} type="button" className={`vf-sheet-btn${filtering ? ' vf-sheet-btn-on' : ''}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
          {t('Filters')}
          {filtering && <span className="vf-sheet-badge">{conditions.length}</span>}
        </button>
      )}
      {active && (
        <span className="vf-sheet-muted" aria-live="polite">
          {order.length === values.length ? `${values.length} ${t('rows')}` : `${order.length} ${t('of')} ${values.length} ${t('rows')}`}
        </span>
      )}
      {filterF.enabled && <FilterChips columns={columns} filter={filter} onChange={setFilter} t={t} />}
      {open && (
        <Popover anchor={filtersBtn} label={t('Filters')} onClose={() => setOpen(false)} width={640}>
          <FilterPanel columns={columns} filter={filter} onChange={setFilter} t={t} />
        </Popover>
      )}
      {menuCol && (
        <Popover anchor={menuAnchor} label={`${t(menuCol.label)} ${t('column menu')}`} role="menu" onClose={() => setMenu(null)} width={220}>
          <ColumnMenu
            col={menuCol}
            index={columns.indexOf(menuCol)}
            count={columns.length}
            sorts={sorts}
            pinned={0}
            aggregate={undefined}
            can={{ sort: sortF.enabled, filter: filterF.enabled, hide: false, reorder: false, pin: false, totals: false }}
            t={t}
            onSort={(dir) => setSorts(dir ? [{ key: menuCol.key, dir }] : sorts.filter((s) => s.key !== menuCol.key))}
            onFilter={() => {
              // A condition for this column (an unfinished one is reused), then the panel.
              if (!filter.items.some((it) => it.key === menuCol.key)) setFilter({ ...filter, items: [...filter.items, newCondition(menuCol)] });
              setOpen(true);
            }}
            onHide={noop}
            onMove={noop}
            onPin={noop}
            onAggregate={noop}
            onClose={() => setMenu(null)}
          />
        </Popover>
      )}
    </div>
  ) : null;

  const pager =
    paged && order.length > Math.min(pageSize, PAGE_SIZES[0]!) ? (
      <nav className="vf-gridtools vf-pager" aria-label={`${t('Pages of')} ${String(schema.label ?? schema.key)}`}>
        <span className="vf-sheet-muted">
          {order.length ? `${current * pageSize + 1}–${Math.min(order.length, (current + 1) * pageSize)} ${t('of')} ${order.length}` : `0 ${t('rows')}`}
        </span>
        <button type="button" className="vf-sheet-btn" aria-label={t('Previous page')} disabled={current === 0} onClick={() => setPage(current - 1)}>
          ‹
        </button>
        <span className="vf-sheet-muted">
          {t('Page')} {current + 1} / {pages}
        </span>
        <button type="button" className="vf-sheet-btn" aria-label={t('Next page')} disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
          ›
        </button>
        <label className="vf-sheet-muted">
          {t('Rows per page')}{' '}
          <select
            className="vf-sheet-input"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(0);
            }}
          >
            {[...new Set([...PAGE_SIZES, pageSize])].sort((a, b) => a - b).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </nav>
    ) : null;

  const withMenu = menuF.enabled && (sortF.enabled || filterF.enabled);
  const header = (col: ComponentSchema, label: string): ReactNode => {
    const k = sorts.findIndex((x) => x.key === col.key);
    const filtered = conditions.some((c) => c.col.key === col.key);
    const title = sortF.enabled ? (
      <button type="button" className="vf-grid-sort" onClick={(e) => toggle(col.key, e.shiftKey)} title={t('Sort (Shift+click adds a sort level)')}>
        {label}
        {k >= 0 && (
          <span className="vf-sheet-sortmark" aria-hidden="true">
            {sorts[k]!.dir === 'asc' ? <IconArrowUp /> : <IconArrowDown />}
            {sorts.length > 1 && <sub>{k + 1}</sub>}
          </span>
        )}
      </button>
    ) : (
      label
    );
    if (!withMenu || !columns.some((c) => c.key === col.key)) return title;
    return (
      <span className="vf-grid-head">
        {title}
        {filtered && <span className="vf-grid-filtered" title={t('Filtered')} aria-label={t('Filtered')} />}
        <button
          type="button"
          className={`vf-grid-colmenu${menu === col.key ? ' vf-grid-colmenu-open' : ''}`}
          aria-label={`${label} ${t('column menu')}`}
          aria-haspopup="menu"
          aria-expanded={menu === col.key}
          onClick={(e) => {
            menuAnchor.current = e.currentTarget;
            setMenu(menu === col.key ? null : col.key);
          }}
        >
          <IconChevronDown />
        </button>
      </span>
    );
  };
  const ariaSort = (key: string) => (sorts[0]?.key === key ? (sorts[0].dir === 'asc' ? 'ascending' : 'descending') : undefined);
  return { order, rows, active, tools, pager, header, ariaSort, columns, sorts, setSorts };
}

const NONE: SortSpec[] = [];
const noop = () => undefined;
