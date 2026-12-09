import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRegistry, type SheetColumn } from '@formx/forms-core';
import { registerFilterOperator, matches, OPERATORS, toWhere, toQueryBuilder } from '@formx/forms-core/grid';
import { createDefaultRegistry, createReactRegistry, defineComponent, Form, registerPickListLayout, useField, type FormHandle, defaultReactRegistry, preloadComponents } from '../src/index.js';

// The Pick List loads on demand; load it before rendering, as a form does when it gets its schema.
beforeAll(() => preloadComponents(defaultReactRegistry));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const Boom = () => {
  throw new Error('kaboom');
};

describe('custom components (Phase 4)', () => {
  it('a component that throws shows a message in its place; the rest of the form works and the host hears about it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const registry = createDefaultRegistry();
    registry.register(defineComponent({ type: 'boom', render: Boom }));
    let handle: FormHandle | null = null;
    const seen: Array<{ key: string }> = [];
    render(
      <Form
        schema={{ components: [{ type: 'boom', key: 'b', label: 'Broken one', input: true }, { type: 'textfield', key: 'name', label: 'Name', input: true }] }}
        registry={registry}
        ref={(h) => (handle = h)}
        options={{ onComponentError: (info) => seen.push(info) }}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('Broken one could not be shown');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    expect(handle!.engine.getValue('name')).toBe('Ada');
    expect(seen.map((s) => s.key)).toEqual(['b']);
  });

  it("an engine-side function that throws does not break the engine (validate reports, normalize keeps the value)", () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const core = createRegistry();
    core.register({
      type: 'fragile',
      normalize: () => {
        throw new Error('n');
      },
      validate: () => {
        throw new Error('v');
      },
      toString: () => {
        throw new Error('t');
      },
    });
    const def = core.get('fragile');
    expect(def.normalize!(5, { type: 'fragile', key: 'x' })).toBe(5);
    expect(def.validate!(5, { data: {}, row: {}, schema: { type: 'fragile', key: 'x' } })).toMatch(/could not check/);
    expect(def.toString!(5, { type: 'fragile', key: 'x' })).toBe('5');
  });

  it('a component can load on demand (defineComponent load)', async () => {
    const Loaded = () => {
      const f = useField();
      return <output aria-label="loaded">{String(f.value)}</output>;
    };
    const load = vi.fn(async () => ({ default: Loaded }));
    const registry = createDefaultRegistry();
    registry.register(defineComponent({ type: 'later', load }));
    expect(load).not.toHaveBeenCalled();
    render(<Form schema={{ components: [{ type: 'later', key: 'l', input: true }] }} registry={registry} data={{ l: 7 }} />);
    expect((await screen.findByLabelText('loaded')).textContent).toBe('7');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('registering a class or a definition without render is refused with a clear message', () => {
    const r = createReactRegistry(createRegistry());
    // eslint-disable-next-line no-restricted-syntax -- checks that a class is refused
    expect(() => r.register(class X {} as never)).toThrow(/definition objects only/);
    expect(() => r.register({ type: 'nothing' } as never)).toThrow(/needs a type and a render/);
  });

  it('a registered filter operator is offered for its kinds, filters rows, and reaches the server', () => {
    registerFilterOperator({
      op: 'withinDays',
      label: 'is within N days of today',
      arity: 1,
      kinds: ['date'],
      queryOperator: 'withinDays',
      test: (v, item) => Math.abs(Date.parse(String(v)) - Date.parse('2026-11-14')) <= Number(item.value) * 86_400_000,
      where: (field, v, quote) => `ABS(julianday(${field}) - julianday('now')) <= ${quote(Number(v))}`,
    });
    expect(OPERATORS.date.map((o) => o.op)).toContain('withinDays');
    expect(OPERATORS.text.map((o) => o.op)).not.toContain('withinDays');
    const col: SheetColumn = { key: 'due', label: 'Due', schema: { type: 'datetime', key: 'due' }, editor: 'date', width: 100, align: 'left' };
    const item = { id: 'a', key: 'due', op: 'withinDays', value: 3 };
    expect(matches('2026-11-16', item, col)).toBe(true);
    expect(matches('2026-12-30', item, col)).toBe(false);
    const q = toQueryBuilder({ items: [item], logic: 'and' }, [col]);
    expect(q.rules[0]).toMatchObject({ operator: 'withinDays', value: 3 });
    expect(toWhere(q)).toBe("(ABS(julianday(due) - julianday('now')) <= 3)");
  });

  it('a custom Pick List suggestion layout is used when the component names it', async () => {
    registerPickListLayout('twoLine', ({ record, display }) => (
      <span>
        <b>{display}</b> <small>{String(record.country)}</small>
      </span>
    ));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{ id: '1', name: 'Alpha Re', country: 'Japan' }]), { headers: { 'content-type': 'application/json' } })));
    render(
      <Form
        schema={{
          components: [
            { type: 'PickListComponent', key: 'acc', label: 'Account', input: true, formx: { picklist: { layout: 'twoLine', displayField: 'name', minChars: 1, debounceMs: 0, search: { method: 'GET', url: 'https://api.test/accounts?q={{text}}' } } } },
          ],
        }}
      />,
    );
    const box = screen.getByRole('combobox');
    await act(async () => fireEvent.change(box, { target: { value: 'al' } }));
    expect(await screen.findByText('Japan')).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
