import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useContext } from 'react';
import { cloneJson, createFormEngine, type ComponentSchema, type FormEngine, type Node, type PathSegment } from '@formx/forms-core';
import { CellContext, FormContext, RowContext, useFormContext, type FormContextValue } from '../context.js';
import { useFormMode } from '../hooks.js';
import { useFeature, useFeatureAction, useFollowAllChanges } from '../features.js';
import { useGridView } from './gridview.js';
import { useLoadRows } from '../loadRows.js';
import type { ComponentRenderProps } from '../registry.js';
import { Children, NodeView, useText } from '../render.js';

import { IconClose, IconCopy, IconArrowUp, IconArrowDown, IconChevronRight } from '../icons.js';
import { FeatureMessage } from './feature-message.js';
import { Popover } from './gridtools.js';
import { TABLE_CSS } from './table-styles.js';
import { BuilderContext } from '../builder.js';
import { HoistedStyle } from '../react-compat.js';

/** Children of an array node grouped by their row index. */
function rowsOf(children: Node[], count: number): Node[][] {
  const rows: Node[][] = Array.from({ length: count }, () => []);
  for (const c of children) rows[c.rowIndexes[0] ?? 0]?.push(c);
  return rows;
}

/** A column shown under its row (formx.detail) instead of as a column: a nested table, notes… */
const isDetail = (c: ComponentSchema) => !!(c.formx as { detail?: unknown } | undefined)?.detail;

/** Row actions, one stable object for every row (rows re-render only when their own props change). */
interface RowApi {
  toggle(i: number): void;
  duplicate(i: number): void;
  move(i: number, delta: -1 | 1): void;
  remove(i: number): void;
}

interface GridRowProps {
  i: number;
  cells: Node[];
  columns: ComponentSchema[];
  details: ComponentSchema[];
  open: boolean;
  removable: boolean;
  copyable: boolean;
  reorder: boolean;
  last: boolean;
  /** The row-actions column is shown (some row may have actions). */
  actionsCol: boolean;
  api: RowApi;
}

/**
 * One Data Grid row (and its details row). Memoised: typing in a cell re-renders that cell only
 * (NodeView follows its own state); the grid re-rendering skips every row whose props are equal.
 */
const GridRow = memo(function GridRow({ i, cells, columns, details, open, removable, copyable, reorder, last, actionsCol, api }: GridRowProps) {
  const { translator } = useFormContext();
  const cell = (col: ComponentSchema) => cells.find((n) => n.schema === col);
  const colCount = columns.length + 1 + (actionsCol ? 1 : 0);
  return (
    <>
      <tr className={open ? 'vf-row-open' : undefined}>
        {details.length > 0 && (
          <td className="vf-row-toggle">
            <button type="button" className="vf-expander" aria-expanded={open} aria-label={`${open ? translator.t('Hide details of row') : translator.t('Show details of row')} ${i + 1}`} onClick={() => api.toggle(i)}>
              <IconChevronRight />
            </button>
          </td>
        )}
        {columns.map((col) => {
          const cellNode = cell(col);
          return (
            <td key={col.key}>
              {cellNode && (
                <CellContext.Provider value={true}>
                  <RowContext.Provider value={cellNode}>
                    <NodeView node={cellNode} />
                  </RowContext.Provider>
                </CellContext.Provider>
              )}
            </td>
          );
        })}
        {actionsCol && (
          <td className="vf-row-actions">
            {copyable && (
              <button type="button" className="vf-btn vf-btn-copy" aria-label={`Duplicate row ${i + 1}`} title={translator.t('Duplicate row')} onClick={() => api.duplicate(i)}>
                <IconCopy />
              </button>
            )}
            {reorder && (
              <>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => api.move(i, -1)}>
                  <IconArrowUp />
                </button>
                <button type="button" aria-label="Move down" disabled={last} onClick={() => api.move(i, 1)}>
                  <IconArrowDown />
                </button>
              </>
            )}
            {removable && (
              <button type="button" className="vf-btn vf-btn-remove" aria-label={`Remove row ${i + 1}`} onClick={() => api.remove(i)}>
                <IconClose />
              </button>
            )}
          </td>
        )}
      </tr>
      {open && details.length > 0 && (
        <tr className="vf-row-detail">
          <td colSpan={colCount}>
            <div className="vf-row-detail-body">
              {details.map((d) => {
                const dn = cell(d);
                return dn ? (
                  <RowContext.Provider key={d.key} value={dn}>
                    <NodeView node={dn} />
                  </RowContext.Provider>
                ) : null;
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  );
});

interface GridBodyProps {
  /** Data row indexes to render, in display order. */
  shown: number[];
  rows: Node[][];
  columns: ComponentSchema[];
  details: ComponentSchema[];
  open: ReadonlySet<number>;
  count: number;
  canRemoveAny: boolean;
  canDuplicateAny: boolean;
  canReorder: boolean;
  actionsCol: boolean;
  /** Set when a remove / duplicate rule reads data: the body then follows value changes. */
  rules: { remove: boolean; duplicate: boolean; values: unknown } | null;
  engine: FormEngine;
  nodeId: string;
  api: RowApi;
}

/**
 * The rows. Memoised as a whole: a value typed into a cell changes the grid's value (the grid
 * re-renders) but none of these props, so not one row element is rebuilt.
 */
const GridBody = memo(function GridBody({ shown, rows, columns, details, open, count, canRemoveAny, canDuplicateAny, canReorder, actionsCol, rules, engine, nodeId, api }: GridBodyProps) {
  return shown.map((i) => (
    <GridRow
      key={i}
      i={i}
      cells={rows[i] ?? NO_CELLS}
      columns={columns}
      details={details}
      open={open.has(i)}
      // A rule runs in the row's context (row.status, rowIndex).
      removable={canRemoveAny && (!rules?.remove || engine.feature(nodeId, 'remove', { rowIndex: i })?.enabled !== false)}
      copyable={canDuplicateAny && (!rules?.duplicate || engine.feature(nodeId, 'duplicate', { rowIndex: i })?.enabled !== false)}
      reorder={canReorder}
      last={i === count - 1}
      actionsCol={actionsCol}
      api={api}
    />
  ));
});

export function DataGrid({ node, state, bare }: ComponentRenderProps & { bare?: boolean }) {
  const { engine, translator, reveal } = useFormContext();
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  const label = useText(schema.label, node);
  const count = Array.isArray(state.value) ? state.value.length : 0;
  // Stable while only values change, so rows keep their props.
  const rows = useMemo(() => rowsOf(node.children, count), [node.children, count]);
  const columns = useMemo(() => ((schema.components ?? []) as ComponentSchema[]).filter((c) => !isDetail(c)), [schema.components]);
  const details = useMemo(() => ((schema.components ?? []) as ComponentSchema[]).filter(isDetail), [schema.components]);
  // Row details: which rows are open. An error inside a closed row opens it (error bar, submit).
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  const depth = node.rowIndexes.length;
  useEffect(() => {
    if (!details.length) return;
    return reveal.add((target) => {
      if (!target.pathStr.startsWith(`${node.pathStr}[`)) return;
      const row = target.rowIndexes[depth];
      if (row !== undefined) setOpen((s) => (s.has(row) ? s : new Set(s).add(row)));
    });
  }, [reveal, node.pathStr, depth, details.length]);
  const allOpen = count > 0 && open.size >= count;
  // Features (add / remove / reorder): Form.io properties, then app / form / component settings.
  const add = useFeature(node, 'add');
  const remove = useFeature(node, 'remove');
  const reorder = useFeature(node, 'reorder');
  const duplicate = useFeature(node, 'duplicate');
  // A per-row rule (remove / duplicate) may read data outside the grid: follow every change.
  useFollowAllChanges(remove.dynamic || duplicate.dynamic);
  const actions = useFeatureAction(node);
  const max = Number(add.options.max) || Infinity;
  const min = Number(remove.options.min) || 0;
  const canAdd = !readOnly && add.enabled && count < max;
  const canRemoveAny = !readOnly && (remove.enabled || remove.dynamic) && count > min;
  const values = (Array.isArray(state.value) ? state.value : []) as Array<Record<string, unknown>>;
  // Search / filters / sort / pages (features); rows keep their data index.
  const view = useGridView(node, schema, values);
  const load = useLoadRows(node);
  const canReorder = !readOnly && reorder.enabled && !view.active;
  const canDuplicateAny = !readOnly && (duplicate.enabled || duplicate.dynamic) && count < max;
  const actionsCol = canRemoveAny || canReorder || canDuplicateAny;
  const position = String(add.options.position ?? 'bottom');

  // Row actions read the latest render's values through a ref; the object handed to rows never changes.
  const latest = useRef({ values, actions, engine, path: node.pathStr });
  useLayoutEffect(() => {
    latest.current = { values, actions, engine, path: node.pathStr };
  });
  const [api] = useState<RowApi>(() => ({
    toggle: (i) =>
      setOpen((s) => {
        const next = new Set(s);
        if (next.has(i)) next.delete(i);
        else next.add(i);
        return next;
      }),
    duplicate: (i) => {
      const { values: v, actions: a, engine: e, path } = latest.current;
      a.run('duplicate', { index: i, row: cloneJson(v[i] ?? {}) }, (p) => e.addRow(path, p.row as Record<string, unknown>, i + 1), { rowIndex: i });
    },
    move: (i, delta) => {
      const { actions: a, engine: e, path } = latest.current;
      a.run('reorder', { from: i, to: i + delta }, () => e.moveRow(path, i, i + delta));
    },
    remove: (i) => {
      const { values: v, actions: a, engine: e, path } = latest.current;
      a.run('remove', { index: i, row: v[i] }, () => e.removeRow(path, i), { rowIndex: i });
    },
  }));

  // New rows come from the add feature's template / copyPrevious (engine.newRow).
  const addRow = () => actions.run('add', { index: count, row: engine.newRow(node.pathStr, count) }, (p) => engine.addRow(node.pathStr, p.row as Record<string, unknown>));
  const addButton = canAdd ? (
    <button type="button" className="vf-btn vf-btn-add btn btn-primary" onClick={addRow}>
      {translator.t(String(add.options.label || 'Add Another'))}
    </button>
  ) : null;
  return (
    <div className="vf-datagrid formio-component-datagrid" data-path={node.pathStr}>
      {/* The grids' extra CSS comes with them (React hoists it once into <head>). */}
      <HoistedStyle id="formx-tables" css={TABLE_CSS} />
      {label && !schema.hideLabel && !bare && <div className="vf-label">{label}</div>}
      {view.tools}
      {(load.button || load.status) && (
        <div className="vf-gridtools">
          {load.button}
          {load.status}
        </div>
      )}
      {(position === 'top' || position === 'both') && addButton}
      <table className="vf-grid table table-bordered">
        <thead>
          <tr>
            {details.length > 0 && (
              <th className="vf-row-toggle">
                <button type="button" className="vf-expander" aria-label={allOpen ? translator.t('Collapse all rows') : translator.t('Expand all rows')} aria-expanded={allOpen} disabled={!count} onClick={() => setOpen(allOpen ? new Set() : new Set(Array.from({ length: count }, (_, i) => i)))}>
                  <IconChevronRight />
                </button>
              </th>
            )}
            {columns.map((c) => (
              <th key={c.key} aria-sort={view.ariaSort(c.key)}>
                {c.hideLabel ? '' : view.header(c, translator.t(String(c.label ?? c.key)))}
              </th>
            ))}
            {actionsCol && <th aria-label="Row actions" />}
          </tr>
        </thead>
        <tbody>
          {view.active && view.order.length === 0 && (
            <tr>
              <td className="vf-grid-empty" colSpan={columns.length + 2}>
                {translator.t('No rows match.')}
              </td>
            </tr>
          )}
          <GridBody
            shown={view.rows}
            rows={rows}
            columns={columns}
            details={details}
            open={open}
            count={count}
            canRemoveAny={canRemoveAny}
            canDuplicateAny={canDuplicateAny}
            canReorder={canReorder}
            actionsCol={actionsCol}
            rules={remove.dynamic || duplicate.dynamic ? { remove: remove.dynamic, duplicate: duplicate.dynamic, values: state.value } : null}
            engine={engine}
            nodeId={node.id}
            api={api}
          />
        </tbody>
      </table>
      {view.pager}
      {(position === 'bottom' || position === 'both') && addButton}
      <FeatureMessage actions={actions} />
      {state.errors.length > 0 && state.dirty && <div className="vf-errors">{state.errors[0]?.message}</div>}
    </div>
  );
}

const NO_CELLS: Node[] = [];

/** Text shown for a saved editgrid row: the tableView fields' values. */
function rowSummary(row: Record<string, unknown> | undefined, columns: ComponentSchema[]): Array<[string, string]> {
  const visible = columns.filter((c) => c.tableView !== false && c.input !== false);
  return visible.map((c) => {
    const v = row?.[c.key];
    return [String(c.label ?? c.key), v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)];
  });
}

/**
 * A saved Edit Grid row: its summary and buttons. Memoised: editing another row, or the form
 * elsewhere, skips it (its row object only changes when the row does).
 */
const EditGridSummary = memo(function EditGridSummary({ i, row, columns, readOnly, removable, removeLabel, api }: { i: number; row: Record<string, unknown> | undefined; columns: ComponentSchema[]; readOnly: boolean; removable: boolean; removeLabel: string; api: { edit(i: number): void; remove(i: number): void } }) {
  const { translator } = useFormContext();
  return (
    <div className="vf-editgrid-summary">
      {rowSummary(row, columns).map(([k, v]) => (
        <span key={k} className="vf-editgrid-cell">
          <span className="vf-editgrid-cell-label">{k}: </span>
          {v}
        </span>
      ))}
      {!readOnly && (
        <span className="vf-editgrid-actions">
          <button type="button" className="vf-btn btn btn-sm" onClick={() => api.edit(i)}>
            {translator.t('Edit')}
          </button>
          {removable && (
            <button type="button" className="vf-btn btn btn-sm btn-danger" onClick={() => api.remove(i)}>
              {translator.t(removeLabel)}
            </button>
          )}
        </span>
      )}
    </div>
  );
});

/**
 * Editgrid: rows are edited one at a time, in a draft (Form.io's editRows). Opening a row (or
 * adding one) builds a draft engine from the whole form with that row's data, so the row's
 * calculations, conditions and validation see `row`, `rowIndex` and `data` exactly as in the real
 * grid, while the form's data — and every total outside the row — keep the saved values until
 * Save. Save validates the draft row and writes it back in one change; Cancel drops the draft. A
 * new row reaches the data only on Save. While a row is open, submit is blocked with "Please save
 * all rows before proceeding." (spec section 9).
 */
export function EditGrid({ node, state }: ComponentRenderProps) {
  const ctx = useFormContext();
  const { engine, translator, openRows } = ctx;
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  const label = useText(schema.label, node);
  const value = Array.isArray(state.value) ? (state.value as Array<Record<string, unknown>>) : [];
  const columns = (schema.components ?? []) as ComponentSchema[];
  const [open, setOpen] = useState<Record<number, { draft: FormEngine; isNew: boolean }>>({});
  const openKeys = Object.keys(open);
  const add = useFeature(node, 'add');
  const remove = useFeature(node, 'remove');
  useFollowAllChanges(remove.dynamic);
  const actions = useFeatureAction(node);
  const addingNew = Object.values(open).some((o) => o.isNew);
  const canAdd = !readOnly && add.enabled && !addingNew && value.length < (Number(add.options.max) || Infinity);
  const canRemoveAny = !readOnly && (remove.enabled || remove.dynamic) && value.length > (Number(remove.options.min) || 0);
  const view = useGridView(node, schema, value);
  const sortFeature = useFeature(node, 'sort');
  const load = useLoadRows(node);

  useEffect(() => {
    const id = `${node.id}`;
    if (openKeys.length) openRows.add(id);
    else openRows.remove(id);
    return () => openRows.remove(id);
  }, [openKeys.length, node.id, openRows]);

  const rowPrefix = (i: number) => `${node.pathStr}[${i}]`;
  const openRow = (i: number, row: Record<string, unknown>, isNew: boolean) => {
    const draft = createDraftEngine(ctx, node.path, i, row);
    setOpen((o) => ({ ...o, [i]: { draft, isNew } }));
  };
  const save = (i: number) => {
    const entry = open[i];
    if (!entry) return;
    const prefix = rowPrefix(i);
    const errors = entry.draft.validate({ all: true, filter: (n) => n.pathStr.startsWith(prefix) });
    if (errors.some((e) => e.context.path.startsWith(prefix))) return;
    const row = cloneJson((entry.draft.getValue(prefix) ?? {}) as Record<string, unknown>);
    if (entry.isNew) {
      engine.addRow(node.pathStr, row);
      engine.runFeatureHook(node.id, 'add', 'after', { index: i, row });
    } else engine.setValue(prefix, row);
    setOpen(({ [i]: _done, ...rest }) => rest);
    engine.emit('editGridSaveRow', { component: schema, row });
  };
  const cancel = (i: number) => setOpen(({ [i]: _done, ...rest }) => rest);
  // Summary rows get one stable object; it reads the latest render through a ref.
  const latest = useRef({ value, openRow, actions, engine, schema, path: node.pathStr });
  useLayoutEffect(() => {
    latest.current = { value, openRow, actions, engine, schema, path: node.pathStr };
  });
  const [api] = useState(() => ({
    edit: (i: number) => {
      const { value: v, openRow: openIt, engine: e, schema: s } = latest.current;
      openIt(i, v[i] ?? {}, false);
      e.emit('editGridOpenRow', { component: s, row: v[i] });
    },
    remove: (i: number) => {
      const { value: v, actions: a, engine: e, schema: s, path } = latest.current;
      a.run('remove', { index: i, row: v[i] }, () => {
        e.removeRow(path, i);
        e.emit('editGridDeleteRow', { component: s, index: i });
      }, { rowIndex: i });
    },
  }));

  const editor = (i: number, entry: { draft: FormEngine }) => (
    <div className="vf-editgrid-editor" role="group" aria-label={`Row ${i + 1}`}>
      <DraftRow parent={ctx} draft={entry.draft} gridPath={node.pathStr} index={i} />
      <div className="vf-editgrid-actions">
        <button type="button" className="vf-btn btn btn-primary" onClick={() => save(i)}>
          {translator.t(String(schema.saveRow || 'Save'))}
        </button>
        <button type="button" className="vf-btn btn btn-secondary" onClick={() => cancel(i)}>
          {translator.t('Cancel')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="vf-editgrid formio-component-editgrid" data-path={node.pathStr}>
      <HoistedStyle id="formx-tables" css={TABLE_CSS} />
      {label && !schema.hideLabel && <div className="vf-label">{label}</div>}
      {(view.tools || sortFeature.enabled || load.button || load.status) && (
        <div className="vf-gridtools">
          {view.tools}
          {load.button}
          {load.status}
          {sortFeature.enabled && (
            <label className="vf-sheet-muted">
              {translator.t('Sort by')}{' '}
              <select
                className="vf-sheet-input vf-editgrid-sort"
                aria-label={translator.t('Sort by')}
                value={view.sorts[0] ? `${view.sorts[0].key}:${view.sorts[0].dir}` : ''}
                onChange={(e) => {
                  const [key, dir] = e.target.value.split(':');
                  view.setSorts(key ? [{ key, dir: dir === 'desc' ? 'desc' : 'asc' }] : []);
                }}
              >
                <option value="">{translator.t('Stored order')}</option>
                {view.columns.flatMap((c) => [
                  <option key={`${c.key}:asc`} value={`${c.key}:asc`}>{`${translator.t(c.label)} ↑`}</option>,
                  <option key={`${c.key}:desc`} value={`${c.key}:desc`}>{`${translator.t(c.label)} ↓`}</option>,
                ])}
              </select>
            </label>
          )}
        </div>
      )}
      <ul className="vf-editgrid-rows list-group">
        {view.active && view.order.length === 0 && <li className="vf-grid-empty list-group-item">{translator.t('No rows match.')}</li>}
        {view.rows.map((i) => (
          <li key={i} className="vf-editgrid-row list-group-item">
            {open[i] ? (
              editor(i, open[i])
            ) : (
              <EditGridSummary
                i={i}
                row={value[i]}
                columns={columns}
                readOnly={readOnly}
                removable={canRemoveAny && (!remove.dynamic || engine.feature(node.id, 'remove', { rowIndex: i })?.enabled !== false)}
                removeLabel={String(schema.removeRow || 'Delete')}
                api={api}
              />
            )}
          </li>
        ))}
        {Object.entries(open)
          .filter(([, e]) => e.isNew)
          .map(([k, e]) => (
            <li key={`new-${k}`} className="vf-editgrid-row vf-editgrid-new list-group-item">
              {editor(Number(k), e)}
            </li>
          ))}
      </ul>
      {view.pager}
      {canAdd && (
        <button
          type="button"
          className="vf-btn vf-btn-add btn btn-primary"
          onClick={() =>
            // The before hook may block or fill in the row; it reaches the data on Save (after hook then).
            actions.run('add', { index: value.length, row: engine.newRow(node.pathStr, value.length) }, (p) => openRow(value.length, p.row as Record<string, unknown>, true), { after: false })
          }
        >
          {translator.t(String(add.options.label || 'Add Another'))}
        </button>
      )}
      <FeatureMessage actions={actions} />
    </div>
  );
}

/**
 * A draft engine for one edit-grid row: the whole form, with the row's data at `index` of the
 * grid (appended for a new row), in the form's mode and with its options.
 */
function createDraftEngine(ctx: FormContextValue, gridPath: PathSegment[], index: number, row: Record<string, unknown>): FormEngine {
  const data = cloneJson(ctx.engine.getData());
  let parent: Record<string, unknown> = data;
  for (const seg of gridPath.slice(0, -1)) {
    const next = parent[seg as string] ?? (typeof seg === 'number' ? [] : {});
    parent[seg as string] = next;
    parent = next as Record<string, unknown>;
  }
  const last = gridPath[gridPath.length - 1] as string;
  const rows = Array.isArray(parent[last]) ? [...(parent[last] as unknown[])] : [];
  rows[index] = cloneJson(row);
  parent[last] = rows;
  const o = ctx.options;
  return createFormEngine(ctx.engine.form, {
    mode: ctx.mode,
    data,
    registry: ctx.registry.core,
    ...(o.evalContext ? { evalContext: o.evalContext } : {}),
    ...(o.evaluator ? { evaluator: o.evaluator } : {}),
    ...(o.language ? { language: o.language } : {}),
    ...(o.features ? { features: o.features } : {}),
    ...(o.disableCalculation ? { disableCalculation: true } : {}),
    options: o,
    onLoop: () => undefined,
  });
}

/** Renders one row of a draft engine with the parent form's context (registry, options, translator). */
function DraftRow({ parent, draft, gridPath, index }: { parent: FormContextValue; draft: FormEngine; gridPath: string; index: number }) {
  const value = useMemo(() => ({ ...parent, engine: draft }), [parent, draft]);
  const tree = useSyncExternalStore(draft.subscribe, draft.getTree, draft.getTree);
  const grid = tree.byPath.get(gridPath);
  const cells = grid ? grid.children.filter((c) => c.rowIndexes[0] === index) : [];
  return (
    <FormContext.Provider value={value}>
      <RowContext.Provider value={cells[0] ?? grid ?? null}>
        <Children nodes={cells} />
      </RowContext.Provider>
    </FormContext.Provider>
  );
}

/** datamap: { [userKey]: value }; the key is edited inline and renames the entry. */
export function DataMap({ node, state }: ComponentRenderProps) {
  const { engine, translator } = useFormContext();
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  const label = useText(schema.label, node);
  const value = (state.value && typeof state.value === 'object' ? state.value : {}) as Record<string, unknown>;
  const keys = Object.keys(value);
  const rename = (from: string, to: string) => {
    if (!to || to === from || to in value) return;
    const next: Record<string, unknown> = {};
    for (const k of keys) next[k === from ? to : k] = value[k];
    engine.setValue(node.pathStr, next);
  };
  return (
    <div className="vf-datamap" data-path={node.pathStr}>
      {label && <div className="vf-label">{label}</div>}
      <table className="table">
        <tbody>
          {keys.map((k, i) => (
            <tr key={k}>
              <td>
                <input aria-label={translator.t(String(schema.keyLabel || 'Key'))} className="vf-input form-control" defaultValue={k} disabled={readOnly} onBlur={(e) => rename(k, e.target.value.trim())} />
              </td>
              <td>
                {node.children[i] && (
                  <CellContext.Provider value={true}>
                    <NodeView node={node.children[i]!} />
                  </CellContext.Provider>
                )}
              </td>
              {!readOnly && !schema.disableAddingRemovingRows && (
                <td>
                  <button type="button" aria-label={`Remove ${k}`} onClick={() => {
                    const { [k]: _gone, ...rest } = value;
                    engine.setValue(node.pathStr, rest);
                  }}>
                    <IconClose />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {!readOnly && !schema.disableAddingRemovingRows && (
        <button
          type="button"
          className="vf-btn vf-btn-add btn btn-primary"
          onClick={() => {
            let n = keys.length + 1;
            while (`key${n}` in value) n++;
            engine.setValue(node.pathStr, { ...value, [`key${n}`]: null });
          }}
        >
          {translator.t(String(schema.addAnother || 'Add Another'))}
        </button>
      )}
    </div>
  );
}

/**
 * Nested form with inline components. A form referenced by src / form id / path is loaded
 * by the host's schema provider before render (the core treats the loaded child schema
 * as the component's `components`).
 */
export function NestedForm({ node, state }: ComponentRenderProps) {
  const label = useText(state.schema.label, node);
  if (!node.children.length) {
    return <div className="vf-hint">Nested form {String(state.schema.src ?? state.schema.path ?? state.schema.form ?? '')} has not been loaded.</div>;
  }
  return (
    <div className="vf-nested-form" data-path={node.pathStr}>
      {label && !state.schema.hideLabel && <div className="vf-label">{label}</div>}
      <Children nodes={node.children} />
    </div>
  );
}


/**
 * List field: a value that is a list (answers, contacts, attachments' notes, line options) shown
 * as a compact summary, edited in a popover with its own components per item. In a table any
 * number of columns can be lists. formx.list.summary: "{{ value.length }} answers" (optional).
 */
export function ListField({ node, state }: ComponentRenderProps) {
  const { engine, translator } = useFormContext();
  const builder = useContext(BuilderContext);
  const inCell = useContext(CellContext);
  const schema = state.schema;
  const s = ((schema.formx as { list?: { summary?: string; title?: string } } | undefined)?.list ?? {}) as { summary?: string; title?: string };
  const label = useText(schema.label, node);
  const summary = useText(s.summary ?? '', node);
  const anchor = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  // Problems inside the list (required answers missing…), counted from the form's errors.
  const getIssues = () => engine.getErrors().filter((e) => e.path.length > node.path.length && node.path.every((p, i) => e.path[i] === p)).length;
  const issues = useSyncExternalStore(engine.subscribe, getIssues, getIssues);
  const count = Array.isArray(state.value) ? state.value.length : 0;
  const text = summary || (count ? `${count} ${count === 1 ? translator.t('item') : translator.t('items')}` : translator.t('None yet'));
  // The builder edits the item components in place.
  if (builder) return <DataGrid node={node} state={state} />;
  return (
    <div className={`vf-listfield${inCell ? ' vf-listfield-cell' : ''}`} data-path={node.pathStr}>
      <HoistedStyle id="formx-tables" css={TABLE_CSS} />
      {label && !schema.hideLabel && !inCell && <div className="vf-label">{label}</div>}
      <button ref={anchor} type="button" className={`vf-listfield-summary${issues && state.dirty ? ' vf-listfield-invalid' : ''}`} aria-haspopup="dialog" aria-expanded={isOpen} aria-label={inCell ? `${label}: ${text}` : undefined} onClick={() => setIsOpen((o) => !o)}>
        <span>{text}</span>
        {issues > 0 && <span className="vf-listfield-issues">{issues} {translator.t('to fill')}</span>}
        <IconChevronRight />
      </button>
      {isOpen && (
        <Popover anchor={anchor} label={s.title || label || translator.t('Edit list')} onClose={() => setIsOpen(false)} width={560} inline>
          <div className="vf-listfield-pop">
            <div className="vf-listfield-head">
              <b>{s.title || label}</b>
              <button type="button" className="vf-btn btn btn-secondary btn-sm" onClick={() => setIsOpen(false)}>
                {translator.t('Done')}
              </button>
            </div>
            <DataGrid node={node} state={state} bare />
          </div>
        </Popover>
      )}
      {!inCell && state.errors.length > 0 && state.dirty && <div className="vf-errors">{state.errors[0]?.message}</div>}
    </div>
  );
}
