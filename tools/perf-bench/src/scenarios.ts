/**
 * Section 13 performance scenarios. One generated grid form is used throughout:
 *
 *   roe                       root number (the exchange-rate "ROE" case)
 *   lines[]                   datagrid, 12 columns:
 *     n1..n6                  plain number inputs
 *     c1..c6                  calculated: value = row.nK * data.roe
 *   total                     calculated: sum of lines[].c1
 *
 * Every scenario ends on a value that can be predicted, so timing stops when the
 * expected value is observed, not after an arbitrary sleep.
 */

export interface GridRow {
  [key: string]: number;
}

export const INPUT_COLS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'] as const;
export const CALC_COLS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] as const;

const inputCols = (pairs: number) => Array.from({ length: pairs }, (_, i) => `n${i + 1}`);

/**
 * The grid form. `pairs` input / calculated column pairs (6 → 12 columns, the budget table;
 * 10 → 20 columns, the section 13 headline). `type` swaps the grid component (the Data Sheet
 * keeps the datagrid's data shape).
 */
export function gridSchema(type = 'datagrid', pairs: number = INPUT_COLS.length): object {
  const ins = inputCols(pairs);
  const inputs = ins.map((k) => ({ type: 'number', key: k, label: k.toUpperCase(), input: true }));
  const calcs = ins.map((k, i) => ({
    type: 'number',
    key: `c${i + 1}`,
    label: `C${i + 1}`,
    input: true,
    calculateValue: `value = (row.${k} || 0) * (data.roe || 1);`,
  }));
  return {
    display: 'form',
    components: [
      { type: 'number', key: 'roe', label: 'ROE', input: true },
      { type, key: 'lines', label: 'Lines', input: true, components: [...inputs, ...calcs] },
      { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: "value = _.sumBy(data.lines, 'c1');" },
    ],
  };
}

export function gridRows(count: number, pairs: number = INPUT_COLS.length): GridRow[] {
  return Array.from({ length: count }, (_, i) => {
    const row: GridRow = {};
    inputCols(pairs).forEach((k, j) => (row[k] = ((i + j) % 10) + 1));
    return row;
  });
}

/** Expected total = sum of n1 × roe. */
export function expectedTotal(rows: GridRow[], roe: number): number {
  return rows.reduce((s, r) => s + (r.n1 ?? 0) * roe, 0);
}

export type ScenarioKind = 'initialRender' | 'editCell' | 'bulkRoe' | 'filter' | 'memory';

export interface Scenario {
  id: string;
  kind: ScenarioKind;
  label: string;
  rows: number;
  /** Input / calculated column pairs (default 6: 12 columns). */
  pairs?: number;
  /** Section 13 target in ms (or MB for memory). Undefined for curve points without a budget. */
  targetMs?: number;
  targetMb?: number;
}

export const SCENARIOS: Scenario[] = [
  // Curve points that check the "stock freezes at ~150 rows" claim in section 13.
  { id: 'render-150', kind: 'initialRender', label: 'Initial render, 150 rows × 12 cols, 6 calculated', rows: 150 },
  { id: 'render-300', kind: 'initialRender', label: 'Initial render, 300 rows × 12 cols, 6 calculated', rows: 300 },
  // Section 13 budget table.
  { id: 'render-1000', kind: 'initialRender', label: 'Initial render, 1,000 rows × 12 cols, 6 calculated', rows: 1000, targetMs: 800 },
  { id: 'edit-cell-1000', kind: 'editCell', label: 'Edit one cell, column-sum footer updates (1,000 rows)', rows: 1000, targetMs: 50 },
  { id: 'bulk-roe-600', kind: 'bulkRoe', label: 'Bulk update 600 rows (ROE case)', rows: 600, targetMs: 150 },
  { id: 'filter-5000', kind: 'filter', label: 'Filter 5,000 rows by text', rows: 5000, targetMs: 100 },
  { id: 'memory-5000', kind: 'memory', label: 'Memory, 5,000 rows', rows: 5000, targetMb: 150 },
];

/** Section 13 headline and the acceptance checklist's "5,000-row grid meets budgets" (FormX only). */
export const LARGE_SCENARIOS: Scenario[] = [
  { id: 'render-5000x20', kind: 'initialRender', label: 'Initial render, 5,000 rows × 20 cols, 10 calculated', rows: 5000, pairs: 10, targetMs: 1000 },
  { id: 'edit-cell-5000x20', kind: 'editCell', label: 'Edit one cell, footer updates (5,000 rows × 20 cols)', rows: 5000, pairs: 10, targetMs: 50 },
  // No spec budget (section 13 sets one for 600 rows); shown to see how bulk updates scale.
  { id: 'bulk-roe-5000', kind: 'bulkRoe', label: 'Bulk update 5,000 rows (ROE case), no budget', rows: 5000 },
];
