import { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { deepEqual, getIn, interpolate, parsePath, type ComponentSchema, type FieldState, type Node } from '@formx/forms-core';
import { useFormContext } from '../context.js';
import { loadRequest, prepareRequest, type PreparedRequest, type RequestConfig } from '../request.js';
import { useRequest, useRequestAuth, useRequestManager } from '../useRequest.js';
import { useField, useFormMode } from '../hooks.js';
import { useFeature } from '../features.js';
import { defineComponent, type ComponentRenderProps } from '../registry.js';
import { Field, useText } from '../render.js';
import { useClearOnFilterChange, useSelectFilters, type SelectFilterConfig } from './select-filters.js';
import { onDemand, registerSchemaPreload } from '../preload.js';

import { IconCheck, IconChevronDown, IconClose } from '../icons.js';
import { suspendOn } from '../react-compat.js';
interface Option {
  label: string;
  value: unknown;
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, '').trim();

function Checkbox({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  // inputType "radio": a group of checkboxes sharing `name`, storing `value` when checked.
  const radioMode = schema.inputType === 'radio';
  const checked = radioMode ? state.value === schema.value : !!state.value;
  return (
    <Field node={node} state={state} inlineLabel>
      {({ inputId, describedBy, invalid }) => (
        <input
          id={inputId}
          className="vf-check"
          type="checkbox"
          checked={checked}
          disabled={readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => field.setValue(radioMode ? (e.target.checked ? schema.value : '') : e.target.checked)}
          onBlur={() => field.touch()}
        />
      )}
    </Field>
  );
}

function staticOptions(schema: ComponentSchema): Option[] {
  return ((schema.values as Array<{ label: string; value: unknown }>) ?? []).filter((v) => v && (v.label !== '' || v.value !== '')).map((v) => ({ label: String(v.label ?? v.value), value: v.value }));
}

function Radio({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  const options = staticOptions(schema);
  const { translator } = useFormContext();
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy }) => (
        <div role="radiogroup" id={inputId} aria-describedby={describedBy} className={`vf-options${schema.inline ? ' vf-inline' : ''}`}>
          {options.map((o, i) => (
            <label key={i} className="vf-option form-check-label">
              <input type="radio" name={`${inputId}-r`} checked={deepEqual(state.value, o.value)} disabled={readOnly} onChange={() => field.setValue(o.value)} onBlur={() => field.touch()} />
              <span>{translator.t(o.label)}</span>
            </label>
          ))}
        </div>
      )}
    </Field>
  );
}

function SelectBoxes({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  const value = (state.value && typeof state.value === 'object' ? state.value : {}) as Record<string, boolean>;
  const { translator } = useFormContext();
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy }) => (
        <div role="group" id={inputId} aria-describedby={describedBy} className={`vf-options${schema.inline ? ' vf-inline' : ''}`}>
          {staticOptions(schema).map((o, i) => (
            <label key={i} className="vf-option form-check-label">
              <input type="checkbox" checked={!!value[String(o.value)]} disabled={readOnly} onChange={(e) => field.setValue({ ...value, [String(o.value)]: e.target.checked })} onBlur={() => field.touch()} />
              <span>{translator.t(o.label)}</span>
            </label>
          ))}
        </div>
      )}
    </Field>
  );
}

function itemsToOptions(items: unknown[], schema: ComponentSchema): Option[] {
  const valueProperty = schema.valueProperty as string | undefined;
  const template = String(schema.template ?? '<span>{{ item.label }}</span>');
  return items.map((item) => {
    const value = valueProperty ? getIn(item, parsePath(valueProperty)) : item;
    const label = typeof item === 'object' && item !== null ? stripTags(interpolate(template, { item })) : String(item);
    return { label: label || String(value ?? ''), value };
  });
}

type SelectData = { values?: Array<{ label: string; value: unknown }>; json?: unknown; custom?: string; url?: string; headers?: Array<{ key: string; value: string }> };
type SelectRequest = Pick<RequestConfig, 'method' | 'params' | 'body'> & { ttlMs?: number };

/** True when any part of the request has a {{placeholder}} that form data can change. */
const templated = (...parts: unknown[]) => parts.some((p) => JSON.stringify(p ?? '').includes('{{'));

/**
 * The URL request of a select, resolved against current data, as Form.io builds it:
 * configured params, then limit / skip (unless disableLimit), filter and sort.
 */
function buildSelectRequest(schema: ComponentSchema, data: SelectData, extra: SelectRequest | undefined, interpolate: (s: string) => string, page: { skip?: number; params?: Record<string, string>; vars?: Record<string, string> } = {}): PreparedRequest | null {
  if (!data.url) return null;
  const query: Record<string, string> = { ...page.params };
  if (!schema.disableLimit) {
    query.limit = String(schema.limit || 100);
    query.skip = String(page.skip ?? 0);
  }
  if (typeof schema.filter === 'string' && schema.filter.trim()) {
    for (const [k, v] of new URLSearchParams(interpolate(schema.filter))) query[k] = v;
  }
  if (typeof schema.sort === 'string' && schema.sort.trim()) query.sort = interpolate(schema.sort);
  const cfg: RequestConfig = {
    url: data.url,
    ...(extra?.method ? { method: extra.method } : {}),
    params: extra?.params ?? [],
    headers: (data.headers ?? []).map((h) => ({ key: String(h?.key ?? ''), value: String(h?.value ?? '') })),
    ...(extra?.body ? { body: extra.body } : {}),
    resultsPath: String(schema.selectValues ?? ''),
  };
  try {
    return prepareRequest(cfg, page.vars ?? {}, interpolate, query);
  } catch {
    return null;
  }
}

const noSubscription = () => () => undefined;

const isEmptyValue = (v: unknown) => v === '' || v === null || v === undefined || (Array.isArray(v) && v.length === 0);

/**
 * Options for a select, by dataSrc (spec section 5: values / json / custom / url; resource needs a provider).
 *
 * URL sources load through the request manager (cached, deduped across rows and forms). With
 * Form.io's `lazyLoad` (its default) nothing is fetched until the user reaches the field
 * (`activate`), unless a saved value needs the list for its label.
 */
const selectConfig = (schema: ComponentSchema) => (schema.formx as { select?: SelectFilterConfig } | undefined)?.select;

function useSelectOptions(node: Node, schema: ComponentSchema, value: unknown): { options: Option[]; loading: boolean; error?: string; activate(): void; filterKey: string } {
  const { engine, mode } = useFormContext();
  const dataSrc = String(schema.dataSrc ?? 'values');
  const rawData = schema.data as SelectData | undefined;
  const data = useMemo<SelectData>(() => rawData ?? {}, [rawData]);
  const filt = useSelectFilters(node, selectConfig(schema), dataSrc === 'url');
  const { passes } = filt;
  const lazy = schema.lazyLoad !== false;
  const [active, setActive] = useState(false);
  const activate = useCallback(() => setActive(true), []);

  // Custom options can read any data: re-evaluated on each change, re-rendering only when they differ.
  const isCustom = dataSrc === 'custom';
  const subscribeCustom = isCustom ? engine.subscribe : noSubscription;
  const getCustom = useCallback(() => {
    if (!isCustom) return '';
    const values = engine.evaluate(data.custom ?? '', node.id, 'values', { values: [] });
    return JSON.stringify(Array.isArray(values) ? values : []);
  }, [isCustom, engine, data.custom, node.id]);
  const customValues = useSyncExternalStore(subscribeCustom, getCustom, getCustom);

  const local = useMemo((): Option[] | null => {
    switch (dataSrc) {
      case 'values':
        return (data.values ?? []).filter((v) => (v.label !== '' || v.value !== '') && passes(v)).map((v) => ({ label: String(v.label), value: v.value }));
      case 'json': {
        let items: unknown = data.json;
        if (typeof items === 'string') {
          try {
            items = JSON.parse(items);
          } catch {
            items = [];
          }
        }
        return itemsToOptions((Array.isArray(items) ? items : []).filter(passes), schema);
      }
      case 'custom':
        return itemsToOptions((customValues ? (JSON.parse(customValues) as unknown[]) : []).filter(passes), schema);
      default:
        return null;
    }
  }, [dataSrc, data, schema, customValues, passes]);

  // Form.io keys (data.url, data.headers, selectValues, filter, sort, limit) plus formx.request.
  const extra = (schema.formx as { request?: SelectRequest } | undefined)?.request;
  const isUrl = dataSrc === 'url' && !!data.url;
  const dynamic = isUrl && templated(data.url, data.headers, extra, schema.filter, schema.sort);
  // Filters for the server: {{where}}, {{filter}}, {{filter.<field>}} in the URL, params or body.
  const vars = filt.client ? undefined : filt.vars;
  // Only requests with placeholders follow data changes; others are resolved once.
  const resolveKey = useCallback(() => (isUrl ? buildSelectRequest(schema, data, extra, (t) => engine.interpolate(t, node.id), vars ? { vars } : {})?.key ?? '' : ''), [isUrl, schema, data, extra, engine, node.id, vars]);
  const subscribe = dynamic ? engine.subscribe : noSubscription;
  const requestKey = useSyncExternalStore(subscribe, resolveKey, resolveKey);
  const prepared = useMemo(
    () => (requestKey ? buildSelectRequest(schema, data, extra, (t) => engine.interpolate(t, node.id), vars ? { vars } : {}) : null),
    [requestKey, schema, data, extra, engine, node.id, vars],
  );
  // A saved id needs the list to show its label; a saved object carries its own.
  const needsList = !isEmptyValue(value) && (!!schema.valueProperty || typeof value !== 'object');
  const enabled = isUrl && mode !== 'view' && (!lazy || active || needsList);
  const remote = useRequest(prepared, { enabled, ttlMs: extra?.ttlMs, noCache: !!schema.ignoreCache });

  const filterKey = filt.key;
  if (local) return { options: local, loading: false, activate, filterKey };
  if (dataSrc === 'url') {
    return {
      options: remote.result ? itemsToOptions(filt.client ? remote.result.items.filter(passes) : remote.result.items, schema) : [],
      loading: enabled && remote.loading,
      ...(remote.error ? { error: remote.error } : {}),
      activate,
      filterKey,
    };
  }
  return { options: [], loading: false, error: `dataSrc "${dataSrc}" needs a data provider`, activate, filterKey };
}

function Select({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const mode = useFormMode();
  const readOnly = mode === 'view' || state.disabled;
  const { translator } = useFormContext();
  const placeholder = useText(schema.placeholder, node);
  const { options: loaded, loading, error, activate, filterKey } = useSelectOptions(node, schema, state.value);
  const multiple = !!schema.multiple;
  const clearValue = useCallback(() => field.setValue(multiple ? [] : ''), [field, multiple]);
  useClearOnFilterChange(filterKey, !!(schema.clearOnRefresh || selectConfig(schema)?.clearOnFilterChange), isEmptyValue(state.value), clearValue);
  const values = multiple ? (Array.isArray(state.value) ? state.value : []) : [state.value];
  // Saved values not in the (not yet loaded) list still show, labelled from the value itself.
  const missing = values.filter((v) => !isEmptyValue(v) && !loaded.some((o) => deepEqual(o.value, v)));
  const options = missing.length ? [...itemsToOptions(missing, schema), ...loaded] : loaded;
  const indexOf = (v: unknown) => options.findIndex((o) => deepEqual(o.value, v));

  // View mode shows the saved value's label only (spec 8.7: no full list load).
  if (mode === 'view') {
    const labels = values
      .filter((v) => v !== '' && v !== null && v !== undefined)
      .map((v) => options[indexOf(v)]?.label ?? (typeof v === 'object' ? JSON.stringify(v) : String(v)));
    return (
      <Field node={node} state={state}>
        {({ inputId }) => (
          <div id={inputId} className="vf-readonly-value">
            {labels.join(', ')}
          </div>
        )}
      </Field>
    );
  }
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <>
          <select
            id={inputId}
            className="vf-input vf-select form-control"
            multiple={multiple}
            disabled={readOnly}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            aria-busy={loading || undefined}
            value={multiple ? values.map((v) => String(indexOf(v))) : String(indexOf(state.value))}
            onChange={(e) => {
              if (multiple) field.setValue(Array.from(e.target.selectedOptions).map((o) => options[Number(o.value)]?.value));
              else field.setValue(e.target.value === '-1' ? '' : options[Number(e.target.value)]?.value);
            }}
            onBlur={() => field.touch()}
            onFocus={activate}
            onPointerEnter={activate}
            onMouseDown={activate}
          >
            {!multiple && <option value="-1">{placeholder}</option>}
            {loading && !loaded.length && (
              <option value="-2" disabled>
                {translator.t('Loading…')}
              </option>
            )}
            {options.map((o, i) => (
              <option key={i} value={String(i)}>
                {translator.t(o.label)}
              </option>
            ))}
          </select>
          {error && <div className="vf-hint">{error}</div>}
        </>
      )}
    </Field>
  );
}

// ------------------------------------------------------------------ searchable select (server search + paging)

/** Form.io: a URL select with a searchField searches on the server; formx.select.searchable filters the loaded list. */
function isSearchable(schema: ComponentSchema): boolean {
  if (String(schema.dataSrc ?? 'values') !== 'url') return false;
  return !!schema.searchField || !!(schema.formx as { select?: { searchable?: boolean } } | undefined)?.select?.searchable;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Pages {
  key: string;
  items: unknown[];
  done: boolean;
  loading: boolean;
  error?: string;
}

const EMPTY_PAGES: Pages = { key: '', items: [], done: false, loading: false };

/**
 * A combobox for URL selects: loads when opened (lazy), searches the server as the user types
 * (searchField, minSearch, searchDebounce) and loads the next page (limit / skip) when the list
 * is scrolled to its end. Results go through the request manager, so reopening is instant.
 */
function SearchSelect({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const { engine, translator } = useFormContext();
  const manager = useRequestManager();
  const auth = useRequestAuth();
  const placeholder = useText(schema.placeholder, node);
  const rawData = schema.data as SelectData | undefined;
  const data = useMemo<SelectData>(() => rawData ?? {}, [rawData]);
  const extra = (schema.formx as { request?: SelectRequest } | undefined)?.request;
  const limit = Number(schema.limit || 100);
  const minSearch = Number(schema.minSearch ?? 0);
  const debounce = typeof schema.searchDebounce === 'number' ? schema.searchDebounce * 1000 : 300;
  const searchField = String(schema.searchField ?? '');
  const multiple = !!schema.multiple;
  const readOnly = state.disabled;
  const filt = useSelectFilters(node, selectConfig(schema), true);
  const vars = filt.client ? undefined : filt.vars;
  const clearValue = useCallback(() => field.setValue(multiple ? [] : ''), [field, multiple]);
  useClearOnFilterChange(filt.key, !!(schema.clearOnRefresh || selectConfig(schema)?.clearOnFilterChange), isEmptyValue(state.value), clearValue);

  const [text, setText] = useState<string | null>(null); // null: not typing, show the value
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pages, setPages] = useState<Pages>(EMPTY_PAGES);
  const query = (text ?? '').trim();
  const searching = open && query.length >= minSearch;

  const build = useCallback(
    (skip: number) => {
      const params: Record<string, string> = {};
      if (searchField && query) params[searchField] = searchField.endsWith('__regex') ? escapeRegex(query) : query;
      return buildSelectRequest(schema, data, extra, (t) => engine.interpolate(t, node.id), { skip, params, ...(vars ? { vars } : {}) });
    },
    [schema, data, extra, engine, node.id, searchField, query, vars],
  );
  const first = useMemo(() => (searching ? build(0) : null), [searching, build]);
  const wantKey = first?.key ?? '';
  const typing = text !== null;

  useEffect(() => {
    if (!first) return;
    const ctrl = new AbortController();
    const cached = manager.snapshot(first.key)?.value !== undefined;
    const t = setTimeout(() => {
      setPages((p) => ({ key: first.key, items: p.key === first.key ? p.items : [], done: false, loading: true }));
      loadRequest(manager, first, { signal: ctrl.signal, auth }).then(
        (r) => {
          if (!ctrl.signal.aborted) setPages({ key: first.key, items: r.items, done: !!schema.disableLimit || r.items.length < limit, loading: false });
        },
        (e: unknown) => {
          if (!ctrl.signal.aborted && !(e instanceof Error && e.name === 'AbortError')) setPages({ key: first.key, items: [], done: true, loading: false, error: e instanceof Error ? e.message : String(e) });
        },
      );
    }, cached || !typing ? 0 : debounce);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [first, manager, limit, debounce, typing, schema.disableLimit, auth]);

  const current = pages.key === wantKey ? pages : EMPTY_PAGES;
  const loadMore = () => {
    if (!wantKey || current.done || current.loading) return;
    const req = build(current.items.length);
    if (!req) return;
    setPages((p) => (p.key === wantKey ? { ...p, loading: true } : p));
    loadRequest(manager, req, { auth }).then(
      (r) => setPages((p) => (p.key === wantKey ? { ...p, items: [...p.items, ...r.items], done: r.items.length < limit, loading: false } : p)),
      (e: unknown) => setPages((p) => (p.key === wantKey ? { ...p, loading: false, done: true, error: e instanceof Error ? e.message : String(e) } : p)),
    );
  };

  const all = itemsToOptions(filt.client && filt.active ? current.items.filter(filt.passes) : current.items, schema);
  // Without a searchField the server is not asked to filter: filter the loaded list here.
  const options = !searchField && query ? all.filter((o) => o.label.toLowerCase().includes(query.toLowerCase())) : all;
  const values = multiple ? (Array.isArray(state.value) ? state.value : []) : isEmptyValue(state.value) ? [] : [state.value];
  const labelOf = (v: unknown) => all.find((o) => deepEqual(o.value, v))?.label ?? itemsToOptions([v], schema)[0]?.label ?? String(v);

  const pick = (o: Option) => {
    if (multiple) {
      if (!values.some((v) => deepEqual(v, o.value))) field.setValue([...values, o.value]);
      setText('');
    } else {
      field.setValue(o.value);
      setText(null);
      setOpen(false);
    }
  };

  return (
    <ComboBox
      node={node}
      state={state}
      combo={{ text, setText, open, setOpen, active, setActive }}
      options={searching ? options : []}
      values={values}
      labelOf={labelOf}
      multiple={multiple}
      readOnly={readOnly}
      placeholder={placeholder || translator.t('Type to search…')}
      loading={searching && current.loading}
      error={searching && !current.loading ? current.error : undefined}
      note={query.length < minSearch ? translator.t(`Type at least ${minSearch} characters`) : null}
      onPick={pick}
      onUnpick={(v) => field.setValue(values.filter((x) => !deepEqual(x, v)))}
      onClear={() => field.setValue(multiple ? [] : '')}
      onLoadMore={loadMore}
      onBlur={() => field.touch()}
    />
  );
}

interface ComboState {
  text: string | null;
  setText: (t: string | null) => void;
  open: boolean;
  setOpen: (o: boolean) => void;
  active: number;
  setActive: (a: number | ((a: number) => number)) => void;
}

interface ComboBoxProps {
  node: Node;
  state: FieldState;
  combo: ComboState;
  /** The options to list (already searched / filtered). */
  options: Option[];
  values: unknown[];
  labelOf: (v: unknown) => string;
  multiple: boolean;
  readOnly: boolean;
  placeholder: string;
  loading?: boolean;
  error?: string | undefined;
  /** A line above the options ("Type at least 2 characters"). */
  note?: string | null;
  /** A line below them ("Showing 200 of 950"). */
  footer?: string | null;
  onPick: (o: Option) => void;
  onUnpick: (v: unknown) => void;
  onClear: () => void;
  onLoadMore?: () => void;
  onOpen?: () => void;
  onBlur: () => void;
}

/**
 * The searchable dropdown (Form.io's Choices.js widget): type to search, arrow keys and Enter to
 * pick, chips for multiple values (Backspace removes the last), × to clear.
 */
function ComboBox(p: ComboBoxProps) {
  const { translator } = useFormContext();
  const listId = useId();
  const { text, setText, open, setOpen, active, setActive } = p.combo;
  const shown = !p.multiple && p.values.length ? p.labelOf(p.values[0]) : '';
  const isPicked = (o: Option) => p.values.some((v) => deepEqual(v, o.value));
  const label = String(p.state.schema.label ?? '');
  const choose = (o: Option) => (p.multiple && isPicked(o) ? p.onUnpick(o.value) : p.onPick(o));
  const show = () => {
    setOpen(true);
    p.onOpen?.();
  };
  return (
    <Field node={p.node} state={p.state}>
      {({ inputId, describedBy, invalid }) => (
        <div className="vf-pick vf-search-select">
          <div className="vf-pick-box">
            {p.multiple &&
              p.values.map((v, i) => (
                <span key={i} className="vf-chip">
                  {translator.t(p.labelOf(v))}
                  {!p.readOnly && (
                    <button type="button" className="vf-chip-x" aria-label={`Remove ${p.labelOf(v)}`} onClick={() => p.onUnpick(v)}>
                      <IconClose />
                    </button>
                  )}
                </span>
              ))}
            <input
              id={inputId}
              className="vf-input vf-pick-input"
              role="combobox"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={open && p.options[active] ? `${listId}-${active}` : undefined}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              aria-busy={p.loading || undefined}
              autoComplete="off"
              disabled={p.readOnly}
              placeholder={p.multiple && p.values.length ? '' : p.placeholder}
              value={text ?? shown}
              onChange={(e) => {
                setText(e.target.value);
                setActive(0);
                show();
              }}
              onFocus={show}
              onClick={show}
              onBlur={() => {
                setTimeout(() => setOpen(false), 150);
                setText(null);
                p.onBlur();
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  show();
                  const next = Math.min(active + 1, Math.max(p.options.length - 1, 0));
                  setActive(next);
                  if (next >= p.options.length - 1) p.onLoadMore?.();
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === 'Enter' && open && p.options[active]) {
                  e.preventDefault();
                  choose(p.options[active]!);
                } else if (e.key === 'Escape') {
                  setOpen(false);
                  setText(null);
                } else if (e.key === 'Backspace' && p.multiple && !text && p.values.length && !p.readOnly) {
                  p.onUnpick(p.values[p.values.length - 1]);
                }
              }}
            />
            {!p.readOnly && p.values.length > 0 && (
              <button type="button" className="vf-pick-btn" aria-label={`Clear ${label}`} onClick={p.onClear}>
                <IconClose />
              </button>
            )}
            <span className="vf-pick-caret" aria-hidden="true">
              <IconChevronDown />
            </span>
          </div>
          {open && (
            <ul
              id={listId}
              role="listbox"
              aria-label={label}
              aria-multiselectable={p.multiple || undefined}
              className="vf-pick-list"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) p.onLoadMore?.();
              }}
            >
              {p.note && <li className="vf-pick-note">{p.note}</li>}
              {p.options.map((o, i) => (
                <li
                  key={i}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={isPicked(o)}
                  className={`vf-pick-option${i === active ? ' vf-pick-active' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(o);
                  }}
                >
                  {p.multiple && (
                    <span className="vf-pick-tick" aria-hidden="true">
                      {isPicked(o) ? <IconCheck /> : null}
                    </span>
                  )}
                  {translator.t(o.label)}
                </li>
              ))}
              {p.loading && <li className="vf-pick-note">{translator.t('Loading…')}</li>}
              {!p.loading && p.error && <li className="vf-pick-note vf-error">{p.error}</li>}
              {!p.loading && !p.error && !p.note && p.options.length === 0 && <li className="vf-pick-note">{translator.t('No matches')}</li>}
              {p.footer && <li className="vf-pick-note">{p.footer}</li>}
            </ul>
          )}
        </div>
      )}
    </Field>
  );
}

/** At most this many options are listed at once; typing narrows the rest. */
const MAX_LISTED = 200;

/**
 * The searchable dropdown for every other source (values, JSON, custom, a URL without server
 * search): the list loads as the select does (lazily for URLs), and typing filters it here.
 */
function LocalSearchSelect({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const { translator } = useFormContext();
  const placeholder = useText(schema.placeholder, node);
  const multiple = !!schema.multiple;
  const { options: loaded, loading, error, activate, filterKey } = useSelectOptions(node, schema, state.value);
  const clearValue = useCallback(() => field.setValue(multiple ? [] : ''), [field, multiple]);
  useClearOnFilterChange(filterKey, !!(schema.clearOnRefresh || selectConfig(schema)?.clearOnFilterChange), isEmptyValue(state.value), clearValue);
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = (text ?? '').trim().toLowerCase();
  const values = multiple ? (Array.isArray(state.value) ? state.value : []) : isEmptyValue(state.value) ? [] : [state.value];
  const labelOf = (v: unknown) => loaded.find((o) => deepEqual(o.value, v))?.label ?? itemsToOptions([v], schema)[0]?.label ?? String(v);
  const matches = query ? loaded.filter((o) => translator.t(o.label).toLowerCase().includes(query)) : loaded;
  const listed = matches.slice(0, MAX_LISTED);
  return (
    <ComboBox
      node={node}
      state={state}
      combo={{ text, setText, open, setOpen, active, setActive }}
      options={listed}
      values={values}
      labelOf={labelOf}
      multiple={multiple}
      readOnly={state.disabled}
      placeholder={placeholder || translator.t(multiple ? 'Type to search, pick several…' : 'Type to search…')}
      loading={loading}
      error={error}
      footer={matches.length > listed.length ? translator.t(`Showing ${listed.length} of ${matches.length}: type to narrow`) : null}
      onOpen={activate}
      onPick={(o) => {
        if (multiple) {
          if (!values.some((v) => deepEqual(v, o.value))) field.setValue([...values, o.value]);
          setText('');
        } else {
          field.setValue(o.value);
          setText(null);
          setOpen(false);
        }
      }}
      onUnpick={(v) => field.setValue(values.filter((x) => !deepEqual(x, v)))}
      onClear={clearValue}
      onBlur={() => field.touch()}
    />
  );
}

/**
 * Registered render for "select". Searchable (feature "search", on by default like Form.io's
 * Choices.js widget): URL selects with a searchField search the server, every other source is
 * searched here. Form.io's widget "html5" or searchEnabled false keep the native select.
 */
function SelectVariant(props: ComponentRenderProps) {
  const mode = useFormMode();
  const search = useFeature(props.node, 'search');
  if (mode === 'view' || !search.enabled) return <Select {...props} />;
  return isSearchable(props.state.schema) ? <SearchSelect {...props} /> : <LocalSearchSelect {...props} />;
}

/** Cascading selects (formx.cascade) load their code only when a form has one. */
const cascadeChunk = onDemand(() => import('./cascade.js'));
registerSchemaPreload({
  needed: (json) => /"cascade"s*:s*{/.test(json),
  ready: () => cascadeChunk.get() !== null,
  load: cascadeChunk.load,
});

function SelectComponent(props: ComponentRenderProps) {
  if (!props.state.schema.formx?.cascade) return <SelectVariant {...props} />;
  // The parents' values shape the options; disabled until they are set. <Form> loads the code first.
  const { CascadeSelect } = cascadeChunk.get() ?? suspendOn(cascadeChunk.load());
  return <CascadeSelect {...props} render={SelectVariant} />;
}

function Survey({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  const questions = (schema.questions as Array<{ label: string; value: string }>) ?? [];
  const values = (schema.values as Array<{ label: string; value: string }>) ?? [];
  const answers = (state.value && typeof state.value === 'object' ? state.value : {}) as Record<string, unknown>;
  return (
    <Field node={node} state={state}>
      {({ inputId }) => (
        <table className="vf-survey table" id={inputId}>
          <thead>
            <tr>
              <th />
              {values.map((v) => (
                <th key={v.value}>{v.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {questions.map((q) => (
              <tr key={q.value}>
                <th scope="row">{q.label}</th>
                {values.map((v) => (
                  <td key={v.value}>
                    <input type="radio" aria-label={`${q.label}: ${v.label}`} name={`${inputId}-${q.value}`} checked={answers[q.value] === v.value} disabled={readOnly} onChange={() => field.setValue({ ...answers, [q.value]: v.value })} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Field>
  );
}

export const choiceComponents = [
  defineComponent({ type: 'checkbox', render: Checkbox, builder: { title: 'Checkbox', group: 'basic', icon: 'check-square', weight: 50 } }),
  defineComponent({ type: 'radio', render: Radio, builder: { title: 'Radio', group: 'basic', icon: 'dot-circle-o', weight: 80 } }),
  defineComponent({ type: 'selectboxes', render: SelectBoxes, builder: { title: 'Select Boxes', group: 'basic', icon: 'plus-square', weight: 60 } }),
  defineComponent({ type: 'select', render: SelectComponent, builder: { title: 'Select', group: 'basic', icon: 'th-list', weight: 70 } }),
  defineComponent({ type: 'resource', render: SelectComponent }),
  defineComponent({ type: 'survey', render: Survey, builder: { title: 'Survey', group: 'advanced', icon: 'list', weight: 110 } }),
];
