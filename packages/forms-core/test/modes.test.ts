import { describe, expect, it } from 'vitest';
import { createFormEngine, type FormSchema } from '../src/index.js';

/** Spec 8.7 plus the team decision: view mode runs show/hide and disable rules, never calculations or writes. */
const form: FormSchema = {
  components: [
    { type: 'textfield', key: 'status', label: 'Status', input: true },
    { type: 'number', key: 'qty', label: 'Qty', input: true },
    { type: 'number', key: 'price', label: 'Price', input: true },
    { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: 'value = (data.qty || 0) * (data.price || 0);' },
    { type: 'textfield', key: 'reason', label: 'Reason', input: true, conditional: { show: true, when: 'status', eq: 'rejected' } },
    {
      type: 'textfield', key: 'approver', label: 'Approver', input: true,
      logic: [{
        name: 'lock when approved',
        trigger: { type: 'json', json: { '===': [{ var: 'data.status' }, 'approved'] } },
        actions: [
          { name: 'disable', type: 'property', property: { label: 'Disabled', value: 'disabled', type: 'boolean' }, state: true },
          { name: 'stamp', type: 'value', value: "value = 'auto';" },
        ],
      }],
    },
    { type: 'textfield', key: 'note', label: 'Note', input: true, defaultValue: 'n/a' },
    { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } },
  ],
};

describe('view mode', () => {
  // A saved record with a stale total, a value on a field its conditional hides, and an approver logic rule.
  const saved = { status: 'approved', qty: 2, price: 50, total: 999, reason: 'stale but saved', approver: 'Sam' };

  it('returns submission.data byte-identical to what was loaded', () => {
    const engine = createFormEngine(form, { mode: 'view', data: structuredClone(saved) });
    expect(JSON.stringify(engine.getData())).toBe(JSON.stringify(saved));
    engine.validate();
    expect(JSON.stringify(engine.getData())).toBe(JSON.stringify(saved));
  });

  it('does not calculate, apply defaults, clear hidden values or run value actions', () => {
    const engine = createFormEngine(form, { mode: 'view', data: structuredClone(saved) });
    expect(engine.getValue('total')).toBe(999);
    expect(engine.getValue('note')).toBeUndefined();
    expect(engine.getValue('reason')).toBe('stale but saved');
    expect(engine.getValue('approver')).toBe('Sam');
  });

  it('still evaluates show/hide from saved data', () => {
    const engine = createFormEngine(form, { mode: 'view', data: structuredClone(saved) });
    expect(engine.isVisible('reason')).toBe(false);
    expect(engine.getField('reason')?.visible).toBe(false);
  });

  it('still applies logic property actions such as disable', () => {
    const engine = createFormEngine(form, { mode: 'view', data: structuredClone(saved) });
    expect(engine.getField('approver')?.schema.disabled).toBe(true);
  });

  it('ignores setValue and skips validation', () => {
    const engine = createFormEngine(form, { mode: 'view', data: structuredClone(saved) });
    engine.setValue('qty', 10);
    expect(engine.getValue('qty')).toBe(2);
    expect(engine.validate()).toEqual([]);
  });

  it('a component can opt into display-only calculation without writing data', () => {
    const f: FormSchema = {
      components: [
        { type: 'textfield', key: 'dob', label: 'DOB', input: true },
        { type: 'number', key: 'age', label: 'Age', input: true, calculateValue: 'value = 2026 - Number(String(data.dob).slice(0, 4));', formx: { modes: { view: { calculate: true } } } },
      ],
    };
    const engine = createFormEngine(f, { mode: 'view', data: { dob: '1990-05-01' } });
    expect(engine.getField('age')?.displayValue).toBe(36);
    expect(engine.getData()).toEqual({ dob: '1990-05-01' });
  });

  it('a form can switch conditionals off for view mode', () => {
    const f: FormSchema = { ...form, settings: { formx: { modes: { view: { conditional: false } } } } };
    const engine = createFormEngine(f, { mode: 'view', data: structuredClone(saved) });
    expect(engine.isVisible('reason')).toBe(true);
  });
});

describe('edit mode (patch behaviour, spec 8.7 items 1–5)', () => {
  it('keeps a saved non-empty calculated value on load, even without allowCalculateOverride', () => {
    const engine = createFormEngine(form, { mode: 'edit', data: { status: 'draft', qty: 2, price: 50, total: 999 } });
    expect(engine.getValue('total')).toBe(999);
  });

  it('recalculates once the user changes something it depends on', () => {
    const engine = createFormEngine(form, { mode: 'edit', data: { status: 'draft', qty: 2, price: 50, total: 999 } });
    engine.setValue('qty', 3);
    expect(engine.getValue('total')).toBe(150);
  });

  it('calculates an empty calculated value on load', () => {
    const engine = createFormEngine(form, { mode: 'edit', data: { qty: 2, price: 50 } });
    expect(engine.getValue('total')).toBe(100);
  });

  it('does not let logic value actions overwrite saved data on load', () => {
    const engine = createFormEngine(form, { mode: 'edit', data: { status: 'approved', approver: 'Sam' } });
    expect(engine.getValue('approver')).toBe('Sam');
    expect(engine.getField('approver')?.schema.disabled).toBe(true);
  });

  it('fills defaults only for keys missing from the submission', () => {
    const engine = createFormEngine(form, { mode: 'edit', data: { note: 'kept' } });
    expect(engine.getValue('note')).toBe('kept');
    const fresh = createFormEngine(form, { mode: 'edit', data: {} });
    expect(fresh.getValue('note')).toBe('n/a');
  });
});

describe('disableCalculation kill switch', () => {
  it('stops calculation in every mode', () => {
    for (const mode of ['create', 'edit'] as const) {
      const engine = createFormEngine(form, { mode, disableCalculation: true, data: { qty: 2, price: 3 } });
      engine.setValue('qty', 5);
      expect(engine.getValue('total')).toBeUndefined();
    }
  });
});

describe('logic event triggers fire only on a real user edit of the same component (patch item 5)', () => {
  const f: FormSchema = {
    components: [
      { type: 'textfield', key: 'a', label: 'A', input: true },
      {
        type: 'textfield', key: 'b', label: 'B', input: true,
        logic: [{ name: 'on change', trigger: { type: 'event', event: 'change' }, actions: [{ name: 'flag', type: 'property', property: { label: 'Label', value: 'label', type: 'string' }, text: 'Changed' }] }],
      },
    ],
  };

  it('does not fire on load', () => {
    const engine = createFormEngine(f, { data: { a: '1', b: '2' } });
    expect(engine.getField('b')?.schema.label).toBe('B');
  });

  it('does not fire when another field changes', () => {
    const engine = createFormEngine(f, { data: {} });
    engine.setValue('a', 'x');
    expect(engine.getField('b')?.schema.label).toBe('B');
  });

  it('fires on a user edit of its own field', () => {
    const engine = createFormEngine(f, { data: {} });
    engine.setValue('b', 'x');
    expect(engine.getField('b')?.schema.label).toBe('Changed');
  });
});
