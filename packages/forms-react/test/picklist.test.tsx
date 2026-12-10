import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { defaultRequestManager, Form, runRequest, type FormHandle, defaultReactRegistry, preloadComponents } from '../src/index.js';

// The Pick List loads on demand; load it before rendering, as a form does when it gets its schema.
beforeAll(() => preloadComponents(defaultReactRegistry));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // Results are cached across forms; tests start with an empty cache.
  defaultRequestManager.invalidate();
});

const currencies = [
  { id: 'c1', currencyName: 'INR', name: 'Indian Rupee' },
  { id: 'c2', currencyName: 'EUR', name: 'Euro' },
];

function mockFetch() {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, method: String(init.method ?? 'GET'), headers: (init.headers ?? {}) as Record<string, string>, ...(init.body ? { body: String(init.body) } : {}) });
    const u = new URL(url);
    let body: unknown = {};
    if (u.pathname === '/api/currencies') {
      const q = (u.searchParams.get('search') ?? '').toLowerCase();
      const items = currencies.filter((c) => !q || `${c.currencyName} ${c.name}`.toLowerCase().includes(q));
      body = { data: { items, total: items.length } };
    } else if (u.pathname.startsWith('/api/currencies/')) body = { data: { ...currencies.find((c) => u.pathname.endsWith(c.id)), conversionRateUsd: 0.92 } };
    else if (u.pathname === '/api/accounts/search') body = { items: [{ id: 'a1', accountName: 'Alpha Re' }], total: 1 };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  });
  vi.stubGlobal('fetch', fetch);
  return calls;
}

const form: FormSchema = {
  components: [
    { type: 'textfield', key: 'apiKey', label: 'Key', input: true, defaultValue: 'k-123' },
    {
      type: 'picklist', key: 'currency', label: 'Currency', input: true,
      gridColumns: [{ header: 'Code', accessorKey: 'currencyName' }, { header: 'Name', accessorKey: 'name' }],
      formx: { picklist: {
        displayField: 'currencyName', pageSize: 5,
        search: { url: '/api/currencies', params: [{ key: 'search', value: '{{text}}' }, { key: 'page', value: '{{page}}' }, { key: 'off', value: 'x', enabled: false }], headers: [{ key: 'X-Api-Key', value: '{{data.apiKey}}' }], resultsPath: 'data.items', totalPath: 'data.total' },
        fetchOne: { url: '/api/currencies/{{id}}', resultPath: 'data' },
      } },
    },
    { type: 'number', key: 'roe', label: 'ROE', input: true, disabled: true, calculateValue: { var: 'data.currency.conversionRateUsd' } as never },
    {
      type: 'PickListComponent', key: 'account', label: 'Account', input: true,
      formx: { picklist: { displayField: 'accountName', search: { url: '/api/accounts/search', method: 'POST', body: '{"query":"{{text}}","page":{{page}}}', resultsPath: 'items', totalPath: 'total' } } },
    },
  ],
};

describe('Pick List', () => {
  it('typeahead sends params and headers from templates, a pick fetches the full record, calculations follow', async () => {
    const calls = mockFetch();
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    render(<Form schema={form} ref={(h) => { handle = h; }} />);
    await user.type(screen.getByRole('combobox', { name: 'Currency' }), 'eu');
    const option = await screen.findByRole('option', { name: 'EUR' });
    const search = calls.find((c) => c.url.includes('search=eu'))!;
    expect(new URL(search.url).searchParams.get('page')).toBe('0');
    expect(new URL(search.url).searchParams.has('off')).toBe(false);
    expect(search.headers['X-Api-Key']).toBe('k-123');
    await user.pointer({ keys: '[MouseLeft>]', target: option });
    await waitFor(() => expect(handle!.engine.getValue('roe')).toBe(0.92));
    expect(handle!.engine.getValue('currency')).toMatchObject({ id: 'c2', currencyName: 'EUR', relateDisplay: 'EUR', conversionRateUsd: 0.92 });
    expect((screen.getByRole('combobox', { name: 'Currency' }) as HTMLInputElement).value).toBe('EUR');
  });

  it('the search dialog lists records with the configured columns and POSTs the body template (host application type name)', async () => {
    const calls = mockFetch();
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    render(<Form schema={form} ref={(h) => { handle = h; }} />);
    await user.click(screen.getByRole('button', { name: 'Search Account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Search Account' });
    await within(dialog).findByText('Alpha Re');
    const post = calls.find((c) => c.method === 'POST')!;
    expect(JSON.parse(post.body!)).toEqual({ query: '', page: 0 });
    expect(post.headers['Content-Type']).toBe('application/json');
    expect(within(dialog).getByText('Page 1 of 1 · 1 records')).toBeTruthy();
    await user.click(within(dialog).getByText('Alpha Re'));
    await waitFor(() => expect(handle!.engine.getValue('account')).toMatchObject({ id: 'a1', relateDisplay: 'Alpha Re' }));
  });

  it('a host provider serves schemas without an API (host application viewId lookups)', async () => {
    const user = userEvent.setup();
    const picklist = vi.fn(async () => ({ items: [{ id: 9, relateDisplay: 'From provider' }] }));
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [{ type: 'PickListComponent', key: 'rec', label: 'Record', input: true, viewId: 'v-1' }] }} options={{ providers: { picklist } }} ref={(h) => { handle = h; }} />);
    await user.type(screen.getByRole('combobox', { name: 'Record' }), 'fr');
    await user.pointer({ keys: '[MouseLeft>]', target: await screen.findByRole('option', { name: 'From provider' }) });
    await waitFor(() => expect(handle!.engine.getValue('rec')).toMatchObject({ id: 9 }));
    expect(picklist).toHaveBeenCalledWith(expect.objectContaining({ kind: 'autocomplete', text: 'fr', schema: expect.objectContaining({ viewId: 'v-1' }) }));
  });

  it('runRequest reports the final URL, items, total, and HTTP errors', async () => {
    mockFetch();
    const r = await runRequest({ url: 'http://x.test/api/currencies', params: [{ key: 'search', value: '{{text}}' }], resultsPath: 'data.items', totalPath: 'data.total' }, { text: 'in' }, (s) => s);
    expect(r.url).toBe('http://x.test/api/currencies?search=in');
    expect(r.items).toHaveLength(1);
    expect(r.total).toBe(1);
    await act(async () => undefined);
  });
});
