import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFormEngine, type FormSchema } from '@formx/forms-core';
import { AuthContext, Form, type FormHandle } from '../src/index.js';
import { resolveValue, runActions, type ActionContext } from '../src/actions.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function actx(engine = createFormEngine({ components: [{ type: 'number', key: 'qty', input: true }] }), extra: Partial<ActionContext> = {}): ActionContext {
  return { engine, showErrors: () => [], emit: () => undefined, submit: async () => undefined, reset: () => undefined, ...extra };
}

describe('action steps', () => {
  it('values: literals, {{ expr }} keeps the type, text templates, JSON Logic, js, and item scope', () => {
    const c = actx();
    c.engine.setValue('qty', 3);
    expect(resolveValue(5, c)).toBe(5);
    expect(resolveValue('{{ data.qty * 2 }}', c)).toBe(6);
    expect(resolveValue('Qty {{ data.qty }}', c)).toBe('Qty 3');
    expect(resolveValue({ '+': [{ var: 'data.qty' }, 1] }, c)).toBe(4);
    expect(resolveValue({ js: 'value = data.qty - 1' }, c)).toBe(2);
    expect(resolveValue('{{ item.id }}', { ...c, scope: { item: { id: 'p1' } } })).toBe('p1');
    expect(resolveValue({ name: 'plain object' }, c)).toEqual({ name: 'plain object' });
  });

  it('set / toggle write screen state (page.x), lists honour max, and "when" branches', async () => {
    const c = actx();
    await runActions(
      [
        { type: 'set', path: 'page.tab', value: 'plans' },
        { type: 'toggle', path: 'page.compare', value: 'a', max: 2 },
        { type: 'toggle', path: 'page.compare', value: 'b', max: 2 },
        { type: 'toggle', path: 'page.compare', value: 'c', max: 2 },
        { type: 'toggle', path: 'page.compare', value: 'a' },
        { type: 'toggle', path: 'page.open' },
        { type: 'when', if: "{{ page.tab === 'plans' }}", then: [{ type: 'set', path: 'qty', value: 9 }], else: [{ type: 'set', path: 'qty', value: 1 }] },
      ],
      c,
    );
    expect(c.engine.getData().$page).toEqual({ tab: 'plans', compare: ['b'], open: true });
    expect(c.engine.getData().qty).toBe(9);
    expect(c.engine.submit().submission.data).not.toHaveProperty('$page');
  });

  it('a failing step stops the list: validate, a request error, stop, script value = false', async () => {
    const c = actx(undefined, { showErrors: () => [{ message: 'x' } as never] });
    expect(await runActions([{ type: 'validate' }, { type: 'set', path: 'qty', value: 1 }], c)).toBe(false);
    expect(c.engine.getData().qty).not.toBe(1);
    const d = actx();
    expect(await runActions([{ type: 'script', code: 'value = false' }, { type: 'set', path: 'qty', value: 1 }], d)).toBe(false);
    expect(await runActions([{ type: 'when', if: true, then: [{ type: 'stop' }] }, { type: 'set', path: 'qty', value: 1 }], d)).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'nope' }, 500)));
    expect(await runActions([{ type: 'request', request: { url: '/api/x', into: 'page.r' } }, { type: 'set', path: 'qty', value: 1 }], d)).toBe(false);
    expect(d.engine.getData().qty).not.toBe(1);
  });

  it('navigate uses the app router for target "route"; event reaches the app', async () => {
    const navigate = vi.fn();
    const emit = vi.fn();
    const c = actx(undefined, { navigate, emit });
    c.engine.setValue('qty', 4);
    await runActions([{ type: 'navigate', url: '/orders/{{ data.qty }}', target: 'route' }, { type: 'event', name: 'picked', payload: '{{ data.qty }}' }], c);
    expect(navigate).toHaveBeenCalledWith('/orders/4', { reason: 'action' });
    expect(emit).toHaveBeenCalledWith('customEvent', expect.objectContaining({ type: 'picked', payload: 4 }));
  });
});

describe('buttons and data sources run actions', () => {
  it('a "Run actions" button calls the API, stores the answer in screen state and navigates', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ id: 'Q-7' })));
    const navigate = vi.fn();
    const schema: FormSchema = {
      components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        {
          type: 'button',
          key: 'go',
          label: 'Get quote',
          action: 'actions',
          input: true,
          formx: {
            actions: [
              { type: 'request', request: { url: '/api/quote', method: 'POST', send: ['name'], into: 'page.quote' } },
              { type: 'navigate', url: '/quotes/{{ page.quote.id }}', target: 'route' },
            ],
          },
        } as never,
      ],
    };
    let handle: FormHandle | null = null;
    render(<Form schema={schema} options={{ navigate }} ref={(h) => { handle = h; }} />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: 'Ann' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get quote' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/quotes/Q-7', { reason: 'action' }));
    expect(handle!.engine.getData().$page).toEqual({ quote: { id: 'Q-7' } });
  });

  it('a data source loads on start and again when a watched field changes, with the app token', async () => {
    const fetchMock = vi.fn(async (url: string) => json({ items: [`for ${new URL(url, 'http://x').searchParams.get('city')}`] }));
    vi.stubGlobal('fetch', fetchMock);
    const schema: FormSchema = {
      components: [
        { type: 'textfield', key: 'city', label: 'City', input: true, defaultValue: 'Dubai' },
        { type: 'formxDataSource', key: 'offers', input: false, formx: { source: { request: { url: '/api/offers', method: 'GET', params: [{ key: 'city', value: '{{ data.city }}' }], resultPath: 'items', into: 'page.offers' }, refreshOn: ['city'] } } } as never,
      ],
    };
    let handle: FormHandle | null = null;
    render(
      <AuthContext.Provider value={{ token: () => 't-1' }}>
        <Form schema={schema} ref={(h) => { handle = h; }} />
      </AuthContext.Provider>,
    );
    await waitFor(() => expect(handle?.engine.getData().$page).toEqual({ offers: ['for Dubai'] }));
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer t-1');
    await act(async () => handle!.engine.setValue('city', 'Abu Dhabi'));
    await waitFor(() => expect(handle!.engine.getData().$page).toEqual({ offers: ['for Abu Dhabi'] }), { timeout: 2000 });
  });
});
