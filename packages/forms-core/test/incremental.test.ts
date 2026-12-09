import { describe, expect, it } from 'vitest';
import { createFormEngine, type FormSchema } from '../src/index.js';

/** Phase 0.3: the engine skips work a change cannot affect, with unchanged results. */
describe('incremental engine work', () => {
  it('a JS condition re-runs when its data changes, not on unrelated changes', () => {
    let runs = 0;
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'a', label: 'A', input: true },
        { type: 'textfield', key: 'b', label: 'B', input: true },
        { type: 'textfield', key: 'c', label: 'C', input: true, customConditional: "options.count(); show = data.a === 'yes';" },
      ],
    };
    const e = createFormEngine(form, { options: { count: () => runs++ } });
    expect(e.getField('c')!.visible).toBe(false);
    const afterLoad = runs;
    e.setValue('b', 'unrelated');
    expect(runs).toBe(afterLoad);
    e.setValue('a', 'yes');
    expect(e.getField('c')!.visible).toBe(true);
    expect(runs).toBeGreaterThan(afterLoad);
  });

  it('conditions that can read anything (instance, form) still re-run on every change', () => {
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'a', label: 'A', input: true },
        { type: 'textfield', key: 'c', label: 'C', input: true, customConditional: "show = instance.root.getComponent('a').getValue() !== 'hide';" },
      ],
    };
    const e = createFormEngine(form);
    expect(e.getField('c')!.visible).toBe(true);
    e.setValue('a', 'hide');
    expect(e.getField('c')!.visible).toBe(false);
  });

  it('a field hidden (value cleared) and shown again gets its default back', () => {
    const form: FormSchema = {
      components: [
        { type: 'checkbox', key: 'show', label: 'Show', input: true, defaultValue: true },
        { type: 'textfield', key: 'x', label: 'X', input: true, defaultValue: 'dflt', conditional: { show: true, when: 'show', eq: 'true' } },
      ],
    };
    const e = createFormEngine(form);
    expect(e.getValue('x')).toBe('dflt');
    e.setValue('show', false);
    expect(e.getData()).not.toHaveProperty('x');
    e.setValue('show', true);
    expect(e.getValue('x')).toBe('dflt');
  });

  it('layout components carry no value, and unchanged fields keep the same state object', () => {
    const form: FormSchema = {
      components: [
        { type: 'panel', key: 'p', title: 'P', input: false, components: [{ type: 'textfield', key: 'a', label: 'A', input: true }] },
        { type: 'textfield', key: 'b', label: 'B', input: true },
      ],
    };
    const e = createFormEngine(form);
    const panel = e.getField('p')!;
    const b = e.getField('b')!;
    expect(panel.value).toBeUndefined();
    e.setValue('a', 'typed');
    expect(e.getField('p')).toBe(panel);
    expect(e.getField('b')).toBe(b);
    expect(e.getField('a')!.value).toBe('typed');
  });

  it('a grid lists its rows’ errors; a row field lists only its own', () => {
    const form: FormSchema = {
      components: [{ type: 'datagrid', key: 'lines', label: 'Lines', input: true, components: [{ type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } }] }],
    };
    const e = createFormEngine(form, { data: { lines: [{ name: '' }, { name: 'ok' }, { name: '' }] } });
    e.validate({ all: true });
    expect(e.getField('lines')!.errors).toHaveLength(2);
    expect(e.getField('lines[0].name')!.errors).toHaveLength(1);
    expect(e.getField('lines[1].name')!.errors).toHaveLength(0);
  });
});
