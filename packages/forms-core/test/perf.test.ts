import { describe, expect, it } from 'vitest';
import { createFormEngine, type FormSchema } from '../src/index.js';

/**
 * Headless timing of the section 13 grid (same shape as tools/perf-bench): 12 columns,
 * 6 calculated from row × data.roe, and a footer total. This measures the core only
 * (no rendering, no CPU throttle), so the limits are loose regression guards, not the
 * section 13 budgets; those are checked in the browser bench in phase 3.
 */
const INPUTS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'];
const schema: FormSchema = {
  components: [
    { type: 'number', key: 'roe', label: 'ROE', input: true },
    {
      type: 'datagrid', key: 'lines', label: 'Lines', input: true,
      components: [
        ...INPUTS.map((k) => ({ type: 'number', key: k, label: k, input: true })),
        ...INPUTS.map((k, i) => ({ type: 'number', key: `c${i + 1}`, label: `c${i + 1}`, input: true, calculateValue: `value = (row.${k} || 0) * (data.roe || 1);` })),
      ],
    },
    { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: "value = _.sumBy(data.lines, 'c1');" },
  ],
};
const rows = (n: number) => Array.from({ length: n }, (_, i) => Object.fromEntries(INPUTS.map((k, j) => [k, ((i + j) % 10) + 1])));
const time = (fn: () => void) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};

describe('core timing, 1,000 rows × 12 columns (headless, unthrottled)', () => {
  it('loads, edits a cell and bulk-updates the ROE', () => {
    let engine!: ReturnType<typeof createFormEngine>;
    const load = time(() => {
      engine = createFormEngine(schema, { data: { roe: 1, lines: rows(1000) } });
    });
    const expected = rows(1000).reduce((s, r) => s + (r.n1 as number), 0);
    expect(engine.getValue('total')).toBe(expected);

    // Best of three: the test runs beside every other package's suite, and a run that loses
    // the CPU to them says nothing about the engine.
    const edit = Math.min(...[997, 998, 999].map((v) => time(() => engine.setValue('lines[500].n1', v))));
    expect(engine.getValue('lines[500].c1')).toBe(999);

    const bulk = Math.min(...[4, 3, 2].map((v) => time(() => engine.setValue('roe', v))));
    expect(engine.getValue('lines[999].c6')).toBe((((999 + 5) % 10) + 1) * 2);

    console.log(`[core timing] load ${load.toFixed(0)} ms · edit cell ${edit.toFixed(1)} ms · bulk ROE ${bulk.toFixed(1)} ms`);
    expect(load).toBeLessThan(2000);
    expect(edit).toBeLessThan(300);
    expect(bulk).toBeLessThan(800);
  });
});
