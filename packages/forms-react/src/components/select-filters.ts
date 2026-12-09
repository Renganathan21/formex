import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { FilterItem, Node } from '@formx/forms-core';
import { useFormContext } from '../context.js';
import { onDemand, registerSchemaPreload } from '../preload.js';

/**
 * Select filters (formx.select.filters): the same filter model as the grids and the Pick List.
 * A value can come from another field ("{{data.country}}"); a filter with no value yet is not
 * applied. Values / JSON / custom options are filtered here; a URL source gets {{where}},
 * {{filter}} and {{filter.<field>}} for its URL, params or body (filterOn "client" filters the
 * loaded list here instead).
 */
export interface SelectFilter {
  /** Path in each option item ("country", "meta.region"); for dataSrc "values": label / value. */
  field: string;
  /** Operator; default "is" (exact match). Numbers: = > < between…, dates: on before after, text: contains… */
  op?: string;
  value?: unknown;
  value2?: unknown;
}

export interface SelectFilterConfig {
  filters?: SelectFilter[];
  /** Where a URL source is filtered: "server" (default, via the template variables) or "client". */
  filterOn?: 'server' | 'client';
  /** Clear the value when a filter's value changes (Form.io's clearOnRefresh works too). */
  clearOnFilterChange?: boolean;
}

const noSubscription = () => () => undefined;
const NONE: SelectFilter[] = [];

export interface ResolvedSelectFilters {
  /** Conditions with values resolved; "" when there are none. Changes when a value changes. */
  key: string;
  active: boolean;
  /** Whether loaded options are filtered here. */
  client: boolean;
  /** Template variables for a URL source. */
  vars: Record<string, string>;
  /** Whether an option item passes. */
  passes: (item: unknown) => boolean;
}

export function useSelectFilters(node: Node, cfg: SelectFilterConfig | undefined, isUrl: boolean): ResolvedSelectFilters {
  const { engine } = useFormContext();
  const specs = cfg?.filters?.length ? cfg.filters : NONE;
  const templated = useMemo(() => JSON.stringify(specs).includes('{{'), [specs]);
  const get = useCallback(() => {
    if (!specs.length) return '';
    const fill = (v: unknown): unknown => (typeof v === 'string' && v.includes('{{') ? engine.interpolate(v, node.id) : Array.isArray(v) ? v.map(fill) : v);
    return JSON.stringify(
      specs.map((f, i): FilterItem => {
        const item: FilterItem = { id: `sf${i}`, key: f.field, op: f.op ?? 'is' };
        const value = fill(f.value);
        const value2 = fill(f.value2);
        if (value !== undefined) item.value = value;
        if (value2 !== undefined) item.value2 = value2;
        return item;
      }),
    );
  }, [specs, engine, node.id]);
  const key = useSyncExternalStore(templated ? engine.subscribe : noSubscription, get, get);
  // The query code loads on demand: <Form> fetches it first for schemas with select filters;
  // anywhere else it loads now and this renders again (showing no options until then).
  const query = filterQuery.get();
  const [, loaded] = useState(0);
  useEffect(() => {
    if (key && !query) void filterQuery.load().then(() => loaded((n) => n + 1), () => undefined);
  }, [key, query]);
  return useMemo(() => {
    const client = !isUrl || cfg?.filterOn === 'client';
    if (!key) return { key, active: false, client, vars: NO_FILTER_VARS, passes: () => true };
    if (!query) return { key, active: true, client, vars: NO_FILTER_VARS, passes: () => false };
    return { key, client, ...query.resolveFilters(JSON.parse(key) as FilterItem[]) };
  }, [key, isUrl, cfg?.filterOn, query]);
}

/** {{where}} / {{filter}} with no filters (what the query code makes of an empty model). */
const NO_FILTER_VARS: Record<string, string> = { where: '1=1', filter: '{"combinator":"and","rules":[]}' };

const filterQuery = onDemand(() => import('./select-filter-query.js'));

registerSchemaPreload({
  // Any non-empty "filters" list (a false match only loads a small chunk early).
  needed: (json) => /"filters"\s*:\s*\[\s*\{/.test(json),
  ready: () => filterQuery.get() !== null,
  load: filterQuery.load,
});

/** Clears the field when the filter values change (not on first render), if asked to. */
export function useClearOnFilterChange(filterKey: string, clear: boolean, isEmpty: boolean, setEmpty: () => void): void {
  const last = useRef(filterKey);
  useEffect(() => {
    if (last.current === filterKey) return;
    last.current = filterKey;
    if (clear && !isEmpty) setEmpty();
  }, [filterKey, clear, isEmpty, setEmpty]);
}
