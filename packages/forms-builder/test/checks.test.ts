import { describe, expect, it, vi } from 'vitest';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { analyzeForm, diffForms, ensureIds, labToVitest, previewFetch, runLabTests, stripAddedIds, type BuilderLab } from '../src/headless.js';

const quote = (): FormSchema =>
  ensureIds({
    components: [
      { type: 'select', key: 'status', label: 'Status', input: true, data: { values: [{ label: 'Open', value: 'open' }] } },
      { type: 'number', key: 'roe', label: 'ROE', input: true, conditional: { json: { '==': [{ var: 'data.status' }, 'open'] } } },
      {
        type: 'datagrid', key: 'lines', label: 'Lines', input: true,
        components: [
          { type: 'number', key: 'qty', label: 'Qty', input: true },
          { type: 'number', key: 'amount', label: 'Amount', input: true, calculateValue: 'value = (row.qty || 0) * (data.roe || 1);' },
          { type: 'number', key: 'share', label: 'Share', input: true, calculateValue: 'value = data.total ? row.amount / data.total : 0;' },
        ],
      },
      { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: "value = _.sumBy(data.lines, 'amount');" },
      { type: 'textfield', key: 'note', label: 'Note', input: true, validate: { required: true } },
    ],
  });

const byLabel = (a: ReturnType<typeof analyzeForm>, label: string) => [...a.components.values()].find((c) => c.label === label)!;

describe('dependency inspector', () => {
  it('lists what each rule reads and what reads each field, rows included', () => {
    const a = analyzeForm(quote());
    expect(byLabel(a, 'Amount').reads).toEqual([{ slot: 'calculate', fields: ['lines.qty', 'roe'], missing: [], anything: false }]);
    expect(byLabel(a, 'Amount').grid).toBe('lines');
    expect(byLabel(a, 'ROE').reads).toEqual([{ slot: 'condition', fields: ['status'], missing: [], anything: false }]);
    expect(byLabel(a, 'ROE').readBy.map((r) => [byLabel(a, 'Amount').id === r.id, r.slot])).toEqual([[true, 'calculate']]);
    expect(byLabel(a, 'Total').reads[0]!.fields).toEqual(['lines']);
    expect(byLabel(a, 'Status').readBy.map((r) => r.slot)).toEqual(['condition']);
  });

  it('a whole-grid read is not a cycle with a row share of the total', () => {
    expect(analyzeForm(quote()).issues.filter((i) => i.code === 'calculation-cycle')).toEqual([]);
  });
});

describe('lint', () => {
  it('finds duplicate keys, missing references, cycles, clearOnHide sources and unknown reads', () => {
    const form = ensureIds({
      components: [
        { type: 'number', key: 'a', label: 'A', input: true, calculateValue: 'value = data.b + 1;' },
        { type: 'number', key: 'b', label: 'B', input: true, calculateValue: 'value = data.c * 2;' },
        { type: 'number', key: 'c', label: 'C', input: true, calculateValue: { '+': [{ var: 'data.a' }, 1] } },
        { type: 'textfield', key: 'a', label: 'A again', input: true },
        { type: 'checkbox', key: 'more', label: 'More', input: true },
        { type: 'number', key: 'extra', label: 'Extra', input: true, conditional: { show: true, when: 'more', eq: 'true' } },
        { type: 'number', key: 'sum', label: 'Sum', input: true, calculateValue: 'value = (data.extra || 0) + (data.rate || 0);' },
        { type: 'number', key: 'magic', label: 'Magic', input: true, calculateValue: 'value = instance.root.data.a;' },
        { type: 'panel', key: 'p', title: 'Shown when', input: false, components: [], conditional: { show: true, conjunction: 'all', conditions: [{ component: 'missingKey', operator: 'isEqual', value: 1 }] } },
      ] as ComponentSchema[],
    });
    const issues = analyzeForm(form).issues.map((i) => `${i.severity} ${i.code}: ${i.message}`);
    expect(issues).toEqual([
      'error duplicate-key: "A again" uses the key "a", already used by "A" at the same level: they overwrite each other\'s value.',
      'error calculation-cycle: Calculations go round in a circle: "A" → "B" → "C" → "A". Each change recalculates them until the loop limit stops it.',
      'warning missing-reference: Calculated value of "Sum" reads data.rate, but the form has no field there.',
      'warning missing-reference: Shown when of "Shown when" reads missingKey, but the form has no field there.',
      'warning clear-on-hide-source: "Extra" is cleared when hidden (clearOnHide), and "Sum" is calculated from it: hiding it changes its value.',
      'info unknown-reads: Calculated value of "Magic" uses JavaScript that can read any field (instance, eval, …), so it re-runs on every change.',
    ]);
  });

  it('data put under a key by a request button is not a missing field; clearOnHide false is fine', () => {
    const form = ensureIds({
      components: [
        { type: 'button', key: 'load', label: 'Load', input: true, action: 'request', formx: { request: { url: '/x', into: 'offers' } } },
        { type: 'number', key: 'count', label: 'Count', input: true, calculateValue: 'value = (data.offers || []).length;' },
        { type: 'number', key: 'x', label: 'X', input: true, clearOnHide: false, conditional: { json: { var: 'data.count' } } },
        { type: 'number', key: 'y', label: 'Y', input: true, calculateValue: 'value = data.x;' },
      ] as ComponentSchema[],
    });
    expect(analyzeForm(form).issues).toEqual([]);
  });
});

describe('schema diff', () => {
  it('lists added, removed, moved and changed components, and form settings', () => {
    const before = quote();
    const comps = before.components;
    const lines = comps[2]!;
    const after: FormSchema = {
      ...before,
      display: 'wizard',
      components: [
        comps[0]!,
        { ...lines, components: [(lines.components as ComponentSchema[])[1]!, (lines.components as ComponentSchema[])[0]!] },
        { ...comps[1]!, label: 'Rate', validate: { required: true } },
        comps[3]!,
        { id: 'new1', type: 'textfield', key: 'ref', label: 'Reference', input: true },
      ],
    };
    const d = diffForms(before, after);
    const summary = d.map((c) => (c.kind === 'form' ? `form ${c.settings.map((s) => s.path)}` : c.kind === 'changed' ? `changed ${c.label} ${c.settings.map((s) => `${s.path}:${JSON.stringify(s.before)}→${JSON.stringify(s.after)}`).join(' ')}` : c.kind === 'moved' ? `moved ${c.label} ${c.from} → ${c.to}` : `${c.kind} ${c.label} (${c.where})`));
    expect(summary).toEqual([
      'form display',
      'moved Lines top level → top level',
      'moved Amount "Lines" → "Lines"',
      'moved Qty "Lines" → "Lines"',
      'moved Rate top level → top level',
      'changed Rate label:"ROE"→"Rate" validate:undefined→{"required":true}',
      'added Reference (top level)',
      'removed Share ("Lines")',
      'removed Note (top level)',
    ]);
  });

  it('an unchanged form has no changes; ids the builder added are not shown to the host', () => {
    const raw: FormSchema = { components: [{ type: 'panel', key: 'p', input: false, components: [{ type: 'textfield', key: 't', label: 'T', input: true }] }] };
    const added = new Set<string>();
    const withIds = ensureIds(raw, added);
    expect(added.size).toBe(2);
    expect(diffForms(withIds, withIds)).toEqual([]);
    expect(stripAddedIds(withIds, added)).toEqual(raw);
  });
});

describe('test lab', () => {
  const lab: BuilderLab = {
    scenarios: [{ id: 's1', name: 'Open quote, two lines', data: { status: 'open', roe: 2, lines: [{ qty: 1 }, { qty: 3 }], note: 'x' } }],
    tests: [
      {
        id: 't1', name: 'ROE recalculates every line and the total', scenario: 's1',
        steps: [{ do: 'set', path: 'roe', value: 3 }, { do: 'addRow', path: 'lines', row: { qty: 2 } }],
        expect: [{ path: 'lines[0].amount', is: 'equals', value: 3 }, { path: 'total', is: 'equals', value: 18 }, { path: 'note', is: 'valid' }],
      },
      {
        id: 't2', name: 'ROE hides when the status is cleared', scenario: 's1',
        steps: [{ do: 'set', path: 'status', value: '' }],
        expect: [{ path: 'roe', is: 'hidden' }, { path: 'note', is: 'required' }],
      },
      { id: 't3', name: 'Note is required', steps: [], expect: [{ path: 'note', is: 'error', value: 'required' }, { path: 'total', is: 'equals', value: 99 }] },
      { id: 't4', name: 'Missing scenario', scenario: 'gone', steps: [], expect: [] },
    ],
  };

  it('runs tests headless: passes, readable failures, and a test whose scenario is gone', () => {
    const results = runLabTests(quote(), lab);
    expect(results.map((r) => [r.name, r.pass, r.failures])).toEqual([
      ['ROE recalculates every line and the total', true, []],
      ['ROE hides when the status is cleared', true, []],
      ['Note is required', false, ['expected total equals 99, but it is 0']],
      ['Missing scenario', false, ['the test stopped: scenario "gone" no longer exists']],
    ]);
  });

  it('a schema change that breaks a behaviour fails its test', () => {
    const form = quote();
    const broken = { ...form, components: form.components.map((c) => (c.key === 'total' ? { ...c, calculateValue: "value = _.sumBy(data.lines, 'qty');" } : c)) };
    expect(runLabTests(broken, lab)[0]!.failures).toEqual(['expected total equals 18, but it is 6']);
  });

  it('exports a Vitest file that runs the same tests', () => {
    const file = labToVitest(lab);
    expect(file).toContain("import { runLabTest, type BuilderLab } from '@formx/forms-builder/headless';");
    expect(file).toContain('"name": "Note is required"');
  });

  it('preview fetch: mocks answer, GET goes to the network, other methods are refused', async () => {
    const real = vi.fn(async () => new Response('[]', { status: 200 }));
    const log = vi.fn();
    const f = previewFetch([{ url: '/api/rates', body: { usd: 1.1 }, status: 200 }], log, real as unknown as typeof fetch);
    expect(await (await f('https://x.test/api/rates?d=1')).json()).toEqual({ usd: 1.1 });
    await f('https://x.test/api/other');
    const blocked = await f('https://x.test/api/save', { method: 'POST', body: '{}' });
    expect(blocked.status).toBe(403);
    expect(real).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.map((c) => c[0].outcome)).toEqual(['mocked', 'network', 'blocked']);
  });
});

describe('record mode', () => {
  it('turns preview edits into steps and calculated values into expectations; the test passes', async () => {
    const { recordTest, runLabTest } = await import('../src/headless.js');
    const { createFormEngine } = await import('@formx/forms-core');
    const form = quote();
    const start = { status: 'open', roe: 2, lines: [{ qty: 1 }, { qty: 3 }], note: 'x' };
    // What a user does in the preview: change the ROE, edit a line, add one, remove none.
    const e = createFormEngine(form, { data: structuredClone(start) });
    e.setValue('roe', 4, { userEdit: true });
    e.setValue('lines[1].qty', 5, { userEdit: true });
    e.addRow('lines', { qty: 2 });
    const t = recordTest(form, start, e.getData(), { name: 'recorded', scenario: 's1' });
    expect(t.steps).toEqual([
      { do: 'set', path: 'roe', value: 4 },
      { do: 'set', path: 'lines[1].qty', value: 5 },
      { do: 'addRow', path: 'lines', row: { qty: 2 } },
    ]);
    expect(t.expect).toContainEqual({ path: 'total', is: 'equals', value: 32 });
    expect(t.expect).toContainEqual({ path: 'lines[2].amount', is: 'equals', value: 8 });
    expect(runLabTest(form, t, [{ id: 's1', name: 's', data: start }]).failures).toEqual([]);
  });
});
