/**
 * @formx/forms-grid
 *
 * The Data Sheet (`type: "formxDataSheet"`): a virtualised, spreadsheet-style editor for
 * array data with the datagrid's data shape, so any datagrid becomes a sheet by changing
 * its `type`. The datagrid component itself is unchanged.
 */
import { defaultRegistry, ROW_FEATURES, toSetting, type ComponentSchema, type FeatureConfig, type FeatureDescriptor } from '@formx/forms-core';
import { defineComponent, type ReactComponentRegistry } from '@formx/forms-react';
import { DataSheet } from './DataSheet.js';

export const PACKAGE_NAME = '@formx/forms-grid';
export const VERSION = '0.1.0';

export const DATA_SHEET_TYPE = 'formxDataSheet';

/** The component definition: an array component (kind "array") rendered by <DataSheet>. */
type SheetSettings = { allowAdd?: boolean; allowRemove?: boolean; totals?: boolean };
const sheetSettings = (s: ComponentSchema) => ((s.formx as { sheet?: SheetSettings } | undefined)?.sheet ?? {});

/** Data Sheet features: the grid row features (formx.sheet.allowAdd / allowRemove count as Form.io props) and totals. */
const SHEET_FEATURES: FeatureDescriptor[] = [
  ...ROW_FEATURES.filter((f) => f.name !== 'reorder').map((f) => ({
    ...f,
    fromSchema: (s: ComponentSchema): FeatureConfig | undefined => {
      const base = toSetting(f.fromSchema?.(s)) ?? {};
      const allow = f.name === 'add' ? sheetSettings(s).allowAdd : sheetSettings(s).allowRemove;
      const out = allow === false ? { ...base, enabled: false } : base;
      return Object.keys(out).length ? out : undefined;
    },
  })),
  { name: 'sort', label: 'Sort', description: 'Click a header to sort; Shift+click adds a further sort level.' },
  { name: 'filter', label: 'Filters', description: 'The Filters panel, column filters with operators by type, and filter chips.' },
  { name: 'search', label: 'Quick search', description: 'The search box that matches any column.' },
  { name: 'columnMenu', label: 'Column menu', description: 'The ⋮ menu on each header: sort, filter, hide, move, pin, total.' },
  { name: 'hideColumns', label: 'Show / hide columns', description: 'The Columns panel and "Hide column".' },
  { name: 'reorderColumns', label: 'Move columns', description: 'Move left / right in the column menu.' },
  { name: 'resizeColumns', label: 'Resize columns', description: 'Drag a header edge to change a column width.' },
  { name: 'pinColumns', label: 'Pin columns', description: 'Pin columns to the left from the column menu (formx.sheet.pinColumns sets the start).' },
  { name: 'density', label: 'Row density', description: 'Compact / standard / comfortable rows.' },
  { name: 'export', label: 'Export CSV', description: 'Exports the rows in view, in view order.' },
  { name: 'exportExcel', label: 'Export Excel', description: 'Exports the rows in view as .xlsx (numbers stay numbers).' },
  {
    name: 'import',
    label: 'Import CSV / Excel',
    description: 'Import a .csv or .xlsx file after a review of every change. Exports then carry a Row # column so a file comes back to the same rows. Locked cells keep their value; one undo step.',
    default: false,
  },
  { name: 'print', label: 'Print', description: 'Prints the rows in view as a table.' },
  { name: 'groupBy', label: 'Group rows', description: 'Group by a column from the column menu: collapsible group rows with subtotals.' },
  { name: 'checkboxSelection', label: 'Row checkboxes', description: 'A checkbox per row and "check all"; a bar for the checked rows: delete, duplicate, export, custom actions.', default: false },
  { name: 'details', label: 'Row details panel', description: 'A button per row that opens all of its fields (hidden columns included) in a side panel.', default: false },
  {
    name: 'pagination',
    label: 'Pages',
    description: 'Show the rows a page at a time instead of one scrolling list. Totals and exports still cover every page.',
    default: false,
    options: [{ key: 'pageSize', label: 'Rows per page', type: 'number', default: 50 }],
  },
  {
    name: 'actions',
    label: 'Custom actions',
    description: 'Your own toolbar buttons that run JavaScript on the rows.',
    default: false,
    options: [
      {
        key: 'list',
        label: 'Actions',
        type: 'code',
        description: 'JSON list: [{ "label": "Mark paid", "selection": true, "confirm": "Mark the checked rows paid?", "run": "return params.rows.map(r => ({ ...r, paid: true }));" }]. run gets params.rows / params.indexes (checked rows, or every row in view); returning rows writes them back. A sheetAction event reaches the host either way.',
      },
    ],
  },
  {
    name: 'saveView',
    label: 'Remember the view',
    description: "Keeps each user's sort, filters, columns, widths, density and totals in this browser.",
    default: false,
    options: [{ key: 'storageKey', label: 'Storage key', type: 'text', description: 'Default: page path + grid path. Set one to share a view between pages.' }],
  },
  {
    name: 'totals',
    label: 'Totals row',
    description: 'The \u03a3 row under number columns. Leave a column out with formx.sheet.columns.<key>.total = false.',
    fromSchema: (s) => (sheetSettings(s).totals === false ? { enabled: false } : undefined),
  },
];

export const dataSheetComponent = defineComponent({
  type: DATA_SHEET_TYPE,
  kind: 'array',
  schema: {
    ...(defaultRegistry.get('datagrid').schema as Record<string, unknown>),
    type: DATA_SHEET_TYPE,
    label: 'Data Sheet',
    key: 'dataSheet',
    formx: { sheet: { height: 440, rowHeight: 34, pinColumns: 0, totals: true } },
  },
  emptyValue: (s: ComponentSchema) => (s.initEmpty ? [] : [{}]),
  writesEmptyOnLoad: true,
  features: SHEET_FEATURES,
  render: DataSheet,
  builder: { title: 'Data Sheet', group: 'data', icon: 'table', weight: 25 },
});

/** Adds the Data Sheet to a React registry (and the core registry it wraps). */
export function registerDataSheet(registry: ReactComponentRegistry): void {
  registry.register(dataSheetComponent);
}

export { DataSheet, registerSheetAction, type RegisteredSheetAction, type SheetActionContext } from './DataSheet.js';
export { FORMX_SHEET_CSS } from './styles.js';
export * from './model.js';
