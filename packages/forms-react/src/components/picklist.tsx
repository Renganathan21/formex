import {
  lazy,
  Suspense,
  useContext,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type ComponentSchema, type FilterItem, type FilterModel, type FilterOp, type QueryField, type QueryGroup, type SheetColumn } from '@formx/forms-core';
import { activeConditions, andQueries, columnKind, EMPTY_FILTER, fieldColumns, filterValues, fromQueryBuilder, rowPasses, textColumn, toQueryBuilder, toWhere } from '@formx/forms-core/grid';
import { NavigateContext, useFormContext } from "../context.js";
import { clearPending, listenForCreated, newRequestId, pendingOf, rememberPending, takeCreated, withRequestId } from "../record-handoff.js";
import { useFeature, useFeatureAction } from "../features.js";
import { useField, useFormMode } from "../hooks.js";
import type { ComponentRenderProps } from "../registry.js";
import { Field } from "../render.js";
import {
  fillTemplate,
  getPath,
  loadRequest,
  prepareRequest,
  type RequestExtras,
  type RequestResult,
} from "../request.js";
import { useRequestAuth, useRequestManager } from "../useRequest.js";
import { PICKLIST_CSS } from "./picklist-styles.js";

/**
 * Pick List: look up a record from an API and store it (Form.io custom type
 * "PickListComponent", same data shape: the record object with `relateDisplay`).
 *
 * Typing searches as you go; 🔍 opens a dialog with columns (`gridColumns`), paging, sorting and
 * filters. Requests are configured in the builder under `formx.picklist` (method, URL, params,
 * headers, body, response paths). Hosts with their own record API can instead pass
 * `options.providers.picklist` (host application maps `viewId` to its actions that way).
 *
 * Filters (Phase 3) use the same filter model as the grids: the dialog's filter builder over the
 * search fields (`formx.picklist.fields`, or host application's `searchspec`), fixed filters and
 * default filters (values may come from other fields: {{data.country.code}}), sent to the API as
 * SQL "where" text ({{where}}), a react-querybuilder query ({{filter}}), single values
 * ({{filter.<field>}}, `filterMap`), or applied in the browser (`searchOn: 'client'`).
 * Each tool is a feature (PICKLIST_FEATURES), switchable per app, form or component.
 */
import {
  configOf,
  displayOf,
  isEmptyValue,
  LAYOUTS,
  type Column,
  type PickFilter,
  type PickListConfig,
  type PickListProvider,
  type PickListRequest,
  type Ask,
} from "./picklist-shared.js";

import { IconClose, IconSearch, IconExternal } from "../icons.js";
import { HoistedStyle, useEffectEvent } from '../react-compat.js';
export type { Column, PickListConfig } from "./picklist-shared.js";

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return displayOf(v, {});
  return String(v);
}

export const cellOf = (r: unknown, c: Column) =>
  cellText(
    getPath(r, c.path.replace(/\.relateDisplay$/, "")) ?? getPath(r, c.path),
  );

function columnsOf(schema: ComponentSchema, cfg: PickListConfig): Column[] {
  const cols = (
    (schema.gridColumns as Array<{
      header?: string;
      accessorKey?: string;
      fieldName?: string;
      filterField?: string;
    }>) ?? []
  ).filter((c) => c && (c.accessorKey || c.fieldName));
  if (cols.length)
    return cols.map((c) => ({
      header: String(c.header ?? c.accessorKey),
      path: String(c.accessorKey ?? c.fieldName),
      field: String(c.filterField ?? c.fieldName ?? c.accessorKey),
    }));
  const path = cfg.displayField ?? "relateDisplay";
  return [{ header: "Name", path, field: path }];
}

/** The search fields as filter columns, plus a text column for every other field a filter names. */
function filterColumnsOf(
  schema: ComponentSchema,
  cfg: PickListConfig,
  cols: Column[],
): { fields: QueryField[]; columns: SheetColumn[] } {
  const spec = schema.searchspec as { fields?: QueryField[] } | undefined;
  const fields = cfg.fields ?? spec?.fields ?? [];
  const columns = fieldColumns(fields);
  const add = (key: string, label?: string) =>
    columns.some((c) => c.key === key) || columns.push(textColumn(key, label));
  if (!fields.length || cfg.searchOn === "client")
    for (const c of cols)
      add(cfg.searchOn === "client" ? c.path : c.field, c.header);
  for (const f of cfg.filters ?? []) add(f.field, f.label);
  return { fields, columns };
}

const DEFAULT_OP: Record<string, FilterOp> = {
  text: "equals",
  number: "=",
  date: "on",
  boolean: "isTrue",
  choice: "is",
};

/** Filter specs as conditions, their text values interpolated against the form. */
function resolveFilters(
  specs: PickFilter[],
  columns: SheetColumn[],
  interpolate: (s: string) => string,
  idPrefix: string,
): FilterItem[] {
  const fill = (v: unknown): unknown =>
    typeof v === "string"
      ? v.includes("{{")
        ? interpolate(v)
        : v
      : Array.isArray(v)
        ? v.map(fill)
        : v;
  return specs.map((f, i) => {
    const col = columns.find((c) => c.key === f.field);
    const item: FilterItem = {
      id: `${idPrefix}${i}`,
      key: f.field,
      op: f.op ?? DEFAULT_OP[col ? columnKind(col) : "text"]!,
    };
    const value = fill(f.value);
    const value2 = fill(f.value2);
    if (value !== undefined) item.value = value;
    if (value2 !== undefined) item.value2 = value2;
    return item;
  });
}

/** localStorage, failing quietly (private windows, blocked storage). */
export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // storage unavailable: the list just is not kept
    }
  },
};

/** Runs a lookup through the configured request, or the host's provider, applying filters and sort. */
function useLookup(
  schema: ComponentSchema,
  nodeId: string,
  cols: Column[],
  fcols: { fields: QueryField[]; columns: SheetColumn[] },
) {
  const { engine, options } = useFormContext();
  const manager = useRequestManager();
  const auth = useRequestAuth();
  const provider = (
    options.providers as { picklist?: PickListProvider } | undefined
  )?.picklist;
  return useCallback(
    async (
      kind: PickListRequest["kind"],
      ask: Ask,
      signal?: AbortSignal,
    ): Promise<{ items: unknown[]; total?: number }> => {
      const cfg = configOf(schema);
      const pageSize = cfg.pageSize ?? 25;
      const client = cfg.searchOn === "client" && kind !== "fetchOne";
      const { columns, fields } = fcols;
      const fixed = ask.fixed ?? [];
      const filter = ask.filter ?? EMPTY_FILTER;
      const query = andQueries(
        toQueryBuilder({ items: fixed, logic: "and" }, columns),
        toQueryBuilder(filter, columns),
        ask.extra,
      );
      const where = toWhere(query, { fields });
      const sort = ask.sort ?? undefined;
      const sortCol = sort ? cols.find((c) => c.path === sort.key) : undefined;
      // In the browser: load the whole list once (no text, filters or paging), then search it here.
      const text = client ? "" : ask.text;
      const page = client ? 0 : ask.page;
      const values = filterValues(
        { items: [...fixed, ...filter.items], logic: "and" },
        columns,
      );
      const vars: Record<string, unknown> = {
        text,
        q: text,
        page,
        pageNo: page,
        pageSize,
        limit: pageSize,
        skip: page * pageSize,
        id: ask.id ?? "",
      };
      // In the browser the API gets no filters: {{where}} is "1=1", the others empty.
      Object.assign(
        vars,
        client
          ? { where: "1=1", filter: "", sortBy: "", sortDir: "" }
          : {
              where,
              filter: JSON.stringify(query),
              sortBy: sortCol?.field ?? "",
              sortDir: sort?.dir ?? "",
            },
      );
      if (!client)
        for (const [k, v] of Object.entries(values)) vars[`filter.${k}`] = v;
      const extras: RequestExtras = { query: {}, headers: {}, body: {} };
      if (!client)
        for (const m of cfg.filterMap ?? []) {
          const v = values[m.field];
          if (v === undefined || !m.name) continue;
          if (m.in === "header") extras.headers![m.name] = v;
          else if (m.in === "body") extras.body![m.name] = v;
          else extras.query![m.name] = v;
        }
      const req =
        kind === "autocomplete"
          ? cfg.autocomplete?.url
            ? cfg.autocomplete
            : cfg.search
          : kind === "fetchOne"
            ? cfg.fetchOne
            : cfg.search;
      let res: { items: unknown[]; total?: number };
      if (req?.url) {
        const prepared = prepareRequest(
          req,
          vars,
          (s) => engine.interpolate(s, nodeId),
          undefined,
          extras,
        );
        // Typeahead and search results stay fresh for a minute; a record by id for five.
        const r: RequestResult = await loadRequest(manager, prepared, {
          signal,
          auth,
          ttlMs: cfg.ttlMs ?? (kind === "fetchOne" ? 300_000 : 60_000),
        });
        if (kind === "fetchOne")
          return {
            items: [
              getPath(
                r.raw,
                (req as { resultPath?: string }).resultPath ?? req.resultsPath,
              ),
            ],
          };
        res = r;
      } else if (provider) {
        const pr: PickListRequest = {
          schema,
          kind,
          text,
          page,
          pageSize,
          ...(ask.id !== undefined ? { id: ask.id } : {}),
        };
        if (!client)
          Object.assign(pr, {
            fixed,
            filter,
            query,
            where,
            ...(sortCol && sort
              ? { sort: { key: sortCol.field, dir: sort.dir } }
              : {}),
          });
        const key = `picklist:${String(schema.viewId ?? schema.key)}:${kind}:${text}:${page}:${pageSize}:${JSON.stringify(ask.id ?? null)}:${client ? "" : `${where}:${JSON.stringify(sort ?? null)}`}`;
        res = await manager.load(key, () => provider(pr), {
          signal,
          ttlMs: cfg.ttlMs ?? 60_000,
        });
      } else
        throw new Error(
          "No lookup API configured (formx.picklist.search) and no picklist provider.",
        );
      if (!client) return res;
      // Browser search: text over the columns and the display text, then filters, sort and the page.
      const q = ask.text.trim().toLowerCase();
      const fixedC = activeConditions({ items: fixed, logic: "and" }, columns);
      const userC = activeConditions(filter, columns);
      let items = res.items.filter(
        (it) =>
          (!q ||
            displayOf(it, cfg).toLowerCase().includes(q) ||
            cols.some((c) => cellOf(it, c).toLowerCase().includes(q))) &&
          rowPasses(it as Record<string, unknown>, fixedC, "and", getPath) &&
          rowPasses(
            it as Record<string, unknown>,
            userC,
            filter.logic,
            getPath,
          ),
      );
      if (sortCol && sort) {
        const dir = sort.dir === "desc" ? -1 : 1;
        items = [...items].sort(
          (a, b) =>
            dir *
            cellOf(a, sortCol).localeCompare(cellOf(b, sortCol), undefined, {
              numeric: true,
              sensitivity: "base",
            }),
        );
      }
      return {
        items: items.slice(ask.page * pageSize, ask.page * pageSize + pageSize),
        total: items.length,
      };
    },
    [engine, manager, auth, provider, schema, nodeId, cols, fcols],
  );
}

export type Lookup = ReturnType<typeof useLookup>;

// The search dialog loads on first use (its own chunk); hovering or focusing 🔍 starts loading it.
const loadDialog = () => import("./picklist-dialog.js");
const PickDialog = lazy(loadDialog);

const noSubscription = () => () => undefined;

/** The Pick List component; loaded the first time a form shows one (see picklist-shared.ts). */
export function PickList({ node, state }: ComponentRenderProps) {
  const { engine, emit, options } = useFormContext();
  const appNavigate = useContext(NavigateContext);
  const navigate = options.navigate ?? appNavigate;
  const field = useField(node);
  const mode = useFormMode();
  const schema = state.schema;
  const cfg = configOf(schema);
  const Layout = cfg.layout ? LAYOUTS.get(cfg.layout) : undefined;
  const multiple = !!schema.multiple;
  const readOnly = mode === "view" || state.disabled;
  const cols = useMemo(() => columnsOf(schema, cfg), [schema, cfg]);
  const fcols = useMemo(
    () => filterColumnsOf(schema, cfg, cols),
    [schema, cfg, cols],
  );
  const lookup = useLookup(schema, node.id, cols, fcols);
  const listId = useId();
  const value = state.value;
  const values = useMemo<unknown[]>(
    () =>
      multiple
        ? Array.isArray(value)
          ? value
          : isEmptyValue(value)
            ? []
            : [value]
        : [],
    [multiple, value],
  );
  const shown = multiple ? "" : displayOf(value, cfg);
  const idOf = useCallback(
    (r: unknown) =>
      r && typeof r === "object" ? getPath(r, cfg.idField ?? "id") : r,
    [cfg.idField],
  );

  const typeahead = useFeature(node, "typeahead");
  const dialogF = useFeature(node, "dialog");
  const recentF = useFeature(node, "recent");
  const openF = useFeature(node, "openRecord");
  const createF = useFeature(node, "createNew");
  const filtersF = useFeature(node, "filters");
  const columnFiltersF = useFeature(node, "columnFilters");
  const sortF = useFeature(node, "sort");
  const savedF = useFeature(node, "savedSearches");
  const actions = useFeatureAction(node);

  // Fixed and default filters, re-resolved when the form data they read changes.
  const specs = cfg.filters;
  const templated = !!specs?.some(
    (f) =>
      JSON.stringify(f.value ?? "").includes("{{") ||
      JSON.stringify(f.value2 ?? "").includes("{{"),
  );
  const getFilters = useCallback(
    () =>
      JSON.stringify(
        specs
          ? resolveFilters(
              specs,
              fcols.columns,
              (s) => engine.interpolate(s, node.id),
              "pf",
            )
          : [],
      ),
    [specs, fcols, engine, node.id],
  );
  const filtersJson = useSyncExternalStore(
    templated ? engine.subscribe : noSubscription,
    getFilters,
    getFilters,
  );
  const { fixed, defaults, extra } = useMemo(() => {
    const all = JSON.parse(filtersJson) as FilterItem[];
    const spec = schema.searchspec as { query?: QueryGroup } | undefined;
    const fromSpec = spec?.query
      ? fromQueryBuilder(spec.query, fcols.columns)
      : null;
    const fixedItems = all.filter((_, i) => specs![i]!.fixed !== false);
    return {
      fixed: fixedItems,
      // searchspec rules the filter model cannot show (nested OR groups, other operators) still reach the server.
      extra: fromSpec?.rest.length
        ? ({ combinator: "and", rules: fromSpec.rest } as QueryGroup)
        : undefined,
      defaults: {
        items: [
          ...all.filter((_, i) => specs![i]!.fixed === false),
          ...(fromSpec?.filter.items ?? []),
        ],
        logic: fromSpec?.filter.logic ?? "and",
      } as FilterModel,
    };
  }, [filtersJson, specs, schema.searchspec, fcols]);
  const fixedKey = JSON.stringify(
    activeConditions({ items: fixed, logic: "and" }, fcols.columns).map((c) => [
      c.item.key,
      c.item.op,
      c.item.value,
      c.item.value2,
    ]),
  );

  // A fixed filter's value changed (another field): the pick may no longer belong; clear it if asked to.
  const lastFixed = useRef(fixedKey);
  useEffect(() => {
    if (lastFixed.current === fixedKey) return;
    lastFixed.current = fixedKey;
    if (
      (cfg.clearOnFilterChange || schema.clearOnRefresh) &&
      !isEmptyValue(engine.getValue(node.pathStr))
    )
      field.setValue(multiple ? [] : null);
  }, [
    fixedKey,
    cfg.clearOnFilterChange,
    schema.clearOnRefresh,
    engine,
    node.pathStr,
    field,
    multiple,
  ]);

  const [text, setText] = useState<string | null>(null); // null = not typing: show the value
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    items: unknown[];
    error?: string;
  } | null>(null);
  const [dialog, setDialog] = useState(false);
  // The list closes a moment after blur (so a click on an option lands); focusing again cancels that.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const recentKey = `vf-pick-recent:${String(schema.viewId ?? schema.key)}`;
  const [recent, setRecent] = useState<unknown[]>(() =>
    recentF.enabled ? store.get<unknown[]>(recentKey, []) : [],
  );

  const query = text ?? "";
  const minChars = cfg.minChars ?? 1;
  const max = Number(typeahead.options.max) || 20;
  const debounce =
    cfg.debounceMs ??
    (typeof schema.searchDebounce === "number"
      ? schema.searchDebounce * 1000
      : 250);
  const want =
    typeahead.enabled &&
    open &&
    text !== null &&
    query.trim().length >= minChars
      ? `ac:${query}:${fixedKey}`
      : "";
  useEffect(() => {
    if (!want) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      lookup(
        "autocomplete",
        { text: query, page: 0, fixed, filter: defaults, extra },
        ctrl.signal,
      ).then(
        (r) =>
          !ctrl.signal.aborted &&
          setResult({ key: want, items: r.items.slice(0, max) }),
        (e: unknown) =>
          !ctrl.signal.aborted &&
          setResult({
            key: want,
            items: [],
            error: e instanceof Error ? e.message : String(e),
          }),
      );
    }, debounce);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [want, query, lookup, debounce, fixed, defaults, extra, max]);
  const loading = !!want && result?.key !== want;
  const showRecent =
    recentF.enabled && open && query.trim() === "" && recent.length > 0;
  const items = showRecent
    ? recent
    : want && result?.key === want
      ? result.items
      : [];
  const canCreate = createF.enabled && !readOnly;
  const createLabel = String(createF.options.label ?? "Create new");

  /** A record as stored: the whole record with relateDisplay, or only its id. */
  const toStored = useCallback(
    (rec: unknown) =>
      cfg.store === "id" && rec && typeof rec === "object"
        ? idOf(rec)
        : rec && typeof rec === "object"
          ? { ...(rec as object), relateDisplay: displayOf(rec, cfg) }
          : rec,
    [cfg, idOf],
  );

  const remember = (recs: unknown[]) => {
    if (!recentF.enabled) return;
    const keep = Number(recentF.options.max) || 5;
    const next = [
      ...recs,
      ...recent.filter((r) => !recs.some((x) => idOf(x) === idOf(r))),
    ].slice(0, keep);
    setRecent(next);
    store.set(recentKey, next);
  };

  const full = async (item: unknown) => {
    if (!cfg.fetchOne?.url || !item || typeof item !== "object") return item;
    try {
      const r = await lookup("fetchOne", { text: "", page: 0, id: idOf(item) });
      if (r.items[0] && typeof r.items[0] === "object") return r.items[0];
    } catch {
      // keep the row as picked
    }
    return item;
  };

  const pickMany = async (picked: unknown[]) => {
    setOpen(false);
    setText(null);
    setDialog(false);
    const recs = await Promise.all(picked.map(full));
    remember(recs);
    if (!multiple) {
      field.setValue(toStored(recs[0]));
      return;
    }
    const current = engine.getValue(node.pathStr);
    const list = Array.isArray(current) ? current : [];
    const added = recs
      .map(toStored)
      .filter((r) => !list.some((x) => idOf(x) === idOf(r)));
    field.setValue([...list, ...added]);
  };
  const pick = (item: unknown) => void pickMany([item]);
  const unpick = (v: unknown) => field.setValue(values.filter((x) => x !== v));

  /** Opens a link: a tab, this tab, or the app's router ("route"). */
  const go = (url: string, target: string, reason: "createNew" | "openRecord") => {
    if (target === "route" && navigate) navigate(url, { reason });
    else if (target === "route" || target === "_self") window.location.assign(url);
    else window.open(url, target, "noopener");
  };
  const openRecord = (rec: unknown) =>
    actions.run("openRecord", { record: rec }, () => {
      emit("pickListOpen", { component: schema, record: rec });
      const url = String(openF.options.url ?? "");
      if (url)
        go(
          engine.interpolate(
            fillTemplate(
              url,
              rec && typeof rec === "object"
                ? (rec as Record<string, unknown>)
                : { id: rec },
            ),
            node.id,
          ),
          String(openF.options.target ?? "_blank"),
          "openRecord",
        );
    });

  // A record being created elsewhere for this field (see record-handoff.ts). Kept per tab, so
  // coming back to the form after creating it in this tab still picks it.
  const scope = `${globalThis.location?.pathname ?? ""}|${node.pathStr}`;
  const autoPick = createF.options.autoPick !== false;
  const [waiting, setWaiting] = useState<string | null>(() => pendingOf(scope));
  const [frame, setFrame] = useState<{ url: string; title: string } | null>(null);
  const finishCreate = (rec: unknown) => {
    clearPending(scope);
    setWaiting(null);
    setFrame(null);
    if (rec === undefined || rec === null) return;
    void pickMany([rec]);
    emit("pickListCreated", { component: schema, record: rec });
  };
  const created = useEffectEvent(finishCreate);
  useEffect(() => {
    if (!waiting) return;
    const stored = takeCreated(waiting);
    if (stored !== undefined) {
      // Created while this page was left (same tab): picked once the form is back.
      queueMicrotask(() => created(stored));
      return;
    }
    return listenForCreated(waiting, (rec) => created(rec));
  }, [waiting]);
  const createNew = (typed: string) =>
    actions.run("createNew", { text: typed }, () => {
      setOpen(false);
      setDialog(false);
      emit("pickListCreate", {
        component: schema,
        text: typed,
        pick: (rec: unknown) => void pickMany([rec]),
      });
      const url = String(createF.options.url ?? "");
      if (!url) return;
      const requestId = newRequestId();
      const href = withRequestId(
        engine.interpolate(
          fillTemplate(url, {
            text: encodeURIComponent(typed),
            returnUrl: encodeURIComponent(globalThis.location?.href ?? ""),
          }),
          node.id,
        ),
        requestId,
      );
      if (autoPick) {
        rememberPending(scope, requestId);
        setWaiting(requestId);
      }
      const target = String(createF.options.target ?? "_blank");
      if (target === "dialog")
        setFrame({ url: href, title: String(createF.options.dialogTitle || createF.options.label || "Create new") });
      else go(href, target, "createNew");
    });

  if (mode === "view") {
    return (
      <Field node={node} state={state}>
        {({ inputId }) => (
          <div id={inputId} className="vf-readonly-value">
            {displayOf(value, cfg)}
          </div>
        )}
      </Field>
    );
  }

  const listOpen =
    open &&
    (loading || items.length > 0 || !!result?.error || (canCreate && !!want));
  const createIndex = canCreate && !!want && !loading ? items.length : -1;
  const optionCount = items.length + (createIndex >= 0 ? 1 : 0);
  const label = String(schema.label ?? "");

  return (
    <>
    {/* The search tools' CSS comes with the Pick List (React hoists it once into <head>). */}
    <HoistedStyle id="formx-picklist" css={PICKLIST_CSS} />
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <div className={`vf-pick${multiple ? " vf-search-select" : ""}`}>
          <div className="vf-pick-box">
            {values.map((v, i) => (
              <span key={i} className="vf-chip">
                {openF.enabled ? (
                  <button
                    type="button"
                    className="vf-chip-open"
                    aria-label={`Open ${displayOf(v, cfg)}`}
                    onClick={() => openRecord(v)}
                  >
                    {displayOf(v, cfg)}
                  </button>
                ) : (
                  displayOf(v, cfg)
                )}
                {!readOnly && (
                  <button
                    type="button"
                    className="vf-chip-x"
                    aria-label={`Remove ${displayOf(v, cfg)}`}
                    onClick={() => unpick(v)}
                  >
                    <IconClose />
                  </button>
                )}
              </span>
            ))}
            <input
              id={inputId}
              className="vf-input vf-pick-input"
              role="combobox"
              aria-expanded={listOpen}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={
                listOpen && active < optionCount
                  ? `${listId}-${active}`
                  : undefined
              }
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              autoComplete="off"
              disabled={readOnly}
              readOnly={!typeahead.enabled && !recentF.enabled}
              placeholder={String(
                schema.placeholder ??
                  (typeahead.enabled ? "Type to search…" : ""),
              )}
              value={text ?? shown}
              onChange={(e) => {
                if (!typeahead.enabled) return;
                setText(e.target.value);
                setOpen(true);
                setActive(0);
              }}
              onFocus={() => {
                clearTimeout(closeTimer.current);
                setOpen(true);
                setActive(0);
              }}
              onClick={() =>
                !typeahead.enabled &&
                !recentF.enabled &&
                dialogF.enabled &&
                setDialog(true)
              }
              onBlur={() => {
                closeTimer.current = setTimeout(() => setOpen(false), 150);
                setText(null);
                field.touch();
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setOpen(true);
                  setActive((a) =>
                    Math.min(a + 1, Math.max(optionCount - 1, 0)),
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (
                  e.key === "Enter" &&
                  listOpen &&
                  active < optionCount
                ) {
                  e.preventDefault();
                  if (active === createIndex) createNew(query);
                  else pick(items[active]);
                } else if (e.key === "Escape") {
                  setOpen(false);
                  setText(null);
                } else if (
                  e.key === "Backspace" &&
                  multiple &&
                  query === "" &&
                  values.length
                )
                  unpick(values[values.length - 1]);
              }}
            />
            {!readOnly && !multiple && !isEmptyValue(value) && (
              <button
                type="button"
                className="vf-pick-btn"
                aria-label={`Clear ${label}`}
                onClick={() => field.setValue(null)}
              >
                <IconClose />
              </button>
            )}
            {!multiple && openF.enabled && !isEmptyValue(value) && (
              <button
                type="button"
                className="vf-pick-btn"
                aria-label={`Open ${label}`}
                onClick={() => openRecord(value)}
              >
                <IconExternal />
              </button>
            )}
            {!readOnly && dialogF.enabled && (
              <button
                type="button"
                className="vf-pick-btn"
                aria-label={`Search ${label}`}
                onPointerEnter={() => void loadDialog()}
                onFocus={() => void loadDialog()}
                onClick={() => setDialog(true)}
              >
                <IconSearch />
              </button>
            )}
          </div>
          {listOpen && (
            <ul
              id={listId}
              role="listbox"
              className="vf-pick-list"
              aria-label={showRecent ? `Recent ${label}` : label}
            >
              {showRecent && <li className="vf-pick-note">Recent</li>}
              {loading && <li className="vf-pick-note">Searching…</li>}
              {!loading && result?.error && !showRecent && (
                <li className="vf-pick-note vf-error">{result.error}</li>
              )}
              {!loading &&
                items.map((it, i) => (
                  <li
                    key={i}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    className={`vf-pick-option${i === active ? " vf-pick-active" : ""}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(it);
                    }}
                  >
                    {Layout ? <Layout record={(it ?? {}) as Record<string, unknown>} display={displayOf(it, cfg)} active={i === active} config={cfg} /> : displayOf(it, cfg)}
                  </li>
                ))}
              {!loading &&
                !result?.error &&
                !showRecent &&
                items.length === 0 && (
                  <li className="vf-pick-note">No matches</li>
                )}
              {createIndex >= 0 && (
                <li
                  id={`${listId}-${createIndex}`}
                  role="option"
                  aria-selected={active === createIndex}
                  className={`vf-pick-option vf-pick-create${active === createIndex ? " vf-pick-active" : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    createNew(query);
                  }}
                >
                  + {createLabel} “{query}”
                </li>
              )}
            </ul>
          )}
          {actions.blocked && (
            <div className="vf-pick-note vf-error" role="alert">
              {actions.blocked}
            </div>
          )}
          {dialog && (
            <Suspense fallback={null}>
              <PickDialog
                cfg={cfg}
                cols={cols}
                filterColumns={fcols.columns}
                lookup={lookup}
                title={label || "Search"}
                fixed={fixed}
                defaults={defaults}
                extra={extra}
                multiple={multiple}
                idOf={idOf}
                features={{
                  filters: filtersF,
                  columnFilters: columnFiltersF,
                  sort: sortF,
                  saved: savedF,
                  create: canCreate ? createF : null,
                }}
                savedKey={`vf-pick-saved:${String(schema.viewId ?? schema.key)}`}
                onPick={(recs) => void pickMany(recs)}
                onCreate={createNew}
                onClose={() => setDialog(false)}
              />
            </Suspense>
          )}
        </div>
      )}
    </Field>
    {frame && (
      <div
        className="vf-pl-frame-backdrop"
        onMouseDown={(e) => e.target === e.currentTarget && finishCreate(null)}
      >
        <div
          className="vf-pl-frame"
          role="dialog"
          aria-modal="true"
          aria-label={frame.title}
          onKeyDown={(e) => e.key === "Escape" && finishCreate(null)}
        >
          <header className="vf-pl-frame-head">
            <b>{frame.title}</b>
            <button type="button" className="vf-pl-frame-close" aria-label="Close" autoFocus onClick={() => finishCreate(null)}>
              <IconClose />
            </button>
          </header>
          <iframe className="vf-pl-frame-body" src={frame.url} title={frame.title} />
        </div>
      </div>
    )}
    </>
  );
}
