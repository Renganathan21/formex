import jsonLogic from 'json-logic-js';
import { describe, expect, it } from 'vitest';
import { compileLogic, createFunctionRegistry } from '../src/index.js';

const ops = createFunctionRegistry();
const run = (rule: unknown, data: unknown) => compileLogic(rule, ops).evaluate(data);

/** Rules run through both our compiler and json-logic-js 2.0.5 (what Form.io uses). */
const PARITY: Array<[unknown, unknown]> = [
  [{ '==': [1, '1'] }, null],
  [{ '===': [1, '1'] }, null],
  [{ '!=': [0, false] }, null],
  [{ '!==': [0, false] }, null],
  [{ '!': [[]] }, null],
  [{ '!!': [[0]] }, null],
  [{ '>': [2, 1] }, null],
  [{ '<': [1, 2, 3] }, null],
  [{ '<': [1, 4, 3] }, null],
  [{ '<=': [1, 1, 3] }, null],
  [{ '+': ['1', 2, '3.5'] }, null],
  [{ '+': [] }, null],
  [{ '*': ['2', 3] }, null],
  [{ '-': [5] }, null],
  [{ '-': [5, 2] }, null],
  [{ '/': [7, 2] }, null],
  [{ '%': [7, 2] }, null],
  [{ min: [3, 1, 2] }, null],
  [{ max: [3, 1, 2] }, null],
  [{ cat: ['a', 1, null, 'b'] }, null],
  [{ substr: ['jsonlogic', 4] }, null],
  [{ substr: ['jsonlogic', -5] }, null],
  [{ substr: ['jsonlogic', 1, 3] }, null],
  [{ substr: ['jsonlogic', 4, -2] }, null],
  [{ in: ['Spring', 'Springfield'] }, null],
  [{ in: ['b', ['a', 'b']] }, null],
  [{ merge: [[1, 2], 3, [4, [5]]] }, null],
  [{ if: [true, 'yes', 'no'] }, null],
  [{ if: [[], 'yes', 'no'] }, null],
  [{ if: [false, 1, false, 2, 3] }, null],
  [{ if: [false, 1, false, 2] }, null],
  [{ and: [true, 'a', 3] }, null],
  [{ and: [true, '', 3] }, null],
  [{ or: [false, 0, 'x'] }, null],
  [{ or: [false, 0] }, null],
  [{ var: 'a' }, { a: 1 }],
  [{ var: 'a.b.c' }, { a: { b: { c: 'deep' } } }],
  [{ var: ['missing', 'fallback'] }, { a: 1 }],
  [{ var: 'a.1' }, { a: ['x', 'y'] }],
  [{ var: '' }, { a: 1 }],
  [{ var: 'n' }, { n: null }],
  [{ var: ['n', 'fb'] }, { n: null }],
  [{ missing: ['a', 'b'] }, { a: 1 }],
  [{ missing: { merge: ['a', 'c'] } }, { a: 1 }],
  [{ missing_some: [1, ['a', 'b', 'c']] }, { a: 1 }],
  [{ missing_some: [2, ['a', 'b', 'c']] }, { a: 1 }],
  [{ map: [{ var: 'xs' }, { '*': [{ var: '' }, 2] }] }, { xs: [1, 2, 3] }],
  [{ filter: [{ var: 'xs' }, { '>': [{ var: '' }, 1] }] }, { xs: [1, 2, 3] }],
  [{ reduce: [{ var: 'xs' }, { '+': [{ var: 'current' }, { var: 'accumulator' }] }, 0] }, { xs: [1, 2, 3] }],
  [{ all: [{ var: 'xs' }, { '>': [{ var: '' }, 0] }] }, { xs: [1, 2] }],
  [{ all: [[], { '>': [{ var: '' }, 0] }] }, null],
  [{ some: [{ var: 'xs' }, { '>': [{ var: '' }, 2] }] }, { xs: [1, 3] }],
  [{ none: [{ var: 'xs' }, { '>': [{ var: '' }, 2] }] }, { xs: [1, 3] }],
  [{ map: [{ var: 'rows' }, { var: 'qty' }] }, { rows: [{ qty: 1 }, { qty: 2 }] }],
  [{ '==': [{ var: 'data.status' }, 'approved'] }, { data: { status: 'approved' } }],
  [[1, { var: 'a' }], { a: 2 }],
  [{ cat: [{ var: 'first' }, ' ', { var: 'last' }] }, { first: 'Ada', last: 'L' }],
];

describe('JSON Logic compiler: parity with json-logic-js 2.0.5', () => {
  for (const [rule, data] of PARITY) {
    it(JSON.stringify(rule), () => {
      expect(run(rule, data)).toEqual(jsonLogic.apply(rule as jsonLogic.RulesLogic, data));
    });
  }
});

describe('JSON Logic compiler: Form.io and FormX operations', () => {
  it('runs lodash operators with a _ prefix like Form.io', () => {
    expect(run({ _sumBy: [{ var: 'rows' }, 'amount'] }, { rows: [{ amount: 2 }, { amount: 3 }] })).toBe(5);
    expect(run({ _upperFirst: ['abc'] }, null)).toBe('Abc');
  });

  it('has grid aggregates', () => {
    const d = { lines: [{ amt: 10, cur: 'USD' }, { amt: 5, cur: 'INR' }, { amt: 1, cur: 'USD' }] };
    expect(run({ sum: [{ var: 'lines' }, 'amt'] }, d)).toBe(16);
    expect(run({ avg: [{ var: 'lines' }, 'amt'] }, d)).toBeCloseTo(16 / 3);
    expect(run({ sumIf: [{ var: 'lines' }, 'amt', 'cur', 'USD'] }, d)).toBe(11);
    expect(run({ countIf: [{ var: 'lines' }, 'cur', 'USD'] }, d)).toBe(2);
    expect(run({ maxOf: [{ var: 'lines' }, 'amt'] }, d)).toBe(10);
    expect(run({ distinct: [{ var: 'lines' }, 'cur'] }, d)).toEqual(['USD', 'INR']);
    expect(run({ lookup: [{ var: 'lines' }, 'cur', 'INR', 'amt'] }, d)).toBe(5);
  });

  it('has string and number helpers', () => {
    expect(run({ upper: ['abc'] }, null)).toBe('ABC');
    expect(run({ padStart: ['7', 3, '0'] }, null)).toBe('007');
    expect(run({ round: [2.345, 2] }, null)).toBe(2.35);
    expect(run({ parseNumber: ['1,234.5'] }, null)).toBe(1234.5);
    expect(run({ parseNumber: ['1.234,5', ','] }, null)).toBe(1234.5);
    // Zeros and no-break-space group separators (French / Swiss formatting).
    expect(run({ parseNumber: ['10\u00a0000,05', ','] }, null)).toBe(10000.05);
    expect(run({ parseNumber: ["1'000'000"] }, null)).toBe(1000000);
    expect(run({ parseNumber: ['100.50'] }, null)).toBe(100.5);
  });

  it('has date helpers with Moment semantics for month ends', () => {
    expect(run({ formatDate: [{ addMonths: ['2024-01-31', 1] }, 'YYYY-MM-DD'] }, null)).toBe('2024-02-29');
    expect(run({ diff: ['2024-03-01', '2024-01-31', 'months'] }, null)).toBe(1);
    expect(run({ diff: ['2024-01-10', '2024-01-01', 'days'] }, null)).toBe(9);
    expect(run({ isBefore: ['2024-01-01', '2024-02-01'] }, null)).toBe(true);
    expect(run({ formatDate: ['2024-07-04', 'DD/MM/YYYY [at] HH:mm'] }, null)).toBe('04/07/2024 at 00:00');
  });

  it('records var dependencies, including inside nested operations', () => {
    const c = compileLogic({ '+': [{ var: 'data.a' }, { '*': [{ var: 'row.b' }, 2] }] }, ops);
    expect(c.deps.sort()).toEqual(['data.a', 'row.b']);
    // Inside map, vars are item-relative and are not form dependencies.
    const m = compileLogic({ map: [{ var: 'data.lines' }, { var: 'qty' }] }, ops);
    expect(m.deps).toEqual(['data.lines']);
  });

  it('marks dynamic var paths as depending on everything', () => {
    expect(compileLogic({ var: { cat: ['data.', { var: 'data.key' }] } }, ops).deps).toContain('*');
  });

  it('rejects unknown operations at compile time', () => {
    expect(() => compileLogic({ nope: [1] }, ops)).toThrow(/Unrecognized/);
  });

  it('compiles once: evaluating twice re-uses the closure tree', () => {
    const c = compileLogic({ '+': [{ var: 'a' }, 1] }, ops);
    expect(c.evaluate({ a: 1 })).toBe(2);
    expect(c.evaluate({ a: 41 })).toBe(42);
  });
});
