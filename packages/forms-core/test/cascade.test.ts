import { describe, expect, it } from 'vitest';
import { createFormEngine, type FormSchema } from '../src/index.js';

const sel = (key: string, parent?: string, extra: Record<string, unknown> = {}) => ({
  type: 'select', key, label: key, input: true, dataSrc: 'values', data: { values: [] },
  ...(parent ? { formx: { cascade: { dependsOn: [{ field: parent }] } } } : {}),
  ...extra,
});

describe('cascading selects (formx.cascade)', () => {
  it('clears a child when its parent changes, and so down the chain', () => {
    const form = { components: [sel('country'), sel('state', 'country'), sel('city', 'state')] } as FormSchema;
    const e = createFormEngine(form, { data: { country: 'IN', state: 'TN', city: 'CHN' } });
    // Loading saved data never clears anything.
    expect(e.getValue('city')).toBe('CHN');
    e.setValue('state', 'KA');
    expect(e.getValue('city')).toBe('');
    expect(e.getValue('country')).toBe('IN');
    e.setValue('city', 'BLR');
    e.setValue('country', 'US');
    expect(e.getValue('state')).toBe('');
    expect(e.getValue('city')).toBe('');
  });

  it('keeps the value with clear: false', () => {
    const form = { components: [sel('country'), sel('state', undefined, { formx: { cascade: { dependsOn: [{ field: 'country' }], clear: false } } })] } as FormSchema;
    const e = createFormEngine(form, { data: { country: 'IN', state: 'TN' } });
    e.setValue('country', 'US');
    expect(e.getValue('state')).toBe('TN');
  });

  it('works per grid row: only the same row is cleared, and lookup reads the row first', () => {
    const form = { components: [{ type: 'datagrid', key: 'rows', input: true, components: [sel('country'), sel('state', 'country')] }] } as FormSchema;
    const e = createFormEngine(form, { data: { rows: [{ country: 'IN', state: 'TN' }, { country: 'IN', state: 'KA' }] } });
    e.setValue('rows[1].country', 'US');
    expect(e.getValue('rows[0].state')).toBe('TN');
    expect(e.getValue('rows[1].state')).toBe('');
    expect(e.lookup('rows[0].state', 'country')).toEqual({ path: 'rows[0].country', value: 'IN' });
    expect(e.lookup('rows[1].state', 'country').value).toBe('US');
  });
});
