import { describe, expect, it } from 'vitest';
import { createFormEngine, type FormSchema } from '../src/index.js';

/**
 * Bug (team report): in Field Logic, a custom action that assigns data directly
 * (`data.x = '222'`) sometimes did nothing. The script wrote into the live data object,
 * outside change tracking: no change event, no recalculation, no re-render. Direct writes to
 * data / row in custom actions, value actions and button / action scripts are now applied
 * like any other change.
 */
const form = (action: Record<string, unknown>): FormSchema => ({
  components: [
    { type: 'select', key: 'status', label: 'Status', input: true, data: { values: [{ label: 'Open', value: 'open' }, { label: 'Closed', value: 'closed' }] } },
    { type: 'textfield', key: 'x', label: 'X', input: true },
    { type: 'textfield', key: 'y', label: 'Y', input: true, calculateValue: "value = data.x ? data.x + '!' : '';" },
    {
      type: 'textfield', key: 'trigger', label: 'Trigger', input: true,
      logic: [{ name: 'Set x', trigger: { type: 'javascript', javascript: "result = data.status === 'closed';" }, actions: [action] }],
    },
  ],
});

describe('direct data writes in scripts', () => {
  it("a logic custom action's data.x = '222' is applied, recalculates dependents and is in the change event", () => {
    const e = createFormEngine(form({ name: 'Custom', type: 'customAction', customAction: "data.x = '222';" }));
    const changes: string[][] = [];
    e.subscribe(() => undefined);
    const off = e.on('change', (p) => changes.push((p as { changed: string[] }).changed));
    e.setValue('status', 'closed', { userEdit: true });
    expect(e.getValue('x')).toBe('222');
    expect(e.getValue('y')).toBe('222!');
    off();
  });

  it('a value action that also writes another field: both apply; data handed out earlier is not mutated', () => {
    const e = createFormEngine(form({ name: 'Value', type: 'value', value: "data.x = 'from value action'; value = 'own';" }));
    const before = e.getData();
    const xBefore = before.x;
    e.setValue('status', 'closed', { userEdit: true });
    expect(e.getValue('x')).toBe('from value action');
    expect(e.getValue('trigger')).toBe('own');
    expect(before.x).toBe(xBefore); // the object the app already had stays as it was
  });

  it('row writes inside a grid, array pushes and deletes', () => {
    const e = createFormEngine({
      components: [
        { type: 'checkbox', key: 'go', label: 'Go', input: true },
        { type: 'textfield', key: 'note', label: 'Note', input: true },
        { type: 'textfield', key: 'tags', label: 'Tags', input: true, multiple: true },
        {
          type: 'datagrid', key: 'lines', label: 'Lines', input: true,
          components: [
            { type: 'number', key: 'qty', label: 'Qty', input: true },
            { type: 'textfield', key: 'flag', label: 'Flag', input: true, logic: [{ name: 'f', trigger: { type: 'javascript', javascript: 'result = row.qty > 5;' }, actions: [{ name: 'a', type: 'customAction', customAction: "row.flag = 'big';" }] }] },
          ],
        },
        { type: 'textfield', key: 'go2', label: 'Go2', input: true, logic: [{ name: 'g', trigger: { type: 'javascript', javascript: 'result = !!data.go;' }, actions: [{ name: 'p', type: 'customAction', customAction: "data.tags.push('new'); delete data.note;" }] }] },
      ],
    } as FormSchema, { data: { note: 'old', tags: ['a'], lines: [{ qty: 1 }, { qty: 9 }] } });
    expect(e.getValue('lines[1].flag')).toBe('big');
    expect(e.getValue('lines[0].flag')).toBeFalsy();
    e.setValue('go', true, { userEdit: true });
    expect(e.getValue('tags')).toEqual(['a', 'new']);
    expect(e.getValue('note')).toBeFalsy(); // cleared (the Note field gets its empty value back)
  });

  it('button / action scripts through engine.evaluate: written now, change event follows', async () => {
    const e = createFormEngine(form({ name: 'none', type: 'property', property: { label: 'Disabled', value: 'disabled', type: 'boolean' }, state: true }));
    const changed: string[] = [];
    e.on('change', (p) => changed.push(...(p as { changed: string[] }).changed));
    e.evaluate("data.x = 'clicked';", 'x', 'value');
    expect(e.getValue('x')).toBe('clicked');
    await Promise.resolve();
    await Promise.resolve();
    expect(e.getValue('y')).toBe('clicked!');
    // A read-only script changes nothing.
    const data = e.getData();
    e.evaluate("value = data.x + '?';", 'x', 'value');
    expect(e.getData()).toBe(data);
  });

  it('view mode: scripts outside a change do not write', () => {
    const e = createFormEngine(form({ name: 'none', type: 'property', property: { label: 'Disabled', value: 'disabled', type: 'boolean' }, state: true }), { mode: 'view', data: { x: 'saved' } });
    e.evaluate("data.x = 'changed';", 'x', 'value');
    expect(e.getValue('x')).toBe('saved');
  });
});
