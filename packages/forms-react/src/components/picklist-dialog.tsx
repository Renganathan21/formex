import { useEffect, useMemo, useRef, useState } from "react";
import { type FilterItem, type FilterModel, type FilterOp, type QueryGroup, type ResolvedFeature, type SheetColumn, type SortSpec } from '@formx/forms-core';
import { activeConditions, describeCondition, textColumn } from '@formx/forms-core/grid';
import { useFormContext } from "../context.js";
import { FilterChips, FilterPanel } from "./gridtools.js";
import {
  cellOf,
  store,
  type Column,
  type Lookup,
  type PickListConfig,
} from "./picklist.js";

import { IconClose, IconChevronLeft, IconChevronRight, IconArrowUp, IconArrowDown, IconLock } from "../icons.js";
/**
 * The Pick List search dialog (its own chunk, loaded on first use): search text, the filter
 * builder and chips, fixed filters (locked), column filters, sorting, paging, saved searches,
 * picking several records and "Create new". Filters apply shortly after the last change.
 */

interface Saved {
  name: string;
  text: string;
  filter: FilterModel;
}

export default function PickDialog(p: {
  cfg: PickListConfig;
  cols: Column[];
  filterColumns: SheetColumn[];
  lookup: Lookup;
  title: string;
  fixed: FilterItem[];
  defaults: FilterModel;
  extra: QueryGroup | undefined;
  multiple: boolean;
  idOf: (r: unknown) => unknown;
  features: {
    filters: ResolvedFeature;
    columnFilters: ResolvedFeature;
    sort: ResolvedFeature;
    saved: ResolvedFeature;
    create: ResolvedFeature | null;
  };
  savedKey: string;
  onPick: (recs: unknown[]) => void;
  onCreate: (text: string) => void;
  onClose: () => void;
}) {
  const { cfg, cols, filterColumns, lookup, features: f } = p;
  const { translator } = useFormContext();
  const t = translator.t;
  const client = cfg.searchOn === "client";
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<FilterModel>(p.defaults);
  const [colText, setColText] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState<{
    text: string;
    filter: FilterModel;
    colText: Record<string, string>;
  }>({ text: "", filter: p.defaults, colText: {} });
  const [sort, setSort] = useState<SortSpec | null>(null);
  const [page, setPage] = useState(0);
  const [panel, setPanel] = useState(false);
  const [picked, setPicked] = useState<unknown[]>([]);
  const [saved, setSaved] = useState<Saved[]>(() =>
    f.saved.enabled ? store.get<Saved[]>(p.savedKey, []) : [],
  );
  const [naming, setNaming] = useState<string | null>(null);
  const [result, setResult] = useState<{
    key: string;
    items: unknown[];
    total?: number;
    error?: string;
  } | null>(null);
  const pageSize = cfg.pageSize ?? 25;
  const searchRef = useRef<HTMLInputElement>(null);

  // Filters and column boxes apply shortly after the last change; the Search button / Enter at once.
  useEffect(() => {
    const id = setTimeout(() => {
      setApplied((a) =>
        a.text === text && a.filter === filter && a.colText === colText
          ? a
          : { text, filter, colText },
      );
      setPage(0);
    }, 400);
    return () => clearTimeout(id);
  }, [text, filter, colText]);
  const applyNow = () => {
    setApplied({ text, filter, colText });
    setPage(0);
  };

  // Column boxes are "contains" conditions on the column (its server field, or its path in the browser).
  const columns = useMemo(() => {
    const out = [...filterColumns];
    for (const c of cols) {
      const key = client ? c.path : c.field;
      if (!out.some((x) => x.key === key)) out.push(textColumn(key, c.header));
    }
    return out;
  }, [filterColumns, cols, client]);
  const userFilter = useMemo<FilterModel>(() => {
    const boxes: FilterItem[] = Object.entries(applied.colText)
      .filter(([, v]) => v.trim() !== "")
      .map(([key, v]) => ({
        id: `col:${key}`,
        key,
        op: "contains",
        value: v.trim(),
      }));
    if (!boxes.length) return applied.filter;
    // Column boxes always narrow the result: with OR filters, they are ANDed as a group in the browser / query.
    return applied.filter.logic === "and" ||
      !activeConditions(applied.filter, columns).length
      ? { logic: "and", items: [...applied.filter.items, ...boxes] }
      : applied.filter;
  }, [applied, columns]);
  const boxFixed = useMemo<FilterItem[]>(
    () =>
      applied.filter.logic === "or" &&
      activeConditions(applied.filter, columns).length
        ? Object.entries(applied.colText)
            .filter(([, v]) => v.trim() !== "")
            .map(([key, v]) => ({
              id: `col:${key}`,
              key,
              op: "contains" as FilterOp,
              value: v.trim(),
            }))
        : [],
    [applied, columns],
  );

  const key = JSON.stringify([
    applied.text,
    userFilter,
    boxFixed,
    p.fixed,
    sort,
    page,
  ]);
  useEffect(() => {
    const ctrl = new AbortController();
    lookup(
      "search",
      {
        text: applied.text,
        page,
        filter: userFilter,
        fixed: [...p.fixed, ...boxFixed],
        sort,
        extra: p.extra,
      },
      ctrl.signal,
    ).then(
      (r) =>
        !ctrl.signal.aborted &&
        setResult({
          key,
          items: r.items,
          ...(r.total !== undefined ? { total: r.total } : {}),
        }),
      (e: unknown) =>
        !ctrl.signal.aborted &&
        setResult({
          key,
          items: [],
          error: e instanceof Error ? e.message : String(e),
        }),
    );
    return () => ctrl.abort();
  }, [
    key,
    lookup,
    applied.text,
    page,
    userFilter,
    p.fixed,
    p.extra,
    boxFixed,
    sort,
  ]);
  useEffect(() => searchRef.current?.focus(), []);
  const loading = result?.key !== key;
  const rows = result?.key === key ? result.items : [];
  const total = result?.key === key ? result.total : undefined;
  const pages =
    total !== undefined ? Math.max(1, Math.ceil(total / pageSize)) : undefined;
  const fixedShown = activeConditions(
    { items: p.fixed, logic: "and" },
    columns,
  );
  const filterCount = activeConditions(filter, columns).length;
  const span = cols.length + (p.multiple ? 1 : 0);
  const isPicked = (r: unknown) => picked.some((x) => p.idOf(x) === p.idOf(r));
  const toggle = (r: unknown) =>
    setPicked((list) =>
      list.some((x) => p.idOf(x) === p.idOf(r))
        ? list.filter((x) => p.idOf(x) !== p.idOf(r))
        : [...list, r],
    );
  const choose = (r: unknown) => (p.multiple ? toggle(r) : p.onPick([r]));
  const saveAs = (name: string) => {
    const next = [
      ...saved.filter((s) => s.name !== name),
      { name, text, filter },
    ];
    setSaved(next);
    store.set(p.savedKey, next);
    setNaming(null);
  };

  return (
    <div
      className="vf-modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}
      onKeyDown={(e) => e.key === "Escape" && p.onClose()}
    >
      <div
        className="vf-modal vf-pick-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Search ${p.title}`}
      >
        <div className="vf-modal-head">
          <b>{p.title}</b>
          <button
            type="button"
            className="vf-pick-btn"
            aria-label="Close"
            onClick={p.onClose}
          >
            <IconClose />
          </button>
        </div>
        <div className="vf-pick-top">
          <form
            className="vf-pick-search"
            onSubmit={(e) => {
              e.preventDefault();
              applyNow();
            }}
          >
            <input
              ref={searchRef}
              className="vf-input"
              type="search"
              placeholder="Search…"
              aria-label="Search text"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button type="submit" className="vf-btn btn btn-primary">
              Search
            </button>
            {f.filters.enabled && columns.length > 0 && (
              <button
                type="button"
                className="vf-btn btn"
                aria-expanded={panel}
                onClick={() => setPanel((o) => !o)}
              >
                Filters{filterCount ? ` (${filterCount})` : ""}
              </button>
            )}
            {f.saved.enabled && (
              <select
                className="vf-input vf-pick-saved"
                aria-label="Saved searches"
                value=""
                onChange={(e) => {
                  const s = saved.find((x) => x.name === e.target.value);
                  if (e.target.value === "\u0000save") setNaming("");
                  else if (s) {
                    setText(s.text);
                    setFilter(s.filter);
                    setApplied({ text: s.text, filter: s.filter, colText });
                    setPage(0);
                  }
                }}
              >
                <option value="">Saved searches…</option>
                {saved.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
                <option value={"\u0000save"}>+ Save this search…</option>
              </select>
            )}
          </form>
          {naming !== null && (
            <form
              className="vf-pick-search"
              onSubmit={(e) => {
                e.preventDefault();
                if (naming.trim()) saveAs(naming.trim());
              }}
            >
              <input
                className="vf-input"
                aria-label="Name for this search"
                placeholder="Name"
                value={naming}
                onChange={(e) => setNaming(e.target.value)}
              />
              <button
                type="submit"
                className="vf-btn btn btn-primary"
                disabled={!naming.trim()}
              >
                Save
              </button>
              {saved.length > 0 && (
                <select
                  className="vf-input"
                  aria-label="Delete a saved search"
                  value=""
                  onChange={(e) => {
                    const next = saved.filter((s) => s.name !== e.target.value);
                    setSaved(next);
                    store.set(p.savedKey, next);
                  }}
                >
                  <option value="">Delete…</option>
                  {saved.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="vf-btn btn"
                onClick={() => setNaming(null)}
              >
                Cancel
              </button>
            </form>
          )}
          {panel && f.filters.enabled && (
            <div className="vf-pick-filters">
              <FilterPanel
                columns={columns}
                filter={filter}
                onChange={setFilter}
                t={t}
              />
            </div>
          )}
          {(fixedShown.length > 0 ||
            (f.filters.enabled && filterCount > 0)) && (
            <div className="vf-pick-chips">
              {fixedShown.map(({ item, col }) => (
                <span
                  key={item.id}
                  className="vf-sheet-chip vf-pick-fixed"
                  title="Always applied"
                >
                  <IconLock /> {describeCondition(item, col)}
                </span>
              ))}
              {f.filters.enabled && (
                <FilterChips
                  columns={columns}
                  filter={filter}
                  onChange={(next) => {
                    setFilter(next);
                    setApplied((a) => ({ ...a, filter: next }));
                  }}
                  t={t}
                />
              )}
            </div>
          )}
        </div>
        <div className="vf-pick-tablewrap">
          <table className="vf-pick-table">
            <thead>
              <tr>
                {p.multiple && (
                  <th className="vf-pick-check" aria-label="Select" />
                )}
                {cols.map((c) => {
                  const dir = sort?.key === c.path ? sort.dir : null;
                  return (
                    <th
                      key={c.path}
                      aria-sort={
                        dir === "asc"
                          ? "ascending"
                          : dir === "desc"
                            ? "descending"
                            : undefined
                      }
                    >
                      {f.sort.enabled ? (
                        <button
                          type="button"
                          className="vf-pick-sort"
                          onClick={() => {
                            setSort(
                              dir === "asc"
                                ? { key: c.path, dir: "desc" }
                                : dir === "desc"
                                  ? null
                                  : { key: c.path, dir: "asc" },
                            );
                            setPage(0);
                          }}
                        >
                          {c.header}
                          <span aria-hidden="true">
                            {dir === "asc" ? <IconArrowUp /> : dir === "desc" ? <IconArrowDown /> : null}
                          </span>
                        </button>
                      ) : (
                        c.header
                      )}
                    </th>
                  );
                })}
              </tr>
              {f.columnFilters.enabled && (
                <tr className="vf-pick-colfilters">
                  {p.multiple && <th />}
                  {cols.map((c) => {
                    const k = client ? c.path : c.field;
                    return (
                      <th key={c.path}>
                        <input
                          className="vf-input"
                          aria-label={`Filter ${c.header}`}
                          placeholder="Filter…"
                          value={colText[k] ?? ""}
                          onChange={(e) =>
                            setColText((m) => ({ ...m, [k]: e.target.value }))
                          }
                          onKeyDown={(e) => e.key === "Enter" && applyNow()}
                        />
                      </th>
                    );
                  })}
                </tr>
              )}
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={span}>Loading…</td>
                </tr>
              )}
              {!loading && result?.error && (
                <tr>
                  <td colSpan={span} className="vf-error">
                    {result.error}
                  </td>
                </tr>
              )}
              {!loading && !result?.error && rows.length === 0 && (
                <tr>
                  <td colSpan={span}>No records</td>
                </tr>
              )}
              {!loading &&
                rows.map((r, i) => (
                  <tr
                    key={i}
                    tabIndex={0}
                    className={`vf-pick-row${p.multiple && isPicked(r) ? " vf-pick-picked" : ""}`}
                    aria-selected={p.multiple ? isPicked(r) : undefined}
                    onClick={() => choose(r)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" && !(p.multiple && e.key === " "))
                        return;
                      e.preventDefault();
                      choose(r);
                    }}
                  >
                    {p.multiple && (
                      <td className="vf-pick-check">
                        <input
                          type="checkbox"
                          tabIndex={-1}
                          aria-label={`Select ${cellOf(r, cols[0]!)}`}
                          checked={isPicked(r)}
                          onChange={() => toggle(r)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </td>
                    )}
                    {cols.map((c) => (
                      <td key={c.path}>{cellOf(r, c)}</td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="vf-pick-pager">
          <button
            type="button"
            className="vf-btn btn"
            disabled={page === 0 || loading}
            onClick={() => setPage((x) => x - 1)}
          >
            <IconChevronLeft /> Previous
          </button>
          <span>
            Page {page + 1}
            {pages ? ` of ${pages}` : ""}
            {total !== undefined ? ` · ${total} records` : ""}
          </span>
          <span className="vf-pick-actions">
            {f.create && (
              <button
                type="button"
                className="vf-btn btn"
                onClick={() => p.onCreate(text)}
              >
                + {String(f.create.options.label ?? "Create new")}
              </button>
            )}
            {p.multiple && (
              <button
                type="button"
                className="vf-btn btn btn-primary"
                disabled={!picked.length}
                onClick={() => p.onPick(picked)}
              >
                Select{picked.length ? ` (${picked.length})` : ""}
              </button>
            )}
            <button
              type="button"
              className="vf-btn btn"
              disabled={
                loading ||
                (pages !== undefined
                  ? page + 1 >= pages
                  : rows.length < pageSize)
              }
              onClick={() => setPage((x) => x + 1)}
            >
              Next <IconChevronRight />
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
