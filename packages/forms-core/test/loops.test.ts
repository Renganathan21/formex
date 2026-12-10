import { describe, expect, it, vi } from 'vitest';
import { createFormEngine, type FormSchema, type LoopInfo } from '../src/index.js';

/**
 * redrawOn / calculateValue / logic loops must never recurse or hang: every change runs a
 * bounded number of settle passes, a field is rewritten at most three times per change, and
 * change handlers that call setValue are queued, not nested. Each stopped loop is reported.
 */
describe('loop protection', () => {
  it('two calculations that redraw on each other stop and report, without hanging', () => {
    const loops: LoopInfo[] = [];
    const form: FormSchema = {
      components: [
        { type: 'number', key: 'a', label: 'A', input: true, redrawOn: 'b', calculateValue: 'value = (data.b || 0) + 1;' },
        { type: 'number', key: 'b', label: 'B', input: true, redrawOn: ['a'], calculateValue: 'value = (data.a || 0) + 1;' },
        { type: 'number', key: 'seed', label: 'Seed', input: true },
      ],
    };
    const e = createFormEngine(form, { onLoop: (i) => loops.push(i) });
    const t0 = performance.now();
    e.setValue('a', 10, { userEdit: true });
    expect(performance.now() - t0).toBeLessThan(500);
    expect(loops.length).toBeGreaterThan(0);
    expect(loops.flatMap((l) => l.paths)).toEqual(expect.arrayContaining(['a']));
  });

  it('redrawOn "data" fields that converge settle quietly (the receivable-allocation pattern)', () => {
    const onLoop = vi.fn();
    const form: FormSchema = {
      components: [
        { type: 'number', key: 'amount', label: 'Amount', input: true },
        { type: 'number', key: 'allocated', label: 'Allocated', input: true, redrawOn: 'data', calculateValue: 'value = (data.amount || 0) / 2;' },
        { type: 'number', key: 'balance', label: 'Balance', input: true, redrawOn: 'data', calculateValue: 'value = (data.amount || 0) - (data.allocated || 0);' },
      ],
    };
    const e = createFormEngine(form, { onLoop });
    e.setValue('amount', 100, { userEdit: true });
    expect(e.getData()).toMatchObject({ allocated: 50, balance: 50 });
    expect(onLoop).not.toHaveBeenCalled();
  });

  it('a logic value action that keeps changing its own field is capped', () => {
    const loops: LoopInfo[] = [];
    const form: FormSchema = {
      components: [
        { type: 'number', key: 'n', label: 'N', input: true },
        {
          type: 'number', key: 'counter', label: 'Counter', input: true,
          logic: [{ name: 'tick', trigger: { type: 'javascript', javascript: 'result = true;' }, actions: [{ name: 'inc', type: 'value', value: 'value = (data.counter || 0) + 1;' }] }],
        },
      ],
    };
    const e = createFormEngine(form, { onLoop: (i) => loops.push(i) });
    e.setValue('n', 1, { userEdit: true });
    expect(loops.some((l) => l.kind === 'oscillating' || l.kind === 'unsettled')).toBe(true);
    expect(e.getValue('counter')).toBeLessThan(10);
  });

  it('onChange handlers that call setValue are queued, not nested, and stopped when they loop', () => {
    const loops: LoopInfo[] = [];
    const e = createFormEngine({ components: [{ type: 'number', key: 'x', label: 'X', input: true }] }, { onLoop: (i) => loops.push(i) });
    let depth = 0;
    let maxDepth = 0;
    e.on('change', () => {
      depth++;
      maxDepth = Math.max(maxDepth, depth);
      e.setValue('x', ((e.getValue('x') as number) ?? 0) + 1, { userEdit: false });
      depth--;
    });
    e.setValue('x', 1, { userEdit: true });
    expect(maxDepth).toBe(1);
    expect(loops.some((l) => l.kind === 'reentrant')).toBe(true);
  });
});

describe('Form.io 5.2.5 parity found with real host application forms', () => {
  it('allowCalculateOverride keeps the submitted value on load (fromSubmission lock)', () => {
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'src', label: 'Src', input: true },
        { type: 'textfield', key: 'copy', label: 'Copy', input: true, allowCalculateOverride: true, calculateValue: 'value = data.src;' },
      ],
    };
    expect(createFormEngine(form, { data: { src: 'A', copy: '' } }).getValue('copy')).toBe('');
    expect(createFormEngine(form).getValue('copy')).toBeFalsy();
    const fresh = createFormEngine(form);
    fresh.setValue('src', 'B', { userEdit: true });
    expect(fresh.getValue('copy')).toBe('B');
  });

  it('logic triggers in legacy { show, when, eq } shape fire', () => {
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'status', label: 'Status', input: true },
        {
          type: 'datetime', key: 'sentDate', label: 'Sent Date', input: true,
          logic: [{ name: 'req', trigger: { type: 'simple', simple: { show: true, when: 'status', eq: 'Debit note sent' } }, actions: [{ name: 'r', type: 'property', property: { label: 'Required', type: 'boolean', value: 'validate.required' }, state: true }] }],
        },
      ],
    };
    const e = createFormEngine(form);
    e.setValue('status', 'Debit note sent', { userEdit: true });
    expect(e.validate().map((x) => x.formattedKeyOrPath)).toContain('sentDate');
  });

  it('event "blur" logic runs on touch(), not on every keystroke', () => {
    const form: FormSchema = {
      components: [
        {
          type: 'number', key: 'amt', label: 'Amt', input: true,
          logic: [{ name: 'neg', trigger: { type: 'event', event: 'blur' }, actions: [{ name: 'n', type: 'value', value: 'value = -Math.abs(value);' }] }],
        },
      ],
    };
    const e = createFormEngine(form);
    e.setValue('amt', 5, { userEdit: true });
    expect(e.getValue('amt')).toBe(5);
    e.touch('amt');
    expect(e.getValue('amt')).toBe(-5);
  });

  it('buttons with input: false keep no value in the data', () => {
    const e = createFormEngine({ components: [
      { type: 'button', key: 'hook', label: 'Hook', action: 'custom', input: false },
      { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true },
    ] });
    expect(e.getData()).not.toHaveProperty('hook');
    expect(e.getData()).toHaveProperty('submit', false);
  });
});
