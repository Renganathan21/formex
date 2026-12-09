import { describe, expect, it, vi } from 'vitest';
import { createFormEngine, process, stripDefaults, loadForm, type ComponentSchema, type FormSchema } from '../src/index.js';

const lineGrid = (extra: Partial<ComponentSchema> = {}): FormSchema => ({
  components: [
    { type: 'number', key: 'rate', label: 'Rate', input: true },
    {
      type: 'datagrid', key: 'lines', label: 'Lines', input: true,
      components: [
        { type: 'number', key: 'qty', label: 'Qty', input: true },
        { type: 'number', key: 'amount', label: 'Amount', input: true, calculateValue: 'value = (row.qty || 0) * (data.rate || 1);', ...extra },
      ],
    },
    { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: "value = _.sumBy(data.lines, 'amount');" },
  ],
});

describe('grids: row calculations and totals', () => {
  it('row calc reads row, total reads data; both update after add, remove and reorder', () => {
    const engine = createFormEngine(lineGrid(), { data: { rate: 2, lines: [{ qty: 1 }, { qty: 2 }, { qty: 3 }] } });
    expect(engine.getValue('lines[1].amount')).toBe(4);
    expect(engine.getValue('total')).toBe(12);

    engine.addRow('lines', { qty: 10 });
    expect(engine.getValue('lines[3].amount')).toBe(20);
    expect(engine.getValue('total')).toBe(32);

    // Patch item 4: deleting and reordering rows recalculate (stock Form.io left stale totals).
    engine.removeRow('lines', 0);
    expect(engine.getValue('total')).toBe(30);
    expect(engine.getValue('lines[0].qty')).toBe(2);

    engine.moveRow('lines', 2, 0);
    expect(engine.getValue('lines[0].qty')).toBe(10);
    expect(engine.getValue('total')).toBe(30);
  });

  it('a global dependency recalculates the whole column; a row edit only its row', () => {
    const engine = createFormEngine(lineGrid(), { data: { rate: 1, lines: [{ qty: 1 }, { qty: 2 }] } });
    engine.setValue('rate', 3);
    expect(engine.getData().lines).toEqual([{ qty: 1, amount: 3 }, { qty: 2, amount: 6 }]);
    engine.setValue('lines[0].qty', 5);
    expect(engine.getValue('lines[0].amount')).toBe(15);
    expect(engine.getValue('total')).toBe(21);
  });

  it('batch() applies many changes in one cycle and one change event', () => {
    const engine = createFormEngine(lineGrid(), { data: { rate: 1, lines: [{ qty: 1 }, { qty: 1 }, { qty: 1 }] } });
    const onChange = vi.fn();
    engine.on('change', onChange);
    engine.batch(() => {
      for (let i = 0; i < 3; i++) engine.setValue(`lines[${i}].qty`, 10);
      engine.setValue('rate', 2);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(engine.getValue('total')).toBe(60);
    const changed = (onChange.mock.calls[0]![0] as { changed: string[] }).changed;
    expect(changed).toEqual(expect.arrayContaining(['lines[0].qty', 'lines[2].amount', 'rate', 'total']));
  });

  it('incremental recalculation gives the same data as a full recalculation', () => {
    const engine = createFormEngine(lineGrid(), { data: { rate: 1, lines: Array.from({ length: 20 }, (_, i) => ({ qty: i })) } });
    const edits: Array<[string, number]> = [['lines[3].qty', 7], ['rate', 4], ['lines[19].qty', 2], ['lines[0].qty', 9]];
    for (const [p, v] of edits) engine.setValue(p, v);
    const incremental = structuredClone(engine.getData());
    engine.recalculate();
    expect(engine.getData()).toEqual(incremental);
  });
});

describe('nesting', () => {
  it('grid inside container inside grid: paths, errors and rows[] are correct at depth 3', () => {
    const f: FormSchema = {
      components: [{
        type: 'datagrid', key: 'orders', label: 'Orders', input: true, components: [{
          type: 'container', key: 'detail', label: 'Detail', input: true, components: [{
            type: 'datagrid', key: 'items', label: 'Items', input: true, components: [
              { type: 'textfield', key: 'sku', label: 'SKU', input: true, validate: { required: true } },
              { type: 'textfield', key: 'trace', label: 'Trace', input: true, calculateValue: "value = rowIndexes.join('/') + ':' + (rows[2] && rows[2].ref);" },
            ],
          }],
        }, { type: 'textfield', key: 'ref', label: 'Ref', input: true }],
      }],
    };
    const engine = createFormEngine(f, { data: { orders: [{ ref: 'A', detail: { items: [{ sku: 'x' }, {}] } }] } });
    expect(engine.getValue('orders[0].detail.items[1].trace')).toBe('1/0:A');
    const errors = engine.validate();
    expect(errors.map((e) => e.formattedKeyOrPath)).toEqual(['orders[0].detail.items[1].sku']);
    expect(errors[0]!.path).toEqual(['orders', 0, 'detail', 'items', 1, 'sku']);
    expect(errors[0]!.context.index).toBe(1);
  });

  it('nested form: child calculations see child data; parent sees data.child.data', () => {
    const f: FormSchema = {
      components: [
        { type: 'number', key: 'x', label: 'X', input: true },
        { type: 'form', key: 'child', label: 'Child', input: true, components: [
          { type: 'number', key: 'x', label: 'Inner X', input: true },
          { type: 'number', key: 'double', label: 'Double', input: true, calculateValue: 'value = (data.x || 0) * 2;' },
        ] },
        { type: 'number', key: 'fromChild', label: 'From child', input: true, calculateValue: 'value = data.child && data.child.data.double;' },
      ],
    };
    const engine = createFormEngine(f, { data: { x: 100, child: { data: { x: 3 } } } });
    expect(engine.getValue('child.data.double')).toBe(6);
    expect(engine.getValue('fromChild')).toBe(6);
  });
});

describe('the same rule as JS, JSON Logic and $expr gives the same result in every slot', () => {
  const variants = {
    js: { calc: 'value = data.a * 2;', show: 'show = data.a > 1;', valid: 'valid = data.a < 5 ? true : "too big";', def: 'value = 7;' },
    jsonlogic: {
      calc: { '*': [{ var: 'data.a' }, 2] },
      show: { '>': [{ var: 'data.a' }, 1] },
      valid: { if: [{ '<': [{ var: 'data.a' }, 5] }, true, 'too big'] },
      def: { '+': [3, 4] },
    },
    expr: {
      calc: { $expr: { lang: 'js', code: 'data.a * 2' } },
      show: { $expr: { lang: 'jsonlogic', logic: { '>': [{ var: 'data.a' }, 1] } } },
      valid: { $expr: { lang: 'js', code: 'data.a < 5 ? true : "too big"' } },
      def: { $expr: { lang: 'js', code: '3 + 4' } },
    },
  };

  for (const [name, v] of Object.entries(variants)) {
    it(name, () => {
      const isJs = name === 'js';
      const f: FormSchema = {
        components: [
          { type: 'number', key: 'a', label: 'A', input: true, ...(isJs ? { validate: { custom: v.valid as string } } : { validate: { json: v.valid } }) },
          { type: 'number', key: 'b', label: 'B', input: true, calculateValue: v.calc as never },
          { type: 'number', key: 'd', label: 'D', input: true, customDefaultValue: v.def as never },
          { type: 'textfield', key: 'c', label: 'C', input: true, ...(isJs ? { customConditional: v.show as string } : { conditional: { json: v.show } }) },
          {
            type: 'textfield', key: 'e', label: 'E', input: true,
            logic: [{ name: 'l', trigger: isJs ? { type: 'javascript', javascript: `result = ${'data.a > 1'};` } : { type: 'json', json: (v.show as { $expr?: { logic: unknown } }).$expr?.logic ?? v.show }, actions: [{ name: 'p', type: 'property', property: { label: 'Label', value: 'label', type: 'string' }, text: 'on' }] }],
          },
        ],
      };
      const engine = createFormEngine(f, { data: { a: 6 } });
      expect(engine.getValue('b')).toBe(12);
      expect(engine.getValue('d')).toBe(7);
      expect(engine.isVisible('c')).toBe(true);
      expect(engine.getField('e')?.schema.label).toBe('on');
      expect(engine.validate().map((e) => e.message)).toEqual(['too big']);
      engine.setValue('a', 1);
      expect(engine.getValue('b')).toBe(2);
      expect(engine.isVisible('c')).toBe(false);
      expect(engine.getField('e')?.schema.label).toBe('E');
      expect(engine.validate()).toEqual([]);
    });
  }

  it('$expr under formx.<slot> wins over the Form.io fallback string (spec 19 Q1, option b)', () => {
    const f: FormSchema = { components: [
      { type: 'number', key: 'a', label: 'A', input: true },
      { type: 'number', key: 'b', label: 'B', input: true, calculateValue: 'value = 0;', formx: { calculateValue: { $expr: { lang: 'jsonlogic', logic: { '+': [{ var: 'data.a' }, 1] } } } } },
    ] };
    expect(createFormEngine(f, { data: { a: 4 } }).getValue('b')).toBe(5);
  });
});

describe('trigger control (spec 8.8)', () => {
  it('row.currency recalculates only that row', () => {
    const f: FormSchema = { components: [{
      type: 'datagrid', key: 'lines', label: 'Lines', input: true, components: [
        { type: 'textfield', key: 'currency', label: 'Currency', input: true },
        { type: 'number', key: 'hits', label: 'Hits', input: true, calculateValue: 'value = (value || 0) + 1;', formx: { triggers: { recalculate: { on: ['row.currency'] } } } },
      ],
    }] };
    const engine = createFormEngine(f, { data: { lines: [{ currency: 'USD' }, { currency: 'INR' }, { currency: 'EUR' }] } });
    const before = engine.getData().lines as Array<{ hits: number }>;
    engine.setValue('lines[1].currency', 'GBP');
    const after = engine.getData().lines as Array<{ hits: number }>;
    expect(after.map((r) => r.hits - before[after.indexOf(r)]!.hits)).toEqual([0, 1, 0]);
  });

  it('lines[*].amount recalculates the total once per change', () => {
    const f: FormSchema = { components: [
      { type: 'datagrid', key: 'lines', label: 'Lines', input: true, components: [{ type: 'number', key: 'amount', label: 'Amount', input: true }] },
      { type: 'number', key: 'runs', label: 'Runs', input: true, calculateValue: 'value = (value || 0) + 1;', formx: { triggers: { recalculate: { on: ['lines[*].amount'] } } } },
    ] };
    const engine = createFormEngine(f, { data: { lines: [{ amount: 1 }, { amount: 2 }] } });
    const start = engine.getValue('runs') as number;
    engine.setValue('lines[1].amount', 5);
    expect(engine.getValue('runs')).toBe(start + 1);
  });

  it('a combination trigger with a when guard fires only when both fields are set', () => {
    const f: FormSchema = { components: [
      { type: 'textfield', key: 'currency', label: 'Currency', input: true },
      { type: 'number', key: 'roe', label: 'ROE', input: true },
      { type: 'textfield', key: 'quote', label: 'Quote', input: true, calculateValue: "value = data.currency + '@' + data.roe;", formx: { triggers: { recalculate: { on: ['currency', 'roe'], when: { $expr: { lang: 'jsonlogic', logic: { and: [{ var: 'data.currency' }, { var: 'data.roe' }] } } } } } } },
    ] };
    const engine = createFormEngine(f, { mode: 'edit', data: {} });
    engine.setValue('currency', 'USD');
    expect(engine.getValue('quote')).toBe('');
    engine.setValue('roe', 83);
    expect(engine.getValue('quote')).toBe('USD@83');
  });

  it('redrawOn as a string, an array or "data" gates calculation like the patched Form.io', () => {
    const make = (redrawOn: unknown): FormSchema => ({ components: [
      { type: 'number', key: 'a', label: 'A', input: true },
      { type: 'number', key: 'b', label: 'B', input: true },
      { type: 'number', key: 'sum', label: 'Sum', input: true, calculateValue: 'value = (data.a || 0) + (data.b || 0);', redrawOn: redrawOn as string },
    ] });
    const single = createFormEngine(make('a'), { data: {} });
    single.setValue('b', 5);
    expect(single.getValue('sum')).toBe(0);
    single.setValue('a', 1);
    expect(single.getValue('sum')).toBe(6);

    const list = createFormEngine(make(['a', 'b']), { data: {} });
    list.setValue('b', 5);
    expect(list.getValue('sum')).toBe(5);

    const any = createFormEngine(make('data'), { data: {} });
    any.setValue('b', 2);
    expect(any.getValue('sum')).toBe(2);
  });

  it('refresh.on with clearValue resets the field when the source changes', () => {
    const f: FormSchema = { components: [
      { type: 'textfield', key: 'country', label: 'Country', input: true },
      { type: 'textfield', key: 'state', label: 'State', input: true, refreshOn: 'country', clearOnRefresh: true },
    ] };
    const engine = createFormEngine(f, { data: { country: 'IN', state: 'KL' } });
    expect(engine.getValue('state')).toBe('KL');
    engine.setValue('country', 'US');
    expect(engine.getValue('state')).toBe('');
  });
});

describe('cycles and settle loop', () => {
  it('detects a calculation cycle, logs it and still settles', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const f: FormSchema = { components: [
      { type: 'number', key: 'a', label: 'A', input: true, calculateValue: 'value = (data.b || 0) + 1;' },
      { type: 'number', key: 'b', label: 'B', input: true, calculateValue: 'value = (data.a || 0) + 1;' },
    ] };
    const engine = createFormEngine(f, {});
    expect(warn.mock.calls.some((c) => String(c[0]).includes('calculation cycle'))).toBe(true);
    expect(typeof engine.getValue('a')).toBe('number');
    warn.mockRestore();
  });

  it('clearOnHide clears a value and its dependents recalculate in the same cycle', () => {
    const f: FormSchema = { components: [
      { type: 'checkbox', key: 'on', label: 'On', input: true },
      { type: 'number', key: 'extra', label: 'Extra', input: true, conditional: { show: true, when: 'on', eq: 'true' } },
      { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: 'value = 100 + (data.extra || 0);' },
    ] };
    const engine = createFormEngine(f, { data: { on: true, extra: 5 } });
    expect(engine.getValue('total')).toBe(105);
    const onChange = vi.fn();
    engine.on('change', onChange);
    engine.setValue('on', false);
    expect(engine.getValue('extra')).toBeUndefined();
    expect(engine.getValue('total')).toBe(100);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('logic actions restore the original schema when the trigger turns false', () => {
    const f: FormSchema = { components: [
      { type: 'textfield', key: 's', label: 'S', input: true },
      { type: 'textfield', key: 't', label: 'Original', input: true, logic: [{ name: 'x', trigger: { type: 'javascript', javascript: "result = data.s === 'lock';" }, actions: [
        { name: 'd', type: 'property', property: { label: 'Disabled', value: 'disabled', type: 'boolean' }, state: true },
        { name: 'l', type: 'property', property: { label: 'Label', value: 'label', type: 'string' }, text: 'Locked by {{ data.s }}' },
      ] }] },
    ] };
    const engine = createFormEngine(f, {});
    engine.setValue('s', 'lock');
    expect(engine.getField('t')?.schema).toMatchObject({ disabled: true, label: 'Locked by lock' });
    engine.setValue('s', 'open');
    expect(engine.getField('t')?.schema.label).toBe('Original');
    expect(engine.getField('t')?.schema.disabled).toBe(false);
  });
});

describe('schema loader', () => {
  it('fills defaults that Form.io stripped, and stripDefaults removes them again', () => {
    const minimal: FormSchema = { components: [{ type: 'textfield', key: 'name', label: 'Name' }] };
    const { form } = loadForm(minimal);
    const c = form.components[0]!;
    expect(c.input).toBe(true);
    expect(c.clearOnHide).toBe(true);
    expect(c.validate).toMatchObject({ required: false });
    const stripped = stripDefaults(form);
    expect(stripped.components[0]).toEqual({ type: 'textfield', key: 'name', label: 'Name', input: true, tableView: true });
  });
});

describe('process() for Node', () => {
  it('runs calculation and validation headlessly', () => {
    const result = process({
      components: [
        { type: 'number', key: 'a', label: 'A', input: true, validate: { required: true } },
        { type: 'number', key: 'b', label: 'B', input: true, calculateValue: 'value = (data.a || 0) * 10;' },
      ],
      data: {},
      edits: [{ path: 'a', value: 2 }],
    });
    expect(result.data.b).toBe(20);
    expect(result.errors).toEqual([]);
    expect(process({ components: [{ type: 'number', key: 'a', label: 'A', input: true, validate: { required: true } }] }).errors[0]?.message).toBe('A is required');
  });
});
