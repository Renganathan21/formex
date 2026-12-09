import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { buildTreeRows, filterTree, flattenTree, parentIds, rollup, type RollupKind, type TreeNode } from '@formx/forms-core/grid';
import { getPath, useFormContext, type ComponentRenderProps } from '@formx/forms-react';
import { evaluateScoped, runActions, WHOLE_TEMPLATE, type ActionStep } from '@formx/forms-react/actions';
import { Icon, show, type Format } from '../shared.js';
import { cls, settingsOf, useBound, useRunSteps, useShowIf } from './common.js';

/**
 * Tree grid: rows inside rows (accounts, org charts, bills of materials, categories, folders).
 * Nested data (a children list in each row) or flat data (a parent id per row). Columns show a
 * field or a template; parents can total their children (sum, count, min, max, avg). Search keeps
 * the parents of matches, rows can be clicked (steps) and selected, and the arrow keys move
 * through the tree. Large trees draw only the rows in view.
 */
export interface TreeColumn {
  label?: string;
  /** A field of the row ("amount") or a template ({{ item.qty * item.price }}). */
  value?: string;
  format?: Format;
  currency?: string;
  align?: 'start' | 'end' | 'center';
  width?: number;
  rollup?: RollupKind | '';
}

export interface TreeSettings {
  items?: unknown;
  childrenKey?: string;
  idKey?: string;
  parentKey?: string;
  columns?: TreeColumn[];
  /** Levels open at first (0: only the top rows). */
  openLevels?: number;
  search?: boolean;
  /** The selected row's id goes here (e.g. page.account). */
  selection?: { path?: string };
  onRowClick?: ActionStep[];
  /** Height of the scrolling area (px); large trees only draw the rows in view. */
  height?: number;
}

type Row = Record<string, unknown>;
const ROW_H = 38;

export function TreeGrid({ node, state }: ComponentRenderProps) {
  const s = settingsOf<TreeSettings>(state.schema, 'tree');
  const ctx = useFormContext();
  const { engine } = ctx;
  const raw = useBound(s.items, node.id);
  const selPath = s.selection?.path?.trim();
  const selected = useBound(selPath ? `{{ ${selPath === 'page' || selPath.startsWith('page.') ? selPath : `data.${selPath}`} }}` : undefined, node.id);
  const run = useRunSteps(node.id, state.schema);
  const visible = useShowIf(state.schema, node.id);
  const columns = s.columns?.length ? s.columns : [{ label: 'Name', value: 'name' }];

  // (The React compiler memoises these.)
  const roots = buildTreeRows((Array.isArray(raw) ? raw : []) as Row[], { ...(s.childrenKey ? { childrenKey: s.childrenKey } : {}), ...(s.idKey ? { idKey: s.idKey } : {}), ...(s.parentKey ? { parentKey: s.parentKey } : {}) });
  const [expanded, setExpanded] = useState<ReadonlySet<string> | null>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  // A cell's value: a field path, or a template with the row as `item`.
  const cellOf = (col: TreeColumn, row: Row, depth: number): unknown => {
    const v = col.value ?? '';
    const whole = WHOLE_TEMPLATE.exec(v);
    if (whole) {
      try {
        return evaluateScoped(engine, whole[1]!.trim(), node.id, { item: row, depth });
      } catch {
        return undefined;
      }
    }
    if (v.includes('{{')) return engine.interpolate(v, node.id, { item: row, depth });
    return getPath(row, v);
  };
  const totals = columns.map((c) => (c.rollup ? rollup(roots, (r) => cellOf(c, r as Row, 0), c.rollup) : null));

  // First render: open the first levels.
  const defaultOpen = new Set<string>();
  const walkOpen = (ns: Array<TreeNode<Row>>) => ns.forEach((n) => n.depth < (s.openLevels ?? 1) && n.children.length && (defaultOpen.add(n.id), walkOpen(n.children)));
  walkOpen(roots);
  const open = expanded ?? defaultOpen;

  const q = query.trim().toLowerCase();
  const filtered = q ? filterTree(roots, (r) => columns.some((c) => String(cellOf(c, r as Row, 0) ?? '').toLowerCase().includes(q))) : null;
  const flat = flattenTree(filtered ? filtered.roots : roots, filtered ? filtered.open : open);

  if (!visible) return null;

  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  };
  const allIds = parentIds(roots);
  const allOpen = allIds.size > 0 && [...allIds].every((id) => open.has(id));
  const selectedId = selected === undefined || selected === null ? '' : String(selected);

  const activate = (n: TreeNode<Row>) => {
    if (selPath) void run([{ type: 'set', path: selPath, value: n.id }]);
    if (s.onRowClick?.length) void runFor(n);
  };
  // Row steps see the row as `item`.
  const runFor = (n: TreeNode<Row>) =>
    runActions(s.onRowClick, { engine, nodeId: node.id, scope: { item: n.row, depth: n.depth, id: n.id }, showErrors: ctx.showErrors, emit: ctx.emit, submit: ctx.submit, reset: ctx.reset, navigate: ctx.options.navigate, component: state.schema });

  // Only the rows in view (plus a margin) are drawn for large trees.
  const height = s.height ?? 480;
  const virtual = flat.length > 150;
  const first = virtual ? Math.max(0, Math.floor(scrollTop / ROW_H) - 10) : 0;
  const last = virtual ? Math.min(flat.length, Math.ceil((scrollTop + height) / ROW_H) + 10) : flat.length;
  const rows = flat.slice(first, last);
  const activeId = active && flat.some((r) => r.node.id === active) ? active : flat[0]?.node.id;

  const focusRow = (id: string | undefined) => {
    if (!id) return;
    setActive(id);
    const i = flat.findIndex((r) => r.node.id === id);
    const el = box.current;
    if (el && virtual) {
      const top = i * ROW_H;
      if (top < el.scrollTop) el.scrollTop = top;
      else if (top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H - el.clientHeight + 40;
    }
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape ? CSS.escape(id) : id}"]`)?.focus());
  };

  const onKey = (e: KeyboardEvent, i: number) => {
    const n = flat[i]!.node;
    const go = (j: number) => {
      e.preventDefault();
      focusRow(flat[Math.max(0, Math.min(flat.length - 1, j))]?.node.id);
    };
    switch (e.key) {
      case 'ArrowDown':
        return go(i + 1);
      case 'ArrowUp':
        return go(i - 1);
      case 'Home':
        return go(0);
      case 'End':
        return go(flat.length - 1);
      case 'ArrowRight':
        e.preventDefault();
        if (n.children.length && !open.has(n.id) && !filtered) toggle(n.id);
        else if (n.children.length) focusRow(n.children[0]!.id);
        return;
      case 'ArrowLeft':
        e.preventDefault();
        if (n.children.length && open.has(n.id) && !filtered) toggle(n.id);
        else if (n.parent) focusRow(n.parent.id);
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        activate(n);
        return;
      default:
        return;
    }
  };

  const template = columns.map((c, i) => (c.width ? `${c.width}px` : i === 0 ? 'minmax(220px, 2fr)' : 'minmax(110px, 1fr)')).join(' ');

  return (
    <div className={cls('vp-tree', state.schema.customClass as string)} data-path={node.pathStr} data-key={node.key} style={{ ['--vp-tree-cols' as string]: template } as CSSProperties}>
      <div className="vp-tree-tools">
        {s.search !== false && <input className="vf-input vp-rep-search" type="search" placeholder="Search" aria-label={`Search ${String(state.schema.label ?? 'rows')}`} value={query} onChange={(e) => setQuery(e.target.value)} />}
        {allIds.size > 0 && !q && (
          <button type="button" className="vp-chip" onClick={() => setExpanded(allOpen ? new Set() : allIds)}>
            {allOpen ? 'Collapse all' : 'Expand all'}
          </button>
        )}
        <span className="vp-rep-count">
          {flat.length} {flat.length === 1 ? 'row' : 'rows'} shown
        </span>
      </div>
      <div ref={box} className="vp-tree-scroll" style={virtual ? { maxHeight: height } : undefined} onScroll={virtual ? (e) => setScrollTop(e.currentTarget.scrollTop) : undefined}>
        <div role="treegrid" aria-label={String(state.schema.label ?? 'Tree')} aria-rowcount={flat.length + 1} className="vp-tree-grid">
          <div role="row" className="vp-tree-row vp-tree-head" aria-rowindex={1}>
            {columns.map((c, ci) => (
              <div key={ci} role="columnheader" className={cls('vp-tree-cell', c.align && `vp-align-${c.align}`)}>
                {c.label}
              </div>
            ))}
          </div>
          {virtual && first > 0 && <div style={{ height: first * ROW_H }} aria-hidden="true" />}
          {rows.map(({ node: n, pos, size }, k) => {
            const i = first + k;
            const isOpen = !!(filtered ? filtered.open.has(n.id) : open.has(n.id));
            const isSel = selectedId !== '' && selectedId === n.id;
            return (
              <div
                key={n.id}
                role="row"
                data-row-id={n.id}
                aria-level={n.depth + 1}
                aria-posinset={pos}
                aria-setsize={size}
                aria-rowindex={i + 2}
                aria-expanded={n.children.length ? isOpen : undefined}
                aria-selected={selPath ? isSel : undefined}
                tabIndex={n.id === activeId ? 0 : -1}
                className={cls('vp-tree-row', isSel && 'vp-tree-selected', n.children.length && 'vp-tree-parent', (selPath || s.onRowClick?.length) && 'vp-tree-click')}
                onKeyDown={(e) => onKey(e, i)}
                onFocus={() => setActive(n.id)}
                onClick={() => {
                  setActive(n.id);
                  activate(n);
                }}
              >
                {columns.map((c, ci) => {
                  const total = totals[ci];
                  const v = n.children.length && total ? total.get(n.id) : cellOf(c, n.row, n.depth);
                  return (
                    <div key={ci} role="gridcell" className={cls('vp-tree-cell', c.align && `vp-align-${c.align}`, ci > 0 && c.format && c.format !== 'text' && 'vp-tree-num')} style={ci === 0 ? { paddingInlineStart: 8 + n.depth * 20 } : undefined}>
                      {ci === 0 &&
                        (n.children.length ? (
                          <button
                            type="button"
                            tabIndex={-1}
                            className="vp-tree-twisty"
                            aria-label={isOpen ? 'Collapse' : 'Expand'}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!filtered) toggle(n.id);
                            }}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="m9 6 6 6-6 6" />
                            </svg>
                          </button>
                        ) : (
                          <span className="vp-tree-leaf" aria-hidden="true" />
                        ))}
                      <span className="vp-tree-text">{v === undefined || v === null || v === '' ? (ci === 0 ? '' : '—') : show(v, { format: c.format, currency: c.currency })}</span>
                      {ci === 0 && isSel && <Icon name="check" />}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {virtual && last < flat.length && <div style={{ height: (flat.length - last) * ROW_H }} aria-hidden="true" />}
          {flat.length === 0 && <p className="vp-rep-empty">{q ? 'No matches.' : 'Nothing to show yet.'}</p>}
        </div>
      </div>
    </div>
  );
}
