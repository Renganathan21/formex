import { describe, expect, it } from 'vitest';
import { buildTree, createFormEngine, defaultRegistry, type ComponentSchema, type FormSchema } from '../src/index.js';
import { formatPath } from '../src/utils/path.js';

/**
 * Phase 3 performance work: calculations only for the columns and rows a change reaches,
 * condition / logic / refresh passes only over components that have them, visibility only
 * when something it depends on changed, validation only of dirty fields, a tree built once
 * per load, and formula contexts built only with the names a formula uses. Each must give
 * exactly the results of doing all the work.
 */

const form: FormSchema = {
  components: [
    { type: 'number', key: 'roe', label: 'ROE', input: true },
    { type: 'checkbox', key: 'showNotes', label: 'Show notes', input: true },
    { type: 'textfield', key: 'notes', label: 'Notes', input: true, conditional: { show: true, when: 'showNotes', eq: 'true' } },
    {
      type: 'datagrid', key: 'lines', label: 'Lines', input: true,
      components: [
        { type: 'number', key: 'qty', label: 'Qty', input: true },
        { type: 'number', key: 'price', label: 'Price', input: true },
        { type: 'number', key: 'amount', label: 'Amount', input: true, calculateValue: 'value = (row.qty || 0) * (row.price || 0) * (data.roe || 1);' },
        { type: 'number', key: 'share', label: 'Share', input: true, calculateValue: 'value = data.total ? Math.round((row.amount / data.total) * 1000) / 1000 : 0;' },
        { type: 'textfield', key: 'tag', label: 'Tag', input: true, calculateValue: 'value = rowIndex + ":" + (parentRow === data ? "root" : "other");' },
        {
          type: 'datagrid', key: 'parts', label: 'Parts', input: true,
          components: [
            { type: 'number', key: 'w', label: 'W', input: true },
            { type: 'number', key: 'w2', label: 'W2', input: true, calculateValue: 'value = (row.w || 0) * 2 + (parentRow.qty || 0);' },
          ],
        },
        { type: 'number', key: 'partsTotal', label: 'Parts total', input: true, calculateValue: 'value = (row.parts || []).reduce((s, p) => s + (p.w2 || 0), 0);' },
      ],
    },
    { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: 'value = (data.lines || []).reduce((s, r) => s + (r.amount || 0), 0);' },
    { type: 'number', key: 'rowCount', label: 'Rows', input: true, calculateValue: 'value = (data.lines || []).length;' },
    { type: 'textfield', key: 'who', label: 'Who', input: true, calculateValue: 'value = instance.component.key + "/" + self.key;' },
    { type: 'number', key: 'viaEval', label: 'Via eval', input: true, calculateValue: 'value = eval("data.roe") || 0;' },
    {
      type: 'datamap', key: 'rates', label: 'Rates', input: true,
      valueComponent: { type: 'number', key: 'value', label: 'Rate', input: true },
    },
    { type: 'number', key: 'rateSum', label: 'Rate sum', input: true, calculateValue: 'value = Object.values(data.rates || {}).reduce((s, v) => s + (Number(v) || 0), 0);' },
  ],
};

/** A seeded pseudo-random sequence, so a failure reproduces. */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

describe('incremental results equal a full recalculation', () => {
  for (const seed of [1, 7, 42, 2026]) {
    it(`random edits, row adds / removes and conditions (seed ${seed})`, () => {
      const r = rng(seed);
      const start = {
        roe: 1,
        lines: [
          { qty: 1, price: 10, parts: [{ w: 1 }] },
          { qty: 2, price: 5, parts: [] },
          { qty: 3, price: 2, parts: [{ w: 2 }, { w: 3 }] },
        ],
        rates: { a: 1, b: 2 },
      };
      const e = createFormEngine(form, { data: structuredClone(start) });
      for (let step = 0; step < 60; step++) {
        const lines = (e.getValue('lines') as Array<{ parts?: unknown[] }>) ?? [];
        const pick = Math.floor(r() * 9);
        const row = Math.floor(r() * Math.max(1, lines.length));
        const n = Math.floor(r() * 20);
        if (pick === 0) e.setValue('roe', n || 1, { userEdit: true });
        else if (pick === 1 && lines.length) e.setValue(`lines[${row}].qty`, n, { userEdit: true });
        else if (pick === 2 && lines.length) e.setValue(`lines[${row}].price`, n, { userEdit: true });
        else if (pick === 3) e.addRow('lines', { qty: n, price: 1, parts: [] }, Math.floor(r() * (lines.length + 1)));
        else if (pick === 4 && lines.length > 1) e.removeRow('lines', row);
        else if (pick === 5 && lines.length) e.addRow(`lines[${row}].parts`, { w: n });
        else if (pick === 6 && lines.length && (lines[row]?.parts?.length ?? 0) > 0) e.setValue(`lines[${row}].parts[0].w`, n, { userEdit: true });
        else if (pick === 7) e.setValue('showNotes', !e.getValue('showNotes'), { userEdit: true });
        else if (pick === 8) e.setValue(`rates.${r() < 0.5 ? 'a' : 'c'}`, n, { userEdit: true });
        if (e.getValue('showNotes')) e.setValue('notes', `note ${step}`, { userEdit: true });

        // A fresh engine on the same data computes every calculation from scratch.
        const fresh = createFormEngine(form, { data: structuredClone(e.getData()) as Record<string, unknown> });
        expect(e.getData(), `step ${step}`).toEqual(fresh.getData());
        expect(e.getField('notes')?.visible, `step ${step}`).toBe(fresh.getField('notes')?.visible);
      }
    });
  }

  it('formulas get instance / self, parentRow, rowIndex and eval access as before', () => {
    const e = createFormEngine(form, { data: { roe: 3, lines: [{ qty: 2, price: 1, parts: [{ w: 1 }] }] } });
    expect(e.getValue('who')).toBe('who/who');
    expect(e.getValue('viaEval')).toBe(3);
    // A top-level row's parentRow is the form data (unchanged behaviour).
    expect(e.getValue('lines[0].tag')).toBe('0:root');
    expect(e.getValue('lines[0].parts[0].w2')).toBe(4);
    e.setValue('lines[0].qty', 5, { userEdit: true });
    expect(e.getValue('lines[0].parts[0].w2')).toBe(7);
    expect(e.getValue('lines[0].partsTotal')).toBe(7);
  });

  it('errors after a change: only edited fields, in form order, and server errors', () => {
    const f: FormSchema = {
      components: [
        { type: 'textfield', key: 'a', label: 'A', input: true, validate: { required: true } },
        { type: 'textfield', key: 'b', label: 'B', input: true, validate: { required: true } },
        { type: 'textfield', key: 'c', label: 'C', input: true, validate: { required: true } },
      ],
    };
    const e = createFormEngine(f);
    const paths = (en: typeof e) => en.getErrors().map((x) => formatPath(x.path as never));
    expect(e.getErrors()).toEqual([]);
    e.setValue('c', '', { userEdit: true });
    e.setValue('a', '', { userEdit: true });
    expect(paths(e)).toEqual(['a', 'c']);
    e.setServerErrors([{ path: 'b', message: 'Taken' }]);
    // b is validated because of its server error, so its required error shows too.
    expect(paths(e)).toEqual(['a', 'b', 'b', 'c']);
    e.setServerErrors([]);
    expect(paths(e)).toEqual(['a', 'c']);
  });
});

describe('tree paths are built incrementally with the same results', () => {
  it('pathStr, templatePath and ids match the full computation, nested forms and data maps included', () => {
    const schema: ComponentSchema[] = [
      ...(form.components as ComponentSchema[]),
      { type: 'container', key: 'box', label: 'Box', input: true, components: [{ type: 'textfield', key: 'deep.er', label: 'Deep', input: true }] },
      { type: 'panel', key: 'p', label: 'P', input: false, components: [{ type: 'textfield', key: 'inPanel', label: 'In panel', input: true }] },
      { type: 'form', key: 'sub', label: 'Sub', input: true, components: [{ type: 'textfield', key: 'name', label: 'Name', input: true }] },
    ];
    const data = { lines: [{ parts: [{ w: 1 }, { w: 2 }] }, { parts: [] }], rates: { a: 1, 'b c': 2 }, box: {}, sub: { data: {} } };
    const tree = buildTree(schema, data, defaultRegistry);
    expect(tree.all.length).toBeGreaterThan(20);
    for (const n of tree.all) {
      expect(n.pathStr).toBe(formatPath(n.path));
      expect(n.templatePath).toBe(n.path.slice(n.dataRoot.length).filter((s) => typeof s === 'string').join('.'));
      const scope = n.rowScopes[0] ?? [];
      if (!n.pathStr) expect(n.id).toBe(`${n.fullPath}#${formatPath(n.parent && n.parent.path.length ? (n.parent.kind === 'array' ? scope : n.parent.path) : scope)}~`);
    }
    expect(tree.byPath.get('lines[0].parts[1].w')?.templatePath).toBe('lines.parts.w');
    expect(tree.byPath.get('box.deep.er')?.templatePath).toBe('box.deep.er');
    expect(tree.byPath.get('sub.data.name')?.templatePath).toBe('name');
  });
});
