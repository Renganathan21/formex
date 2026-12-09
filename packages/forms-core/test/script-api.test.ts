import { describe, expect, it } from 'vitest';
import { createFormEngine, type FormSchema } from '../src/index.js';

/** Form.io script variables: everything a calculation / condition / validation / logic script can use. */
const tick = () => new Promise<void>((r) => queueMicrotask(r));

type Grab = Record<string, Record<string, unknown>>;
function grabber() {
  const got: Grab = {};
  return { got, options: { options: { grab: (name: string, v: Record<string, unknown>) => { got[name] = v; } } } };
}

describe('script context (Form.io parity)', () => {
  it('moment, _, utils, form, submission, instance, component, row and value are all available', () => {
    const form: FormSchema = {
      title: 'Policy',
      components: [
        { type: 'textfield', key: 'start', label: 'Start', input: true },
        { type: 'textfield', key: 'end', label: 'End', input: true, calculateValue: "value = moment(data.start).add(1, 'year').format('YYYY-MM-DD');" },
        { type: 'checkbox', key: 'before', label: 'Before', input: true, calculateValue: 'value = moment(data.start).isBefore(data.end);' },
        { type: 'textfield', key: 'meta', label: 'Meta', input: true, calculateValue: "value = [form.title, submission.data.start, instance.key, component.label, typeof utils.getComponent, _.upperFirst('ok')].join('|');" },
        {
          type: 'datagrid', key: 'rows', label: 'Rows', input: true,
          components: [
            { type: 'number', key: 'q', label: 'Q', input: true },
            { type: 'number', key: 'idx', label: 'Idx', input: true, calculateValue: 'value = rowIndex * 10 + row.q + (instance.inDataGrid ? 1000 : 0);' },
          ],
        },
      ],
    };
    const e = createFormEngine(form, { data: { start: '2026-01-15', rows: [{ q: 1 }, { q: 2 }] } });
    expect(e.getValue('end')).toBe('2027-01-15');
    expect(e.getValue('before')).toBe(true);
    expect(e.getValue('meta')).toBe('Policy|2026-01-15|meta|Meta|function|Ok');
    expect(e.getValue('rows[1].idx')).toBe(1012);
  });

  it('instance.setValue from a later callback (e.g. after a fetch) starts a change and recalculates dependants', async () => {
    const { got, options } = grabber();
    const form: FormSchema = {
      components: [
        { type: 'number', key: 'a', label: 'A', input: true, customDefaultValue: "options.grab('a', instance); value = 1;" },
        { type: 'number', key: 'b', label: 'B', input: true, disabled: true, calculateValue: 'value = data.a * 2;' },
      ],
    };
    const e = createFormEngine(form, options);
    expect(e.getValue('b')).toBe(2);
    let changes = 0;
    e.on('change', () => changes++);
    (got.a!.setValue as (v: unknown) => void)(21);
    await tick();
    expect(e.getValue('a')).toBe(21);
    expect(e.getValue('b')).toBe(42);
    expect(changes).toBe(1);
  });

  it('form.redraw() after mutating data re-runs calculations; root.getComponent works', async () => {
    const { got, options } = grabber();
    const form: FormSchema = {
      components: [
        { type: 'number', key: 'a', label: 'A', input: true, defaultValue: 1 },
        { type: 'number', key: 'b', label: 'B', input: true, disabled: true, calculateValue: "options.grab('b', instance); options.grab('form', form); value = data.a + 1;" },
      ],
    };
    const e = createFormEngine(form, options);
    expect(got.b!.root).toBeTruthy();
    expect((got.form!.getComponent as (k: string) => Record<string, unknown>)('a').key).toBe('a');
    (got.b!.root as Record<string, (k: string) => { setValue(v: unknown): void }>).getComponent!('a').setValue(9);
    await tick();
    expect(e.getValue('b')).toBe(10);
    (got.form!.redraw as () => void)();
    await tick();
    expect(e.getValue('b')).toBe(10);
  });

  it('grid instance.rows[i].key.setValue, addRow, removeRow', async () => {
    const { got, options } = grabber();
    const form: FormSchema = {
      components: [
        {
          type: 'datagrid', key: 'rows', label: 'Rows', input: true,
          components: [{ type: 'number', key: 'q', label: 'Q', input: true }],
        },
        { type: 'number', key: 'sum', label: 'Sum', input: true, disabled: true, calculateValue: "options.grab('grid', instance.root.getComponent('rows')); value = _.sumBy(data.rows, 'q');" },
      ],
    };
    const e = createFormEngine(form, { ...options, data: { rows: [{ q: 1 }, { q: 2 }] } });
    const grid = got.grid!;
    const rows = grid.rows as Array<Record<string, { setValue(v: unknown): void; getValue(): unknown }>>;
    expect(rows).toHaveLength(2);
    rows[1]!.q!.setValue(5);
    await tick();
    expect(e.getValue('sum')).toBe(6);
    (grid.addRow as (r: Record<string, unknown>) => void)({ q: 4 });
    expect(e.getValue('sum')).toBe(10);
    (grid.removeRow as (i: number) => void)(0);
    expect(e.getValue('sum')).toBe(9);
  });

  it('setDisabled / visible and setCustomValidity', async () => {
    const { got, options } = grabber();
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true, customDefaultValue: "options.grab('name', instance);" },
      ],
    };
    const e = createFormEngine(form, options);
    const name = got.name!;
    (name.setDisabled as (v: boolean) => void)(true);
    await tick();
    expect(e.getField('name')!.disabled).toBe(true);
    expect(name.disabled).toBe(true);
    name.visible = false;
    await tick();
    expect(e.getField('name')!.visible).toBe(false);
    name.visible = true;
    (name.setCustomValidity as (m: string) => void)('Name is taken');
    await tick();
    expect(e.checkValidity()).toBe(false);
    expect(name.isValid as () => boolean).toBeTypeOf('function');
    expect((name.isValid as () => boolean)()).toBe(false);
    (name.setCustomValidity as (m: string) => void)('');
    await tick();
    expect(e.checkValidity()).toBe(true);
  });
});
