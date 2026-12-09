import { describe, expect, it } from 'vitest';
import { columnsOf, formatDate, formatValue, move, parseText, parseTSV, planPaste, single, toTSV, viewOrder, virtualWindow, type SheetColumn } from '../src/model.js';

const cols = columnsOf([
  { type: 'textfield', key: 'name', label: 'Name', input: true },
  { type: 'number', key: 'amt', label: 'Amount', input: true, decimalLimit: 2, requireDecimal: true, delimiter: true },
  { type: 'checkbox', key: 'ok', label: 'OK', input: true },
  { type: 'select', key: 'st', label: 'Status', input: true, dataSrc: 'values', data: { values: [{ label: 'Open', value: 'open' }, { label: 'Closed', value: 'closed' }] } },
  { type: 'columns', key: 'cols', input: false, columns: [{ components: [{ type: 'datetime', key: 'when', label: 'When', input: true, format: 'dd-MM-yyyy' }] }] },
  { type: 'htmlelement', key: 'html', input: false },
  { type: 'textfield', key: 'secret', label: 'Secret', input: true, hidden: true },
  { type: 'PickListComponent', key: 'acct', label: 'Account', input: true },
]);
const col = (key: string) => cols.find((c) => c.key === key) as SheetColumn;

describe('columns', () => {
  it('flattens layout, skips content and statically hidden columns, picks editors', () => {
    expect(cols.map((c) => [c.key, c.editor])).toEqual([
      ['name', 'text'],
      ['amt', 'number'],
      ['ok', 'checkbox'],
      ['st', 'select'],
      ['when', 'date'],
      ['acct', 'popover'],
    ]);
  });
});

describe('formatting and parsing', () => {
  it('numbers: delimiter, fixed decimals, grouping and accounting negatives on input', () => {
    expect(formatValue(1234.5, col('amt'))).toBe('1,234.50');
    expect(parseText('1,234.567', col('amt'))).toEqual({ ok: true, value: 1234.57 });
    expect(parseText('(12)', col('amt'))).toEqual({ ok: true, value: -12 });
    expect(parseText('$ 5', col('amt'))).toEqual({ ok: true, value: 5 });
    expect(parseText('', col('amt'))).toEqual({ ok: true, value: null });
    expect(parseText('abc', col('amt')).ok).toBe(false);
  });
  it('selects match labels or values; dates follow the column format', () => {
    expect(parseText('closed', col('st'))).toEqual({ ok: true, value: 'closed' });
    expect(parseText('Open', col('st'))).toEqual({ ok: true, value: 'open' });
    expect(formatValue('open', col('st'))).toBe('Open');
    expect(parseText('01-03-2026', col('when'))).toEqual({ ok: true, value: '2026-03-01T00:00:00' });
    expect(formatValue('2026-03-01T00:00:00', col('when'))).toBe('01-03-2026');
    expect(formatDate('2026-03-01T15:04:00', 'dd-MM-yyyy hh:mm a')).toBe('01-03-2026 03:04 PM');
  });
  it('objects (PickList) show relateDisplay; checkboxes accept yes / x / 1', () => {
    expect(formatValue({ id: 1, relateDisplay: 'Acme' }, col('acct'))).toBe('Acme');
    expect(parseText('x', col('ok'))).toEqual({ ok: true, value: true });
    expect(parseText('no', col('ok'))).toEqual({ ok: true, value: false });
  });
});

describe('selection and keyboard movement', () => {
  it('moves, clamps, extends with shift and wraps with tab', () => {
    const s = single(0, 0);
    expect(move(s, 'up', 10, 4).focus).toEqual({ row: 0, col: 0 });
    expect(move(s, 'right', 10, 4, true)).toEqual({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 1 } });
    expect(move(single(0, 3), 'next', 10, 4).focus).toEqual({ row: 1, col: 0 });
    expect(move(single(1, 0), 'prev', 10, 4).focus).toEqual({ row: 0, col: 3 });
    expect(move(single(2, 2), 'bottom', 10, 4).focus).toEqual({ row: 9, col: 2 });
    expect(move(single(2, 2), 'pageDown', 10, 4, false, 5).focus).toEqual({ row: 7, col: 2 });
  });
});

describe('clipboard', () => {
  it('round-trips Excel TSV with quotes, tabs and newlines inside cells', () => {
    const m = [['a', 'b\tc'], ['line1\nline2', 'say "hi"']];
    expect(parseTSV(toTSV(m))).toEqual(m);
    expect(parseTSV('1\t2\r\n3\t4\r\n')).toEqual([['1', '2'], ['3', '4']]);
  });
  it('a single value fills the selection; a block pastes from its top-left and reports rows needed', () => {
    expect(planPaste([['x']], { r0: 1, r1: 2, c0: 0, c1: 1 }, 4).cells).toHaveLength(4);
    const p = planPaste([['1', '2'], ['3', '4'], ['5', '6']], { r0: 8, r1: 8, c0: 3, c1: 3 }, 4);
    expect(p.rowsNeeded).toBe(11);
    expect(p.cells.every((c) => c.col === 3)).toBe(true); // column 4 is past the last column
  });
});

describe('view and virtual window', () => {
  const rows = [{ name: 'b', amt: 2 }, { name: 'a', amt: null }, { name: 'c', amt: 1 }];
  const get = (r: Record<string, unknown> | undefined, k: string) => r?.[k];
  it('sorts the view (empties last) and filters on displayed text without touching data', () => {
    expect(viewOrder(rows, cols, { key: 'amt', dir: 'asc' }, '', get)).toEqual([2, 0, 1]);
    expect(viewOrder(rows, cols, { key: 'amt', dir: 'desc' }, '', get)).toEqual([0, 2, 1]);
    expect(viewOrder(rows, cols, null, 'A', get)).toEqual([1]);
    expect(rows[0]!.name).toBe('b');
  });
  it('renders only the visible slice plus overscan', () => {
    expect(virtualWindow(0, 400, 34, 10_000, 8)).toEqual({ start: 0, end: 21 });
    expect(virtualWindow(34 * 5000, 400, 34, 10_000, 8)).toEqual({ start: 4992, end: 5021 });
    expect(virtualWindow(0, 400, 34, 0)).toEqual({ start: 0, end: 0 });
  });
});
