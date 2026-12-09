import { getIn, parsePath, type ColumnKind, type FilterItem, type FilterModel, type SheetColumn } from '@formx/forms-core';
import { activeConditions, filterValues, rowPasses, toQueryBuilder, toWhere } from '@formx/forms-core/grid';

/** Select filters' query part (the grids' filter model): loaded only by forms that use them. */
const KIND_OF: Record<string, ColumnKind> = {
  contains: 'text', notContains: 'text', equals: 'text', notEquals: 'text', startsWith: 'text', endsWith: 'text',
  '=': 'number', '!=': 'number', '>': 'number', '>=': 'number', '<': 'number', '<=': 'number', between: 'number',
  on: 'date', before: 'date', after: 'date',
  isTrue: 'boolean', isFalse: 'boolean',
};

export function resolveFilters(items: FilterItem[]): { active: boolean; vars: Record<string, string>; passes: (item: unknown) => boolean } {
  const columns: SheetColumn[] = items.map((it) => ({
    key: it.key,
    label: it.key,
    schema: { type: 'textfield', key: it.key, label: it.key, input: true },
    editor: 'text',
    width: 120,
    align: 'left',
    kind: KIND_OF[it.op] ?? 'choice',
  }));
  const model: FilterModel = { items, logic: 'and' };
  const conds = activeConditions(model, columns);
  const query = toQueryBuilder(model, columns);
  const vars: Record<string, string> = { where: toWhere(query), filter: JSON.stringify(query) };
  for (const [k, v] of Object.entries(filterValues(model, columns))) vars[`filter.${k}`] = v;
  const valueAt = (row: Record<string, unknown> | undefined, k: string) => getIn(row, parsePath(k));
  return {
    active: conds.length > 0,
    vars,
    passes: (item: unknown) => !conds.length || rowPasses((item && typeof item === 'object' ? item : { value: item }) as Record<string, unknown>, conds, 'and', valueAt),
  };
}
