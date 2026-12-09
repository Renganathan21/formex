import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { type FilterItem, type FilterModel, type FilterOp, type SheetColumn, type SortSpec } from '@formx/forms-core';
import { activeConditions, columnKind, describeCondition, newCondition, OPERATORS, operatorInfo } from '@formx/forms-core/grid';

import { IconClose } from '../icons.js';
/**
 * Grid tools (Phase 2), shared by the Data Sheet and the classic Data Grid / Edit Grid: the
 * column menu, the filter panel and chips, and the column chooser. Popovers render in a portal so the sheet's rounded, clipped box never cuts them off.
 */

export type Aggregate = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'none';
export const AGGREGATES: Array<[Aggregate, string]> = [['sum', 'Sum'], ['avg', 'Average'], ['min', 'Minimum'], ['max', 'Maximum'], ['count', 'Count'], ['none', 'None']];

type T = (s: string) => string;

// ------------------------------------------------------------------ popover

/**
 * A panel anchored under a button. Closes on Escape, a click outside, or the page scrolling;
 * focus returns to the anchor. Rendered into document.body with fixed positioning.
 */
export function Popover({ anchor, onClose, label, role = 'dialog', children, width = 320, inline = false }: { anchor: RefObject<HTMLElement | null>; onClose: () => void; label: string; role?: 'dialog' | 'menu'; children: ReactNode; width?: number; /** Rendered in place (inside the form: its theme and styles apply), still positioned over the page. */ inline?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  // Placed under the anchor before paint (DOM style, no extra render), then the first control focused.
  useLayoutEffect(() => {
    const el = box.current;
    const a = anchor.current?.getBoundingClientRect();
    if (!el || !a) return;
    const w = Math.min(width, window.innerWidth - 16);
    el.style.width = `${w}px`;
    el.style.left = `${Math.max(8, Math.min(a.left, window.innerWidth - w - 8))}px`;
    el.style.top = `${a.bottom + 4}px`;
    el.style.visibility = 'visible';
    el.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"], input, select, button')?.focus();
  }, [anchor, width]);
  useEffect(() => {
    const anchorEl = anchor.current;
    const onDown = (e: PointerEvent) => {
      const t = e.target as globalThis.Node;
      if (box.current?.contains(t) || anchorEl?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        anchorEl?.focus();
      }
    };
    const onScroll = (e: Event) => {
      if (box.current?.contains(e.target as globalThis.Node)) return;
      onClose();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [anchor, onClose]);
  if (typeof document === 'undefined') return null;
  const pop = (
    <div
      ref={box}
      className="vf-sheet-pop"
      role={role}
      aria-label={label}
      style={{ position: 'fixed', top: 0, left: 0, visibility: 'hidden' }}
      onKeyDown={(e) => {
        if (role !== 'menu' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
        e.preventDefault();
        const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }}
    >
      {children}
    </div>
  );
  return inline ? pop : createPortal(pop, document.body);
}

// ------------------------------------------------------------------ column menu

export interface ColumnMenuProps {
  col: SheetColumn;
  index: number;
  count: number;
  sorts: SortSpec[];
  pinned: number;
  aggregate: Aggregate | undefined;
  can: { sort: boolean; filter: boolean; hide: boolean; reorder: boolean; pin: boolean; totals: boolean };
  t: T;
  onSort(dir: 'asc' | 'desc' | null): void;
  onFilter(): void;
  onHide(): void;
  onMove(delta: -1 | 1): void;
  onPin(count: number): void;
  onAggregate(a: Aggregate): void;
  onClose(): void;
  /** Row grouping (Data Sheet): shown when provided. */
  group?: { active: boolean; onGroup(): void; onUngroup(): void };
}

export function ColumnMenu(p: ColumnMenuProps) {
  const sorted = p.sorts.find((s) => s.key === p.col.key);
  const item = (label: string, run: () => void, disabled = false) => (
    <button
      type="button"
      role="menuitem"
      className="vf-sheet-menuitem"
      disabled={disabled}
      onClick={() => {
        run();
        p.onClose();
      }}
    >
      {p.t(label)}
    </button>
  );
  return (
    <>
      {p.can.sort && (
        <>
          {item('Sort ascending', () => p.onSort('asc'), sorted?.dir === 'asc')}
          {item('Sort descending', () => p.onSort('desc'), sorted?.dir === 'desc')}
          {sorted && item('Remove sort', () => p.onSort(null))}
          <div className="vf-sheet-menusep" role="separator" />
        </>
      )}
      {p.can.filter && item('Filter…', p.onFilter)}
      {p.can.hide && item('Hide column', p.onHide, p.count <= 1)}
      {p.can.reorder && (
        <>
          {item('Move left', () => p.onMove(-1), p.index === 0)}
          {item('Move right', () => p.onMove(1), p.index === p.count - 1)}
        </>
      )}
      {p.can.pin && (p.index < p.pinned ? item('Unpin columns', () => p.onPin(0)) : item('Pin up to this column', () => p.onPin(p.index + 1)))}
      {p.group && (p.group.active ? item('Stop grouping', p.group.onUngroup) : item('Group by this column', p.group.onGroup))}
      {p.can.totals && p.col.editor === 'number' && (
        <>
          <div className="vf-sheet-menusep" role="separator" />
          <div className="vf-sheet-menulabel">{p.t('Total')}</div>
          {AGGREGATES.map(([a, label]) => (
            <button
              key={a}
              type="button"
              role="menuitemradio"
              aria-checked={(p.aggregate ?? 'sum') === a}
              className="vf-sheet-menuitem"
              onClick={() => {
                p.onAggregate(a);
                p.onClose();
              }}
            >
              {p.t(label)}
            </button>
          ))}
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ filter panel

export function FilterPanel({ columns, filter, onChange, t }: { columns: SheetColumn[]; filter: FilterModel; onChange: (f: FilterModel) => void; t: T }) {
  const set = (id: string, patch: Partial<FilterItem>) => onChange({ ...filter, items: filter.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) });
  const remove = (id: string) => onChange({ ...filter, items: filter.items.filter((it) => it.id !== id) });
  const add = () => columns[0] && onChange({ ...filter, items: [...filter.items, newCondition(columns[0])] });
  return (
    <div className="vf-sheet-filters">
      {filter.items.length === 0 && <p className="vf-sheet-muted">{t('No filters. Add one to show only matching rows.')}</p>}
      {filter.items.map((it, i) => {
        const col = columns.find((c) => c.key === it.key) ?? columns[0]!;
        const kind = columnKind(col);
        return (
          <div key={it.id} className="vf-sheet-filter-row" role="group" aria-label={`${t('Filter')} ${i + 1}`}>
            {i === 0 ? (
              <span className="vf-sheet-logic">{t('Where')}</span>
            ) : i === 1 ? (
              <select className="vf-sheet-input vf-sheet-logic" aria-label={t('Combine filters')} value={filter.logic} onChange={(e) => onChange({ ...filter, logic: e.target.value as 'and' | 'or' })}>
                <option value="and">{t('and')}</option>
                <option value="or">{t('or')}</option>
              </select>
            ) : (
              <span className="vf-sheet-logic">{t(filter.logic)}</span>
            )}
            <select
              className="vf-sheet-input"
              aria-label={t('Column')}
              value={col.key}
              onChange={(e) => {
                const next = columns.find((c) => c.key === e.target.value)!;
                set(it.id, { key: next.key, op: newCondition(next).op, value: undefined, value2: undefined });
              }}
            >
              {columns.map((c) => (
                <option key={c.key} value={c.key}>
                  {t(c.label)}
                </option>
              ))}
            </select>
            <select className="vf-sheet-input" aria-label={t('Operator')} value={it.op} onChange={(e) => set(it.id, { op: e.target.value as FilterOp })}>
              {OPERATORS[kind].map((o) => (
                <option key={o.op} value={o.op}>
                  {t(o.label)}
                </option>
              ))}
            </select>
            <FilterValue item={it} col={col} onChange={(patch) => set(it.id, patch)} t={t} />
            <button type="button" className="vf-sheet-iconbtn" aria-label={`${t('Remove filter')} ${i + 1}`} onClick={() => remove(it.id)}>
              <IconClose />
            </button>
          </div>
        );
      })}
      <div className="vf-sheet-filter-actions">
        <button type="button" className="vf-sheet-btn" onClick={add}>
          + {t('Add filter')}
        </button>
        {filter.items.length > 0 && (
          <button type="button" className="vf-sheet-btn" onClick={() => onChange({ ...filter, items: [] })}>
            {t('Clear all')}
          </button>
        )}
      </div>
    </div>
  );
}

function FilterValue({ item, col, onChange, t }: { item: FilterItem; col: SheetColumn; onChange: (p: Partial<FilterItem>) => void; t: T }) {
  const kind = columnKind(col);
  const info = operatorInfo(kind, item.op);
  const id = useId();
  if (!info || info.arity === 0) return <span className="vf-sheet-filter-value" />;
  if (info.arity === 'list') {
    const chosen = Array.isArray(item.value) ? (item.value as unknown[]) : [];
    return (
      <div className="vf-sheet-filter-value vf-sheet-choices" role="group" aria-label={t('Values')}>
        {(col.options ?? []).map((o, i) => (
          <label key={i} className="vf-sheet-choice">
            <input
              type="checkbox"
              checked={chosen.some((v) => String(v) === String(o.value))}
              onChange={(e) => onChange({ value: e.target.checked ? [...chosen, o.value] : chosen.filter((v) => String(v) !== String(o.value)) })}
            />
            {t(o.label)}
          </label>
        ))}
      </div>
    );
  }
  if (kind === 'choice') {
    return (
      <select className="vf-sheet-input vf-sheet-filter-value" aria-label={t('Value')} value={item.value === undefined ? '' : String(item.value)} onChange={(e) => onChange({ value: (col.options ?? []).find((o) => String(o.value) === e.target.value)?.value })}>
        <option value="">{t('Choose…')}</option>
        {(col.options ?? []).map((o, i) => (
          <option key={i} value={String(o.value)}>
            {t(o.label)}
          </option>
        ))}
      </select>
    );
  }
  const type = kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text';
  const input = (key: 'value' | 'value2', label: string) => (
    <input
      id={`${id}-${key}`}
      className="vf-sheet-input"
      type={type}
      aria-label={label}
      value={item[key] === undefined || item[key] === null ? '' : String(item[key])}
      onChange={(e) => onChange({ [key]: e.target.value === '' ? undefined : kind === 'number' ? Number(e.target.value) : e.target.value })}
    />
  );
  return (
    <div className="vf-sheet-filter-value">
      {input('value', info.arity === 2 ? t('From') : t('Value'))}
      {info.arity === 2 && input('value2', t('To'))}
    </div>
  );
}

/** Active conditions as removable chips, with "Clear filters". */
export function FilterChips({ columns, filter, onChange, t }: { columns: SheetColumn[]; filter: FilterModel; onChange: (f: FilterModel) => void; t: T }) {
  const active = activeConditions(filter, columns);
  if (!active.length) return null;
  return (
    <div className="vf-sheet-chips" role="list" aria-label={t('Active filters')}>
      {active.map(({ item, col }, i) => (
        <span key={item.id} className="vf-sheet-chip" role="listitem">
          {i > 0 && <span className="vf-sheet-chip-logic">{t(filter.logic)}</span>}
          {describeCondition(item, col)}
          <button type="button" className="vf-sheet-chip-x" aria-label={`${t('Remove filter')}: ${describeCondition(item, col)}`} onClick={() => onChange({ ...filter, items: filter.items.filter((x) => x.id !== item.id) })}>
            <IconClose />
          </button>
        </span>
      ))}
      <button type="button" className="vf-sheet-linkbtn" onClick={() => onChange({ ...filter, items: [] })}>
        {t('Clear filters')}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ column chooser

export function ColumnsPanel({ all, hidden, onChange, t }: { all: SheetColumn[]; hidden: string[]; onChange: (hidden: string[]) => void; t: T }) {
  const shown = all.filter((c) => !hidden.includes(c.key)).length;
  return (
    <div className="vf-sheet-colpanel">
      {all.map((c) => {
        const visible = !hidden.includes(c.key);
        return (
          <label key={c.key} className="vf-sheet-choice">
            <input type="checkbox" checked={visible} disabled={visible && shown <= 1} onChange={(e) => onChange(e.target.checked ? hidden.filter((k) => k !== c.key) : [...hidden, c.key])} />
            {t(c.label)}
          </label>
        );
      })}
      <div className="vf-sheet-filter-actions">
        <button type="button" className="vf-sheet-btn" disabled={!hidden.length} onClick={() => onChange([])}>
          {t('Show all')}
        </button>
      </div>
    </div>
  );
}
