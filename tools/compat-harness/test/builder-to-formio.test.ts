import { describe, expect, it } from 'vitest';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { insertAt, newComponent, updateAt, walk, type Step } from '@formx/forms-builder/headless';
import { createFormioAdapter } from '../src/adapters/formio.js';
import { createFormXAdapter } from '../src/adapters/formx.js';
import { diffSnapshots, formatDiff } from '../src/diff.js';
import type { HarnessCase, JsonObject } from '../src/types.js';

/**
 * Phase 4 gate (spec section 18): a schema built in FormX loads in stock Form.io with the same
 * data. The form is made with the builder's own operations (the palette's newComponent, insert,
 * the settings it writes for a calculation and a condition), then run through stock Form.io
 * 5.2.5 and through FormX with the same submission: data, errors and visible fields must match.
 */

function build(): FormSchema {
  let form: FormSchema = { components: [] };
  const add = (parent: Step[], type: string, title: string, patch: Partial<ComponentSchema> = {}) => {
    const c = { ...newComponent(form, type, title), ...patch } as ComponentSchema;
    const list = parent.length ? undefined : form.components;
    form = insertAt(form, parent, list ? list.length : 1e9, c);
    return c;
  };
  const at = (key: string) => walk(form).find((e) => e.c.key === key)!.at;
  const childOf = (key: string, slot = 'components'): Step[] => [...at(key).parent, { index: at(key).index, slot }];

  add([], 'textfield', 'Customer name', { validate: { required: true } });
  add([], 'email', 'Email');
  add([], 'select', 'Status', { dataSrc: 'values', data: { values: [{ label: 'Open', value: 'open' }, { label: 'Closed', value: 'closed' }] } });
  add([], 'radio', 'Priority');
  add([], 'selectboxes', 'Channels');
  add([], 'checkbox', 'Urgent');
  add([], 'textarea', 'Notes');
  add([], 'panel', 'Details');
  add(childOf('details'), 'number', 'Exchange rate');
  add([], 'columns', 'Columns');
  add(childOf('columns', 'columns.0'), 'textfield', 'City');
  add(childOf('columns', 'columns.1'), 'textfield', 'Country');
  add([], 'container', 'Address');
  add(childOf('address'), 'textfield', 'Street');
  add([], 'datagrid', 'Lines');
  add(childOf('lines'), 'number', 'Qty');
  add(childOf('lines'), 'number', 'Price');
  // What the formula builder writes for "Amount = Qty × Price" (JSON Logic, Form.io keys).
  add(childOf('lines'), 'number', 'Amount', { disabled: true, calculateValue: { '*': [{ var: 'row.qty' }, { var: 'row.price' }] } as never });
  add([], 'number', 'Total', { disabled: true, calculateValue: 'value = (data.lines || []).reduce((s, r) => s + (r.amount || 0), 0);' });
  // What the condition builder writes: shown when Status is Closed.
  add([], 'textfield', 'Close reason', { conditional: { json: { '==': [{ var: 'data.status' }, 'closed'] } } as never });
  add([], 'button', 'Submit');
  // A settings edit through the builder model, as the component editor saves it.
  form = updateAt(form, at('notes'), { ...walk(form).find((e) => e.c.key === 'notes')!.c, placeholder: 'Anything we should know' });
  return form;
}

const submission = {
  data: {
    customerName: 'Acme',
    email: 'ops@acme.test',
    status: 'closed',
    priority: 'a',
    channels: { a: true, b: false },
    urgent: true,
    notes: 'Call first',
    exchangeRate: 1.25,
    city: 'Chennai',
    country: 'India',
    address: { street: '1 Main Rd' },
    lines: [{ qty: 2, price: 5 }, { qty: 3, price: 1.5 }],
    closeReason: 'Done',
    submit: false,
  },
};

describe('a schema built in the FormX builder runs in stock Form.io', () => {
  const form = build();
  const testCase: HarnessCase = { id: 'builder/built', description: 'built with the builder model', form: form as unknown as JsonObject, submission: submission as never, edits: [], options: {}, tags: [] };

  it('Form.io and FormX give the same data, errors and visible fields', async () => {
    const [formio, formx] = await Promise.all([createFormioAdapter().run(testCase), createFormXAdapter().run(testCase)]);
    expect(formio.status, formio.error).toBe('ok');
    expect(formx.status, formx.error).toBe('ok');
    expect(formio.snapshot!.data).toMatchObject({ lines: [{ qty: 2, price: 5, amount: 10 }, { qty: 3, price: 1.5, amount: 4.5 }], total: 14.5, closeReason: 'Done' });
    const diff = diffSnapshots(formio.snapshot!, formx.snapshot!);
    expect(diff, formatDiff(diff)).toEqual([]);
  });

  it('with an edit that hides a field and an error, both engines still agree', async () => {
    const edited: HarnessCase = { ...testCase, id: 'builder/built-edited', edits: [{ path: 'status', value: 'open' }, { path: 'customerName', value: '' }, { path: 'lines[1].qty', value: 4 }] };
    const [formio, formx] = await Promise.all([createFormioAdapter().run(edited), createFormXAdapter().run(edited)]);
    expect(formio.status, formio.error).toBe('ok');
    expect(formio.snapshot!.visible.includes('closeReason')).toBe(false);
    expect(formio.snapshot!.errors.map((e) => e.path)).toContain('customerName');
    const diff = diffSnapshots(formio.snapshot!, formx.snapshot!);
    expect(diff, formatDiff(diff)).toEqual([]);
  });
});
