import { describe, expect, it } from 'vitest';
import { createFormEngine, toSetting, type FormSchema } from '../src/index.js';

const grid = (extra: Record<string, unknown> = {}) => ({
  type: 'datagrid', key: 'lines', label: 'Lines', input: true,
  components: [
    { type: 'textfield', key: 'status', label: 'Status', input: true },
    { type: 'number', key: 'qty', label: 'Qty', input: true },
  ],
  ...extra,
});
const data = { locked: false, lines: [{ status: 'Open', qty: 1 }, { status: 'Closed', qty: 2 }] };

describe('features: levels', () => {
  it('defaults come from the descriptor (reorder off, add on, add position bottom)', () => {
    const e = createFormEngine({ components: [grid()] }, { data });
    expect(e.feature('lines', 'add')).toMatchObject({ enabled: true, options: { position: 'bottom', label: 'Add Another' } });
    expect(e.feature('lines', 'reorder')!.enabled).toBe(false);
    expect(e.featuresOf('datagrid').map((f) => f.name)).toEqual(['add', 'remove', 'duplicate', 'loadRows', 'reorder', 'search', 'filter', 'sort', 'columnMenu', 'pagination']);
    expect(e.feature('lines', 'search')!.enabled).toBe(true);
  });

  it('app < form < Form.io props < component; a type-specific entry beats "*"', () => {
    const form: FormSchema = { components: [grid()], formx: { features: { datagrid: { add: { position: 'top' } } } } } as FormSchema;
    const app = { '*': { add: { position: 'both', label: 'App label' } }, datagrid: { remove: { confirm: true } } };
    let e = createFormEngine(form, { data, features: app });
    expect(e.feature('lines', 'add')!.options).toMatchObject({ position: 'top', label: 'App label' });
    expect(e.feature('lines', 'remove')!.options.confirm).toBe(true);

    // Form.io properties are the component's own level...
    e = createFormEngine({ ...form, components: [grid({ addAnotherPosition: 'bottom', addAnother: 'Add line' })] }, { data, features: app });
    expect(e.feature('lines', 'add')!.options).toMatchObject({ position: 'bottom', label: 'Add line' });

    // ...and formx.features on the component wins over everything.
    e = createFormEngine({ ...form, components: [grid({ addAnotherPosition: 'bottom', formx: { features: { add: { position: 'top' }, reorder: true } } })] }, { data, features: app });
    expect(e.feature('lines', 'add')!.options.position).toBe('top');
    expect(e.feature('lines', 'reorder')!.enabled).toBe(true);
  });

  it('Form.io properties map onto features', () => {
    const e = createFormEngine({ components: [grid({ disableAddingRemovingRows: true, reorder: true, validate: { maxLength: 5, minLength: 1 } })] }, { data });
    expect(e.feature('lines', 'add')!.enabled).toBe(false);
    expect(e.feature('lines', 'remove')!.enabled).toBe(false);
    expect(e.feature('lines', 'reorder')!.enabled).toBe(true);
    const e2 = createFormEngine({ components: [grid({ validate: { maxLength: 5, minLength: 1 } })] }, { data });
    expect(e2.feature('lines', 'add')!.options.max).toBe(5);
    expect(e2.feature('lines', 'remove')!.options.min).toBe(1);
  });
});

describe('features: rules', () => {
  const withRule = (rule: unknown) => createFormEngine({ components: [{ type: 'checkbox', key: 'locked', label: 'Locked', input: true }, grid({ formx: { features: { add: rule } } })] }, { data });

  it('a JS expression, code setting result, Form.io conditionalAddButton (show), and JSON Logic', () => {
    for (const rule of ['!data.locked', 'result = !data.locked;', { enabled: 'show = !data.locked;' }, { '!': [{ var: 'data.locked' }] }]) {
      const e = withRule(rule);
      expect(e.feature('lines', 'add')!.enabled, JSON.stringify(rule)).toBe(true);
      expect(e.feature('lines', 'add')!.dynamic).toBe(true);
      e.setValue('locked', true);
      expect(e.feature('lines', 'add')!.enabled, JSON.stringify(rule)).toBe(false);
    }
    const legacy = createFormEngine({ components: [{ type: 'checkbox', key: 'locked', label: 'Locked', input: true }, grid({ conditionalAddButton: 'show = !data.locked;' })] }, { data: { ...data, locked: true } });
    expect(legacy.feature('lines', 'add')!.enabled).toBe(false);
  });

  it('per-row rules run in that row (row.status), via rowIndex', () => {
    const e = createFormEngine({ components: [grid({ formx: { features: { remove: "row.status === 'Open'" } } })] }, { data });
    expect(e.feature('lines', 'remove', { rowIndex: 0 })!.enabled).toBe(true);
    expect(e.feature('lines', 'remove', { rowIndex: 1 })!.enabled).toBe(false);
  });

  it('an options-only object is a setting, not a JSON Logic rule', () => {
    expect(toSetting({ position: 'top' })).toEqual({ position: 'top' });
    expect(toSetting({ '==': [1, 1] })).toEqual({ enabled: { '==': [1, 1] } });
    expect(toSetting(false)).toEqual({ enabled: false });
  });
});

describe('features: hooks', () => {
  const hooked = (before: unknown, after?: unknown) =>
    createFormEngine({ components: [grid({ formx: { features: { remove: { before, ...(after ? { after } : {}) } } } }), { type: 'textfield', key: 'log', label: 'Log', input: true }] }, { data });

  it('before: false blocks, a string blocks with that message, anything else allows', () => {
    expect(hooked('result = false;').runFeatureHook('lines', 'remove', 'before', { index: 0 })).toEqual({ allowed: false });
    expect(hooked("return row.status === 'Closed' ? 'Closed rows stay' : true;").runFeatureHook('lines', 'remove', 'before', { index: 1 }, { rowIndex: 1 })).toEqual({ allowed: false, message: 'Closed rows stay' });
    expect(hooked("return row.status === 'Closed' ? 'Closed rows stay' : true;").runFeatureHook('lines', 'remove', 'before', { index: 0 }, { rowIndex: 0 })).toEqual({ allowed: true });
    expect(hooked('var x = params.index;').runFeatureHook('lines', 'remove', 'before', { index: 0 })).toEqual({ allowed: true });
    expect(hooked({ '>': [{ var: 'params.index' }, 0] }).runFeatureHook('lines', 'remove', 'before', { index: 0 })).toEqual({ allowed: false });
  });

  it('before can change params (e.g. the new row); after runs for its side effects', () => {
    const e = createFormEngine({ components: [grid({ formx: { features: { add: { before: "params.row.status = 'Open'; params.row.qty = data.lines.length + 1;", after: "instance.root.getComponent('log').setValue('added ' + params.index);" } } } }), { type: 'textfield', key: 'log', label: 'Log', input: true }] }, { data });
    const params: Record<string, unknown> = { index: 2, row: {} };
    expect(e.runFeatureHook('lines', 'add', 'before', params).allowed).toBe(true);
    expect(params.row).toEqual({ status: 'Open', qty: 3 });
    e.runFeatureHook('lines', 'add', 'after', params);
    return Promise.resolve().then(() => expect(e.getValue('log')).toBe('added 2'));
  });

  it('no hook configured allows', () => {
    const e = createFormEngine({ components: [grid()] }, { data });
    expect(e.runFeatureHook('lines', 'remove', 'before')).toEqual({ allowed: true });
  });
});

describe('features: settings vs rules', () => {
  it('one-key option objects named like operators are options ({ max: 5 }, { min: 1 })', () => {
    expect(toSetting({ max: 5 })).toEqual({ max: 5 });
    expect(toSetting({ min: 1 })).toEqual({ min: 1 });
    expect(toSetting({ var: 'data.on' })).toEqual({ enabled: { var: 'data.on' } });
    expect(toSetting({ '!': [{ var: 'data.on' }] })).toEqual({ enabled: { '!': [{ var: 'data.on' }] } });
  });
});

describe('new rows: template, copyPrevious, initialRows', () => {
  const g = (add: unknown) => ({ components: [grid({ formx: { features: { add } } })] });

  it('template as an object, an expression, or code with return; params.index / previous', () => {
    expect(createFormEngine(g({ template: { status: 'Open' } }), { data }).newRow('lines')).toEqual({ status: 'Open' });
    expect(createFormEngine(g({ template: '({ status: "Open", qty: params.index + 1 })' }), { data }).newRow('lines')).toEqual({ status: 'Open', qty: 3 });
    expect(createFormEngine(g({ template: 'return { qty: params.previous.qty * 10 };' }), { data }).newRow('lines')).toEqual({ qty: 20 });
  });

  it('copyPrevious copies the row above; the template then overrides it', () => {
    const e = createFormEngine(g({ copyPrevious: true, template: { qty: 0 } }), { data });
    expect(e.newRow('lines')).toEqual({ status: 'Closed', qty: 0 });
    expect(e.newRow('lines', 1)).toEqual({ status: 'Open', qty: 0 });
  });

  it('initialRows builds the starting rows for a new form (not when data or a default exists)', () => {
    const e = createFormEngine(g({ initialRows: 3, template: '({ status: "Open", no: params.index + 1 })' }));
    expect(e.getValue('lines')).toEqual([{ status: 'Open', no: 1 }, { status: 'Open', no: 2 }, { status: 'Open', no: 3 }]);
    expect(createFormEngine(g({ initialRows: 3 }), { data }).getValue('lines')).toEqual(data.lines);
    const withDefault = createFormEngine({ components: [grid({ defaultValue: [{ status: 'X' }], formx: { features: { add: { initialRows: 3 } } } })] });
    expect(withDefault.getValue('lines')).toEqual([{ status: 'X' }]);
  });
});
