import { describe, expect, it } from 'vitest';
import { buildTreeRows, filterTree, flattenTree, parentIds, rollup } from '../src/grid.js';

const nested = [
  { name: 'Assets', children: [{ name: 'Cash', amount: 100 }, { name: 'Bank', children: [{ name: 'Current', amount: 250 }, { name: 'Savings', amount: 650 }] }] },
  { name: 'Liabilities', children: [{ name: 'Loan', amount: 400 }] },
  { name: 'Notes' },
];

describe('tree rows', () => {
  it('builds nested data with depths and position ids; flattens only what is expanded', () => {
    const roots = buildTreeRows(nested);
    expect(roots.map((r) => r.id)).toEqual(['0', '1', '2']);
    expect(roots[0]!.children[1]!.children[1]!.id).toBe('0.1.1');
    expect(flattenTree(roots, new Set()).map((r) => r.node.row.name)).toEqual(['Assets', 'Liabilities', 'Notes']);
    const open = flattenTree(roots, new Set(['0', '0.1']));
    expect(open.map((r) => `${'-'.repeat(r.node.depth)}${r.node.row.name}`)).toEqual(['Assets', '-Cash', '-Bank', '--Current', '--Savings', 'Liabilities', 'Notes']);
    expect(open.map((r) => `${r.pos}/${r.size}`).slice(0, 3)).toEqual(['1/3', '1/2', '2/2']);
    expect([...parentIds(roots)]).toEqual(['0', '0.1', '1']);
  });

  it('builds flat data by parent id, ignoring loops and missing parents', () => {
    const roots = buildTreeRows(
      [
        { id: 'a', parent: null, n: 'A' },
        { id: 'b', parent: 'a', n: 'B' },
        { id: 'c', parent: 'b', n: 'C' },
        { id: 'x', parent: 'nope', n: 'X' },
        { id: 'l1', parent: 'l2', n: 'L1' },
        { id: 'l2', parent: 'l1', n: 'L2' },
      ],
      { idKey: 'id', parentKey: 'parent' },
    );
    expect(roots.map((r) => r.row.n)).toEqual(['A', 'X', 'L2']);
    expect(roots[0]!.children[0]!.children[0]!.depth).toBe(2);
  });

  it('rolls values up to parents; filtering keeps the parents of matches and opens them', () => {
    const roots = buildTreeRows(nested);
    const sums = rollup(roots, (r) => (r as { amount?: number }).amount, 'sum');
    expect([sums.get('0'), sums.get('0.1'), sums.get('1'), sums.get('2')]).toEqual([1000, 900, 400, null]);
    expect(rollup(roots, (r) => (r as { amount?: number }).amount, 'count').get('0')).toBe(3);
    expect(rollup(roots, (r) => (r as { amount?: number }).amount, 'max').get('0')).toBe(650);
    const { roots: kept, open } = filterTree(roots, (r) => String(r.name).includes('Sav'));
    expect(flattenTree(kept, open).map((r) => r.node.row.name)).toEqual(['Assets', 'Bank', 'Savings']);
  });
});
