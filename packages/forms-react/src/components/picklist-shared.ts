/**
 * The light part of the Pick List: its settings types, features, display text and suggestion
 * layouts. Loaded with every form; the component itself (picklist.tsx) loads the first time a
 * form shows a Pick List.
 */
import { createElement, type ComponentType } from 'react';
import { defineComponent } from '../registry.js';
import type { ComponentSchema, FeatureDescriptor, FilterItem, FilterModel, FilterOp, QueryField, QueryGroup, SortSpec } from '@formx/forms-core';
import { getPath, type RequestConfig } from '../request.js';

export interface PickFilter {
  field: string;
  /** Default: equals (text), = (number), is on (date), is (choice). */
  op?: FilterOp;
  /** Text may use form templates: '{{data.country.code}}'. An empty value skips the filter. */
  value?: unknown;
  value2?: unknown;
  /** Shown on the filter chip; default: the field name. */
  label?: string;
  /** true (default): always applied, cannot be removed. false: preset in the dialog, the user can change it. */
  fixed?: boolean;
}

export interface PickListConfig {
  search?: RequestConfig;
  /** Typeahead request; falls back to `search` with {{text}}. */
  autocomplete?: RequestConfig;
  /** Loads the full record after a pick ({{id}}); optional. */
  fetchOne?: RequestConfig & { resultPath?: string };
  displayField?: string;
  idField?: string;
  pageSize?: number;
  minChars?: number;
  /** Wait after the last keystroke before searching (ms). Default: Form.io searchDebounce, else 250. */
  debounceMs?: number;
  /** How long results stay cached (ms). Default 60 s; a record fetched by id 5 min. */
  ttlMs?: number;
  /** "record" stores the whole object (default); "id" stores only its id. */
  store?: "record" | "id";
  /** Fields the dialog's filter builder offers. Default: host application's `searchspec.fields`, else the columns. */
  fields?: QueryField[];
  /** Fixed and default filters. */
  filters?: PickFilter[];
  /** "server" (default): text, filters and sort go to the API. "client": the list is loaded once and searched here. */
  searchOn?: "server" | "client";
  /** Filter values sent as their own query params, headers or body fields. */
  filterMap?: Array<{
    field: string;
    name: string;
    in?: "query" | "header" | "body";
  }>;
  /** Clear the pick when a fixed filter's value changes (Form.io's clearOnRefresh works too). */
  clearOnFilterChange?: boolean;
  /** How each suggestion looks: the name of a layout registered with registerPickListLayout. */
  layout?: string;
}

/** What a suggestion layout receives. */
export interface PickListLayoutProps {
  record: Record<string, unknown>;
  /** The record's display text (displayField). */
  display: string;
  /** Whether the suggestion is the highlighted one. */
  active: boolean;
  config: PickListConfig;
}

export const LAYOUTS = new Map<string, ComponentType<PickListLayoutProps>>();

/** Registers a suggestion layout (an avatar and two lines, a code and a badge, …) by name. */
export function registerPickListLayout(name: string, layout: ComponentType<PickListLayoutProps>): void {
  LAYOUTS.set(name, layout);
}

export interface PickListRequest {
  schema: ComponentSchema;
  kind: "search" | "autocomplete" | "fetchOne";
  text: string;
  page: number;
  pageSize: number;
  id?: unknown;
  /** Fixed filters (resolved) and the user's filters. */
  fixed?: FilterItem[];
  filter?: FilterModel;
  /** Both as one react-querybuilder query, and as SQL "where" text ("1=1" when empty). */
  query?: QueryGroup;
  where?: string;
  sort?: SortSpec;
}

export type PickListProvider = (
  req: PickListRequest,
) => Promise<{ items: unknown[]; total?: number }>;

/** What a search asks for. */
export interface Ask {
  text: string;
  page: number;
  filter?: FilterModel;
  fixed?: FilterItem[];
  sort?: SortSpec | null;
  id?: unknown;
  /** More conditions, as a query (searchspec rules the filter model cannot show). */
  extra?: QueryGroup | undefined;
}

export interface Column {
  header: string;
  path: string;
  /** Field name for filters and sorting on the server (gridColumns[].filterField / fieldName). */
  field: string;
}

/** Switchable Pick List tools (Phase 1 feature system). */
export const PICKLIST_FEATURES: FeatureDescriptor[] = [
  {
    name: "typeahead",
    label: "Search as you type",
    description: "Suggestions under the box while typing.",
    options: [
      { key: "max", label: "Suggestions shown", type: "number", default: 20 },
    ],
  },
  {
    name: "dialog",
    label: "Search dialog",
    description: "The 🔍 button: a dialog with columns and paging.",
  },
  {
    name: "filters",
    label: "Filter builder",
    description:
      "In the dialog: conditions on the search fields (field, operator, value; AND / OR) and filter chips.",
  },
  {
    name: "columnFilters",
    label: "Column filters",
    description: "A filter box under each column header in the dialog.",
    default: false,
    fromSchema: (s) =>
      (s.gridSchema as { enableFilters?: boolean } | undefined)?.enableFilters
        ? true
        : undefined,
  },
  {
    name: "sort",
    label: "Sort",
    description: "Click a column header in the dialog to sort by it.",
  },
  {
    name: "recent",
    label: "Recent picks",
    description:
      "The last records picked here, offered when the box is empty (kept in this browser).",
    default: false,
    options: [{ key: "max", label: "How many", type: "number", default: 5 }],
  },
  {
    name: "savedSearches",
    label: "Saved searches",
    description:
      "Save the dialog search (text and filters) under a name (kept in this browser).",
    default: false,
  },
  {
    name: "openRecord",
    label: "Open record",
    description:
      'A button that opens the picked record. Emits "pickListOpen"; with a URL, also opens it.',
    default: false,
    options: [
      {
        key: "url",
        label: "URL",
        type: "text",
        description:
          "Record fields and form data as templates: /records/{{id}}. Empty: only the event.",
      },
      {
        key: "target",
        label: "Open in",
        type: "select",
        default: "_blank",
        choices: [
          { label: "New tab", value: "_blank" },
          { label: "This tab", value: "_self" },
          { label: "App route (the app's router)", value: "route" },
        ],
      },
    ],
    hooks: ["before", "after"],
    params: "params.record (the picked record)",
  },
  {
    name: "createNew",
    label: "Create new",
    description:
      'A "Create new" action in the suggestions and the dialog. Opens the page where records are created (new tab, this tab, the app\'s router or a dialog); when that page reports the saved record, it is picked. Emits "pickListCreate" (payload.pick(record) also sets a record).',
    default: false,
    options: [
      { key: "label", label: "Text", type: "text", default: "Create new" },
      {
        key: "url",
        label: "URL",
        type: "text",
        description: "The page that creates a record, e.g. /accounts/new?name={{text}}&back={{returnUrl}}. {{text}}: what was typed; {{returnUrl}}: this page; form data as {{ data.key }}. vfCreate=<id> is added. Empty: only the event.",
      },
      {
        key: "target",
        label: "Open in",
        type: "select",
        default: "_blank",
        choices: [
          { label: "New tab", value: "_blank" },
          { label: "This tab", value: "_self" },
          { label: "App route (the app's router)", value: "route" },
          { label: "Dialog over the form", value: "dialog" },
        ],
      },
      {
        key: "autoPick",
        label: "Pick the new record when the page reports it",
        type: "boolean",
        default: true,
        description: 'The page calls notifyRecordCreated(record) from @formx/forms-react after saving; works for every "Open in" choice.',
      },
      {
        key: "dialogTitle",
        label: "Dialog title",
        type: "text",
        description: 'For "Dialog over the form". Default: the button text.',
      },
    ],
    hooks: ["before", "after"],
    params: "params.text (what the user typed)",
  },
];

export const configOf = (s: ComponentSchema): PickListConfig =>
  ((s.formx as { picklist?: PickListConfig } | undefined)?.picklist ??
    {}) as PickListConfig;
export const isEmptyValue = (v: unknown) =>
  v === null ||
  v === undefined ||
  v === "" ||
  (Array.isArray(v) && v.length === 0);

export function displayOf(v: unknown, cfg: PickListConfig): string {
  if (isEmptyValue(v)) return "";
  if (Array.isArray(v))
    return v
      .map((x) => displayOf(x, cfg))
      .filter(Boolean)
      .join(", ");
  if (typeof v !== "object") return String(v);
  const o = v as Record<string, unknown>;
  const shown =
    (cfg.displayField ? getPath(o, cfg.displayField) : undefined) ??
    o.relateDisplay ??
    o.name ??
    o.displayName ??
    o.label ??
    o.id;
  return shown === undefined || shown === null || typeof shown === "object"
    ? ""
    : String(shown);
}

const normalize = (v: unknown) =>
  Array.isArray(v)
    ? v.map((x) => (x && typeof x === 'object' ? { ...(x as object), relateDisplay: displayOf(x, {}) } : x))
    : v && typeof v === 'object'
      ? { ...(v as object), relateDisplay: displayOf(v, {}) }
      : v;
const emptyValue = (s: ComponentSchema) => (s.multiple ? [] : null);
const cell = { render: ({ value }: { value: unknown }) => createElement('span', null, displayOf(value, {})) };
// The component loads on first use (Phase 4 `load`); the definition above is all the engine needs.
const load = () => import('./picklist.js').then((m) => ({ default: m.PickList }));

export const picklistComponents = [
  defineComponent({
    type: 'picklist',
    schema: { input: true, label: 'Pick List', key: 'pickList', formx: { picklist: { displayField: 'relateDisplay', idField: 'id', pageSize: 25, minChars: 1 } } },
    emptyValue,
    normalize,
    load,
    features: PICKLIST_FEATURES,
    builder: { title: 'Pick List (lookup)', group: 'advanced', icon: 'search', weight: 5 },
    cell,
  }),
  // host application's type name: same component, same data shape, so stored forms work unchanged.
  defineComponent({ type: 'PickListComponent', schema: { input: true }, emptyValue, normalize, load, features: PICKLIST_FEATURES, cell }),
];
