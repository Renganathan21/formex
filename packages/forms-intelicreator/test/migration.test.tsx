import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFormEngine, createFunctionRegistry, type FormSchema } from '@formx/forms-core';
import { preloadComponents } from '@formx/forms-react';
import { FormioForm, INTELICREATOR_DATE_OPERATIONS as ops, registerInteliCreatorOperations } from '../src/index.js';

/**
 * Phase 5 (migration): the app's custom JSON Logic operations give the app's results (its own
 * test cases, same clock), and <FormioForm> behaves like @formio/react's <Form> where the app
 * relies on it: callback shapes and the instance API useRecordTypeFlow uses.
 */
afterEach(cleanup);

/** The Form.io instance API the app uses (useRecordTypeFlow, the filter grid). */
interface Comp { component: Record<string, unknown>; setItems?: (items: unknown[]) => void; redraw(): void; setValue(v: unknown, flags?: unknown): void; getValue(): unknown; disabled: boolean }
interface Inst { getComponent(key: string): Comp; data: Record<string, unknown> }

describe("the app's date operations (its own test cases)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 30, 14, 5, 9, 123)); // 30 Jan 2026 14:05:09.123
  });
  afterEach(() => vi.useRealTimers());

  const fns = createFunctionRegistry();
  registerInteliCreatorOperations(fns);
  const run = (logic: Record<string, unknown[]>) => {
    const [name, args] = Object.entries(logic)[0]!;
    return fns.get(name)!.fn(args, {});
  };

  it('current date', () => {
    expect(run({ today: [] })).toBe('2026-01-30');
    expect(run({ currentDate: ['DD/MM/YYYY'] })).toBe('30/01/2026');
    expect(run({ now: [['YYYY-MM-DD HH:mm']] })).toBe('2026-01-30 14:05');
  });

  it.each([
    [{ addDays: ['2026-01-30', 2] }, '2026-02-01'],
    [{ subtractDays: ['2026-03-01', 1] }, '2026-02-28'],
    [{ addMonths: ['2026-01-31', 1] }, '2026-02-28'],
    [{ addYears: ['2024-02-29', 1] }, '2025-02-28'],
    [{ addWeeks: ['2026-01-01', 2] }, '2026-01-15'],
    [{ addDays: ['2026-01-30', '3'] }, '2026-02-02'],
    [{ addDays: ['2026-01-30', 'not a number'] }, '2026-01-30'],
    [{ addDays: ['2026-01-30', 2, 'DD-MM-YYYY'] }, '01-02-2026'],
  ])('arithmetic %j -> %s', (logic, expected) => {
    expect(run(logic)).toBe(expected);
  });

  it.each([[''], [null], ['not a date']])("returns '' for an invalid date %o", (value) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(run({ addDays: [value, 1] })).toBe('');
  });

  it.each([
    [{ getYear: ['2026-07-04'] }, 2026],
    [{ getMonth: ['2026-07-04'] }, 7],
    [{ getDay: ['2026-07-04'] }, 4],
    [{ getYear: ['garbage'] }, null],
    [{ formatDate: ['2026-07-04', 'DD MMM YYYY'] }, '04 Jul 2026'],
  ])('parts and formatting %j -> %o', (logic, expected) => {
    expect(run(logic)).toBe(expected);
  });

  it('the rest of the app list: duration objects, diff, comparisons with units, the moment wrapper', () => {
    expect(ops.add!('2026-01-30', { months: 1, days: 2 })).toBe('2026-03-02');
    expect(ops.subtractDuration!('2026-01-30', { weeks: 1 }, 'DD/MM')).toBe('23/01');
    expect(ops.diff!('2026-03-01', '2026-01-30')).toBe(30);
    expect(ops.diff!('2026-03-01', '2026-01-30', 'months', true)).toBeCloseTo(1.033, 3);
    expect(ops.isBefore!('2026-01-30T10:00', '2026-01-30T18:00', 'day')).toBe(false);
    expect(ops.isSame!('2026-01-30T10:00', '2026-01-30T18:00', 'day')).toBe(true);
    expect(ops.isBetween!('2026-01-30', '2026-01-30', '2026-02-01', 'day', '[]')).toBe(true);
    expect(ops.isBetween!('2026-01-30', '2026-01-30', '2026-02-01')).toBe(false);
    expect(ops.startOf!('2026-01-30T14:05', 'month')).toBe('2026-01-01');
    expect(ops.moment!('2026-01-30', 'add', 3, 'days', 'DD/MM/YYYY')).toBe('02/02/2026');
    expect(ops.moment!('2026-01-30', 'isLeapYear')).toBe(false);
  });

  it('they run inside the engine as JSON Logic and as fn.<name> in JavaScript', () => {
    vi.useRealTimers();
    const e = createFormEngine(
      {
        components: [
          { type: 'textfield', key: 'start', label: 'Start', input: true },
          { type: 'textfield', key: 'due', label: 'Due', input: true, calculateValue: { addDays: [{ var: 'data.start' }, 2] } },
          { type: 'number', key: 'month', label: 'Month', input: true, calculateValue: 'value = fn.getMonth(data.start);' },
        ],
      } as FormSchema,
      { data: { start: '2026-07-30' }, functions: fns },
    );
    expect(e.getValue('due')).toBe('2026-08-01');
    expect(e.getValue('month')).toBe(7);
  });
});

describe('modify_data and applyManualValue', () => {
  it('modify_data writes other fields (JSON Logic and JavaScript); applyManualValue writes the current row', async () => {
    const fns = createFunctionRegistry();
    registerInteliCreatorOperations(fns);
    const { intelicreatorEvalContext } = await import('../src/index.js');
    const e = createFormEngine(
      {
        components: [
          { type: 'number', key: 'a', label: 'A', input: true },
          { type: 'number', key: 'b', label: 'B', input: true },
          { type: 'textfield', key: 'note', label: 'Note', input: true },
          { type: 'hidden', key: 'js', input: true, calculateValue: 'modify_data({ b: (data.a || 0) * 2 }, instance); value = data.a;' },
          { type: 'hidden', key: 'logic', input: true, calculateValue: { modify_data: [{ note: 'set by logic', unboundKey: 1 }] } },
          {
            type: 'datagrid', key: 'lines', label: 'Lines', input: true,
            components: [
              { type: 'textfield', key: 'item', label: 'Item', input: true },
              { type: 'textfield', key: 'flag', label: 'Flag', input: true },
              { type: 'checkbox', key: 'checked', label: 'Checked', input: true },
              { type: 'hidden', key: 'set', input: true, calculateValue: { if: [{ var: 'row.item' }, { applyManualValue: [{ flag: 'has item', checked: true }] }, null] } },
            ],
          },
        ],
      } as FormSchema,
      { data: { a: 3, lines: [{ item: 'x' }, {}] }, functions: fns, evalContext: intelicreatorEvalContext },
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(e.getValue('b')).toBe(6);
    expect(e.getValue('note')).toBe('set by logic');
    expect(e.getValue('unboundKey')).toBe(1);
    expect(e.getValue('lines[0].flag')).toBe('has item');
    expect(e.getValue('lines[0].checked')).toBe(true);
    expect(e.getValue('lines[1].flag')).toBeFalsy();
    e.setValue('a', 5, { userEdit: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(e.getValue('b')).toBe(10);
  });
});

describe('<FormioForm>: a drop-in for @formio/react <Form>', () => {
  const schema: FormSchema = {
    components: [
      { type: 'select', key: 'recordType', label: 'Record type', input: true, dataSrc: 'values', data: { values: [{ label: 'Claim', value: 'claim' }] } },
      { type: 'select', key: 'status', label: 'Status', input: true, widget: 'html5', dataSrc: 'values', data: { values: [] }, placeholder: 'Choose a record type first' },
      { type: 'textfield', key: 'amount', label: 'Amount', input: true },
      { type: 'button', key: 'submit', label: 'Submit', input: true, action: 'submit' },
    ],
  } as FormSchema;
  beforeAll(async () => {
    const { createDefaultRegistry } = await import('@formx/forms-react');
    await preloadComponents(createDefaultRegistry());
  });

  it('gives submission-shaped onChange / onSubmit, and the Form.io instance useRecordTypeFlow drives', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    let instance: Inst | null = null;
    render(<FormioForm form={schema} submission={{ data: { amount: '10' } }} options={{ sanitize: false, noAlerts: true }} onChange={onChange} onSubmit={onSubmit} onFormReady={(i) => (instance = i as unknown as Inst)} />);
    await waitFor(() => expect(instance).toBeTruthy());

    await user.type(screen.getByLabelText('Amount'), '0');
    const [event, flags] = onChange.mock.lastCall!;
    expect(event.data.amount).toBe('100');
    expect(flags).toEqual({ modified: true, source: 'user' });

    // What useRecordTypeFlow does when a record type is chosen (no form rebuild).
    const items = [{ label: 'Open', value: 'open' }];
    await act(async () => {
      const status = instance!.getComponent('status');
      status.component.data = { values: items };
      status.component.placeholder = '';
      if (typeof status.setItems === 'function') status.setItems(items);
      status.redraw();
      status.setValue('open', { modified: true });
      instance!.getComponent('amount').disabled = true;
      await Promise.resolve();
    });
    const select = screen.getByLabelText('Status') as HTMLSelectElement;
    await waitFor(() => expect([...select.options].map((o) => o.textContent)).toContain('Open'));
    expect(instance!.getComponent('status').getValue()).toBe('open');
    expect(select.selectedOptions[0]?.textContent).toBe('Open');
    expect((screen.getByLabelText('Amount') as HTMLInputElement).disabled).toBe(true);
    // The shared schema was not changed: a fresh engine of the same JSON has no options.
    expect((schema.components[1] as unknown as { data: { values: unknown[] } }).data.values).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.lastCall![0]).toMatchObject({ data: { amount: '100', status: 'open' }, state: 'submitted' });
  });

  it('readOnly shows the form in view mode', async () => {
    render(<FormioForm form={schema} submission={{ data: { amount: '7' } }} options={{ readOnly: true }} />);
    await waitFor(() => expect(document.querySelector('[data-mode="view"]')).toBeTruthy());
    const amount = screen.getByLabelText('Amount') as HTMLInputElement;
    expect(amount.value).toBe('7');
    expect(amount.readOnly && amount.disabled).toBe(true);
  });
});

describe('inlineEditFilterGrid', () => {
  const form: FormSchema = {
    components: [
      {
        type: 'datagrid', key: 'alloc', label: 'Allocations', input: true,
        components: [
          { type: 'textfield', key: 'invoice', label: 'Invoice', input: true },
          { type: 'number', key: 'roe', label: 'ROE', input: true },
          { type: 'number', key: 'amount', label: 'Amount', input: true, calculateValue: 'value = (row.roe || 0) * 10;' },
        ],
      },
      { type: 'inlineEditFilterGrid', key: 'filterGrid', label: 'Review allocations', input: false, dataKey: 'alloc', editableInExport: ['roe'] },
    ],
  } as FormSchema;

  it('opens the grid in a Data Sheet dialog on a copy; deleting a row reaches the form only on Save', async () => {
    const user = userEvent.setup();
    let instance: Inst | null = null;
    render(<FormioForm form={form} submission={{ data: { alloc: [{ invoice: 'A', roe: 1 }, { invoice: 'B', roe: 2 }, { invoice: 'C', roe: 3 }] } }} onFormReady={(i) => (instance = i as unknown as Inst)} />);
    await waitFor(() => expect(instance).toBeTruthy());
    await user.click(screen.getByRole('button', { name: 'Review allocations (3)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Review allocations' }, { timeout: 5000 });
    expect(within(dialog).getByText('Changes allowed in: roe')).toBeTruthy();
    const grid = await within(dialog).findByRole('grid', {}, { timeout: 5000 });
    expect(within(dialog).getByRole('button', { name: 'Save changes' }).hasAttribute('disabled')).toBe(true);

    grid.focus();
    await user.keyboard('{ArrowDown}');
    await user.click(within(dialog).getByRole('button', { name: 'Delete row' }));
    expect((instance!.data.alloc as unknown[]).length).toBe(3); // still a copy
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect((instance!.data.alloc as Array<{ invoice: string; amount: number }>).map((r) => r.invoice)).toEqual(['B', 'C']));
    // The form recalculates after the write-back.
    expect((instance!.data.alloc as Array<{ amount: number }>).map((r) => r.amount)).toEqual([20, 30]);
  });
});
