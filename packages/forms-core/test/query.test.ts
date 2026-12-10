import { describe, expect, it } from 'vitest';
import { andQueries, fieldColumns, filterValues, fromQueryBuilder, toQueryBuilder, toWhere, type QueryField } from '../src/grid.js';

// host application searchspec fields (react-querybuilder).
const fields: QueryField[] = [
  { name: 'account.account_name', label: 'Client Name', inputType: 'text' },
  { name: 'account.limit', label: 'Limit', inputType: 'number' },
  { name: 'account.created_on', label: 'Created', inputType: 'datetime-local' },
  { name: 'account.type', label: 'Type', valueEditorType: 'select', values: [{ name: 'B', label: 'Broker' }, { name: 'C', label: 'Cedant' }] },
];
const columns = fieldColumns(fields);

describe('search queries', () => {
  it('search fields become filter columns by type', () => {
    expect(columns.map((c) => c.editor)).toEqual(['text', 'number', 'date', 'select']);
    expect(columns[3]!.options).toEqual([{ label: 'Broker', value: 'B' }, { label: 'Cedant', value: 'C' }]);
  });

  it('reads a searchspec query: placeholders become empty conditions, unknown rules are kept aside', () => {
    const { filter, rest } = fromQueryBuilder(
      {
        combinator: 'AND',
        rules: [
          { field: 'account.account_name', operator: '=', value: '' },
          { field: 'account.limit', operator: '>=', value: 100 },
          { combinator: 'and', rules: [{ field: 'account.type', operator: 'in', value: 'B,C' }] },
          { combinator: 'or', rules: [{ field: 'x', operator: '=', value: 1 }] },
          { field: 'account.account_name', operator: 'doesNotBeginWith', value: 'z' },
          { field: 'unknown', operator: '=', value: '' },
        ],
      },
      columns,
    );
    expect(filter.logic).toBe('and');
    expect(filter.items.map((i) => [i.key, i.op, i.value])).toEqual([
      ['account.account_name', 'equals', undefined],
      ['account.limit', '>=', 100],
      ['account.type', 'isAnyOf', ['B', 'C']],
    ]);
    expect(rest).toHaveLength(2);
  });

  it('writes SQL the way host application does: LOWER() for text, date() for datetime-local, quotes escaped', () => {
    const q = toQueryBuilder(
      {
        logic: 'and',
        items: [
          { id: '1', key: 'account.account_name', op: 'contains', value: "O'Brien Re " },
          { id: '2', key: 'account.limit', op: 'between', value: 10, value2: 20 },
          { id: '3', key: 'account.created_on', op: 'on', value: '2026-03-01T10:00:00+05:30' },
          { id: '4', key: 'account.type', op: 'isAnyOf', value: ['B', 'C'] },
          { id: '5', key: 'account.limit', op: 'isEmpty' },
          { id: '6', key: 'account.account_name', op: 'equals', value: '' }, // incomplete: left out
        ],
      },
      columns,
    );
    expect(toWhere(q, { fields })).toBe(
      "(LOWER(account.account_name) LIKE '%o''brien re%' and account.limit BETWEEN 10 AND 20 and date(account.created_on) = '2026-03-01' and account.type IN ('B', 'C') and account.limit IS NULL)",
    );
  });

  it('empty queries give 1=1; groups nest; unsafe field names are dropped', () => {
    expect(toWhere({ combinator: 'and', rules: [] })).toBe('1=1');
    const q = andQueries(
      { combinator: 'and', rules: [{ field: 'country', operator: '=', value: 'IN' }] },
      { combinator: 'or', rules: [{ field: 'a', operator: '=', value: 1 }, { field: 'b', operator: '=', value: 'x' }] },
      { combinator: 'and', rules: [] },
    );
    expect(toWhere(q)).toBe("(country = 'IN' and (a = 1 or b = 'x'))");
    expect(toWhere({ combinator: 'and', rules: [{ field: 'a; DROP TABLE x', operator: '=', value: 1 }] })).toBe('1=1');
  });

  it('round-trips the filter model through a react-querybuilder query', () => {
    const filter = { logic: 'or' as const, items: [{ id: 'a', key: 'account.limit', op: '<' as const, value: 5 }, { id: 'b', key: 'account.type', op: 'is' as const, value: 'C' }] };
    const back = fromQueryBuilder(toQueryBuilder(filter, columns), columns).filter;
    expect(back.logic).toBe('or');
    expect(back.items.map((i) => [i.key, i.op, i.value])).toEqual([['account.limit', '<', 5], ['account.type', 'is', 'C']]);
  });

  it('one value per field for API params', () => {
    expect(
      filterValues(
        { logic: 'and', items: [{ id: '1', key: 'account.type', op: 'isAnyOf', value: ['B', 'C'] }, { id: '2', key: 'account.limit', op: 'between', value: 1, value2: 9 }] },
        columns,
      ),
    ).toEqual({ 'account.type': 'B,C', 'account.limit': '1,9' });
  });
});
