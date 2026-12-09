import { describe, expect, it } from 'vitest';
import type { ComponentSchema } from '@formx/forms-core';
import { columnKind, columnsOf, describeCondition, isComplete, matches, newCondition, OPERATORS, viewOrder, type FilterItem, type FilterModel } from '../src/index.js';

const cols = columnsOf([
  { type: 'textfield', key: 'name', label: 'Name', input: true },
  { type: 'number', key: 'qty', label: 'Qty', input: true },
  { type: 'datetime', key: 'due', label: 'Due', input: true, enableTime: false },
  { type: 'checkbox', key: 'paid', label: 'Paid', input: true },
  { type: 'select', key: 'status', label: 'Status', input: true, dataSrc: 'values', data: { values: [{ label: 'Open', value: 'open' }, { label: 'Hold', value: 'hold' }, { label: 'Closed', value: 'closed' }] } },
] as ComponentSchema[]);
const col = (k: string) => cols.find((c) => c.key === k)!;
const rows = [
  { name: 'Alpha Re', qty: 5, due: '2026-01-10', paid: true, status: 'open' },
  { name: 'Beta Insurance', qty: 12, due: '2026-03-01', paid: false, status: 'hold' },
  { name: 'Gamma Re', qty: 12, due: '', paid: false, status: 'closed' },
  { name: 'alpha two', qty: null, due: '2026-02-15T10:00:00Z', paid: true, status: 'open' },
];
const at = (r: Record<string, unknown> | undefined, k: string) => r?.[k];
const f = (key: string, op: FilterItem['op'], value?: unknown, value2?: unknown): FilterItem => ({ id: key + op, key, op, value, value2 });
const run = (items: FilterItem[], logic: FilterModel['logic'] = 'and') => viewOrder(rows, cols, null, '', at, { items, logic });

describe('column kinds and operators', () => {
  it('maps editors to kinds with their own operator lists', () => {
    expect(['name', 'qty', 'due', 'paid', 'status'].map((k) => columnKind(col(k)))).toEqual(['text', 'number', 'date', 'boolean', 'choice']);
    expect(OPERATORS.number.map((o) => o.op)).toContain('between');
    expect(newCondition(col('status')).op).toBe('is');
  });

  it('a condition applies only once it has its values', () => {
    expect(isComplete(f('name', 'contains', ''), col('name'))).toBe(false);
    expect(isComplete(f('name', 'isEmpty'), col('name'))).toBe(true);
    expect(isComplete(f('qty', 'between', 1), col('qty'))).toBe(false);
    expect(isComplete(f('status', 'isAnyOf', []), col('status'))).toBe(false);
    // Incomplete conditions are ignored, not "match nothing".
    expect(run([f('name', 'contains', '')])).toEqual([0, 1, 2, 3]);
  });
});

describe('matching', () => {
  it('text: case-insensitive contains / starts / equals / empty', () => {
    expect(run([f('name', 'contains', 'ALPHA')])).toEqual([0, 3]);
    expect(run([f('name', 'notContains', 're')])).toEqual([1, 3]);
    expect(run([f('name', 'startsWith', 'beta')])).toEqual([1]);
    expect(run([f('name', 'equals', 'gamma re')])).toEqual([2]);
  });

  it('number: comparisons, between (either order), empty', () => {
    expect(run([f('qty', '>', 5)])).toEqual([1, 2]);
    expect(run([f('qty', '<=', '5')])).toEqual([0]);
    expect(run([f('qty', 'between', 13, 4)])).toEqual([0, 1, 2]);
    expect(run([f('qty', 'isEmpty')])).toEqual([3]);
    expect(matches(12, f('qty', '!=', 5), col('qty'))).toBe(true);
  });

  it('date: on / before / after / between by day, datetimes included', () => {
    expect(run([f('due', 'on', '2026-02-15')])).toEqual([3]);
    expect(run([f('due', 'before', '2026-02-01')])).toEqual([0]);
    expect(run([f('due', 'between', '2026-02-01', '2026-03-31')])).toEqual([1, 3]);
    expect(run([f('due', 'isEmpty')])).toEqual([2]);
  });

  it('boolean and choice', () => {
    expect(run([f('paid', 'isTrue')])).toEqual([0, 3]);
    expect(run([f('status', 'is', 'open')])).toEqual([0, 3]);
    expect(run([f('status', 'isNot', 'open')])).toEqual([1, 2]);
    expect(run([f('status', 'isAnyOf', ['hold', 'closed'])])).toEqual([1, 2]);
  });

  it('AND / OR', () => {
    expect(run([f('qty', '=', 12), f('status', 'is', 'hold')])).toEqual([1]);
    expect(run([f('qty', '=', 12), f('paid', 'isTrue')], 'or')).toEqual([0, 1, 2, 3]);
    expect(run([f('qty', '=', 5), f('status', 'is', 'closed')], 'or')).toEqual([0, 2]);
  });
});

describe('sorting with several levels', () => {
  it('breaks ties with the next level, then the stored order; empties last', () => {
    expect(viewOrder(rows, cols, [{ key: 'qty', dir: 'desc' }, { key: 'name', dir: 'asc' }], '', at)).toEqual([1, 2, 0, 3]);
    expect(viewOrder(rows, cols, [{ key: 'qty', dir: 'desc' }, { key: 'name', dir: 'desc' }], '', at)).toEqual([2, 1, 0, 3]);
    // The single-sort signature still works.
    expect(viewOrder(rows, cols, { key: 'qty', dir: 'asc' }, '', at)).toEqual([0, 1, 2, 3]);
  });

  it('filter + search + sort compose', () => {
    expect(viewOrder(rows, cols, [{ key: 'name', dir: 'desc' }], 're', at, { items: [f('paid', 'isFalse')], logic: 'and' })).toEqual([2]);
  });
});

describe('chips', () => {
  it('describes conditions with labels', () => {
    expect(describeCondition(f('qty', 'between', 1, 9), col('qty'))).toBe('Qty between 1 and 9');
    expect(describeCondition(f('status', 'isAnyOf', ['open', 'hold']), col('status'))).toBe('Status is any of Open, Hold');
    expect(describeCondition(f('name', 'isEmpty'), col('name'))).toBe('Name is empty');
  });
});
