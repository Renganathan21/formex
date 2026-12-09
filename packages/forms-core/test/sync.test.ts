import { describe, expect, it } from 'vitest';
import { createFormEngine, type FormSchema } from '../src/index.js';

/** formx.sync: one row's Final ROE is copied to every row with the same currency and status. */
const form = (sync: Record<string, unknown> = { matchOn: ['currencyName', 'status'] }): FormSchema => ({
  components: [
    {
      type: 'datagrid', key: 'rows', label: 'Rows', input: true,
      components: [
        { type: 'textfield', key: 'currencyName', label: 'Currency', input: true },
        { type: 'textfield', key: 'status', label: 'Status', input: true },
        { type: 'number', key: 'orig', label: 'Orig', input: true },
        {
          type: 'number', key: 'roe', label: 'Final ROE', input: true, formx: { sync },
          logic: [{ name: 'lock', trigger: { type: 'javascript', javascript: "result = row.status === 'Locked';" }, actions: [{ name: 'd', type: 'property', property: { label: 'Disabled', type: 'boolean', value: 'disabled' }, state: true }] }],
        },
        { type: 'number', key: 'usd', label: 'USD', input: true, disabled: true, calculateValue: 'value = row.roe ? Number((row.orig / row.roe).toFixed(2)) : 0;' },
      ],
    },
    { type: 'number', key: 'total', label: 'Total', input: true, disabled: true, calculateValue: "value = _.round(_.sumBy(data.rows, 'usd'), 2);" },
  ],
});
const data = () => ({
  rows: [
    { currencyName: 'INR', status: 'Open', orig: 830, roe: 83 },
    { currencyName: 'INR', status: 'Open', orig: 1660, roe: 83 },
    { currencyName: 'inr ', status: 'Open', orig: 83, roe: 83 },
    { currencyName: 'INR', status: 'Transaction Assigned', orig: 83, roe: 83 },
    { currencyName: 'EUR', status: 'Open', orig: 92, roe: 0.92 },
    { currencyName: 'INR', status: 'Locked', orig: 83, roe: 83 },
  ],
});

describe('formx.sync (same currency + same status share one value)', () => {
  it('copies the edited ROE to matching rows only, and recalculates them in the same change', () => {
    const e = createFormEngine(form(), { data: data() });
    const changes: string[][] = [];
    e.on('change', (p) => changes.push((p as { changed: string[] }).changed));
    e.setValue('rows[0].roe', 80, { userEdit: true });
    const rows = e.getValue('rows') as Array<{ roe: number; usd: number }>;
    expect(rows.map((r) => r.roe)).toEqual([80, 80, 80, 83, 0.92, 83]); // row 2 matches despite case/space; status and EUR differ
    expect(rows.map((r) => r.usd)).toEqual([10.38, 20.75, 1.04, 1, 100, 1]);
    expect(e.getValue('total')).toBe(134.17);
    expect(changes).toHaveLength(1); // one change cycle, one recalculation
  });

  it('never writes a locked (logic-disabled) cell, even when currency and status match', () => {
    const d = data();
    d.rows.push({ currencyName: 'INR', status: 'Locked', orig: 83, roe: 83 });
    const e = createFormEngine(form(), { data: d });
    e.setValue('rows[5].roe', 70, { userEdit: true }); // locked cell edited through the API: the other Locked row stays
    expect(e.getValue('rows[6].roe')).toBe(83);
  });

  it('a row with no currency yet never syncs to other blank rows', () => {
    const e = createFormEngine(form(), { data: { rows: [{ status: 'Open', roe: 1 }, { status: 'Open', roe: 1 }] } });
    e.setValue('rows[0].roe', 5, { userEdit: true });
    expect(e.getValue('rows[1].roe')).toBe(1);
  });

  it('matchOn with only the currency ignores status; object values compare by id', () => {
    const e = createFormEngine(form({ matchOn: ['currencyName'] }), { data: data() });
    e.setValue('rows[0].roe', 81, { userEdit: true });
    expect((e.getValue('rows') as Array<{ roe: number }>).map((r) => r.roe)).toEqual([81, 81, 81, 81, 0.92, 83]);
    const obj = createFormEngine(
      { components: [{ type: 'datagrid', key: 'g', input: true, components: [{ type: 'textfield', key: 'cur', input: true }, { type: 'number', key: 'roe', input: true, formx: { sync: { matchOn: ['cur'] } } }] }] },
      { data: { g: [{ cur: { id: 'c1', name: 'INR' }, roe: 1 }, { cur: { id: 'c1', name: 'INR (old label)' }, roe: 1 }, { cur: { id: 'c2' }, roe: 1 }] } },
    );
    obj.setValue('g[0].roe', 9, { userEdit: true });
    expect((obj.getValue('g') as Array<{ roe: number }>).map((r) => r.roe)).toEqual([9, 9, 1]);
  });

  it('inside a batch (paste) every pasted cell syncs and the batch is still one change', () => {
    const e = createFormEngine(form(), { data: data() });
    let n = 0;
    e.on('change', () => n++);
    e.batch(() => {
      e.setValue('rows[0].roe', 82, { userEdit: true });
      e.setValue('rows[4].roe', 0.9, { userEdit: true });
    });
    expect((e.getValue('rows') as Array<{ roe: number }>).map((r) => r.roe)).toEqual([82, 82, 82, 83, 0.9, 83]);
    expect(n).toBe(1);
  });
});
