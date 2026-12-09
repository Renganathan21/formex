import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { defaultRequestManager, Form, type FormHandle, type PickListRequest, defaultReactRegistry, preloadComponents } from '../src/index.js';

// The Pick List loads on demand; load it before rendering, as a form does when it gets its schema.
beforeAll(() => preloadComponents(defaultReactRegistry));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  defaultRequestManager.invalidate();
  localStorage.clear();
});

const currencies = [
  { id: 'c1', code: 'INR', name: 'Indian Rupee', country: 'IN' },
  { id: 'c2', code: 'USD', name: 'US Dollar', country: 'US' },
  { id: 'c3', code: 'USN', name: 'US Dollar (next day)', country: 'US' },
  { id: 'c4', code: 'EUR', name: 'Euro', country: 'DE' },
];

function mockFetch() {
  const calls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const u = new URL(url);
      calls.push(u);
      const q = (u.searchParams.get('q') ?? '').toLowerCase();
      const country = u.searchParams.get('country');
      const items = currencies.filter((c) => (!q || `${c.code} ${c.name}`.toLowerCase().includes(q)) && (!country || c.country === country));
      return { ok: true, status: 200, text: async () => JSON.stringify({ items, total: items.length }) };
    }),
  );
  return calls;
}

const request = { url: '/api/currencies', params: [{ key: 'q', value: '{{text}}' }, { key: 'where', value: '{{where}}' }, { key: 'sort', value: '{{sortBy}}' }], resultsPath: 'items', totalPath: 'total' };

describe('Pick List filters (Phase 3)', () => {
  it('a fixed filter reads another field: mapped to a param and the where text; changing it refetches and clears the pick', async () => {
    const calls = mockFetch();
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'country', label: 'Country', input: true, defaultValue: 'US' },
        {
          type: 'picklist', key: 'currency', label: 'Currency', input: true,
          formx: { picklist: { displayField: 'code', search: request, filters: [{ field: 'country', value: '{{data.country}}' }], filterMap: [{ field: 'country', name: 'country' }], clearOnFilterChange: true } },
        },
      ],
    };
    render(<Form schema={form} ref={(h) => { handle = h; }} />);
    await user.type(screen.getByRole('combobox', { name: 'Currency' }), 'us');
    const opts = await screen.findAllByRole('option');
    expect(opts.map((o) => o.textContent)).toEqual(['USD', 'USN']);
    const last = calls.at(-1)!;
    expect(last.searchParams.get('country')).toBe('US');
    expect(last.searchParams.get('where')).toBe("(country = 'US')");
    await user.pointer({ keys: '[MouseLeft>]', target: opts[0]! });
    await waitFor(() => expect(handle!.engine.getValue('currency')).toMatchObject({ code: 'USD' }));

    act(() => handle!.engine.setValue('country', 'IN'));
    await waitFor(() => expect(handle!.engine.getValue('currency')).toBeFalsy());
    await user.type(screen.getByRole('combobox', { name: 'Currency' }), 'in');
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['INR']);
    expect(calls.at(-1)!.searchParams.get('country')).toBe('IN');
  });

  it('the dialog filter builder uses the searchspec fields and sends their conditions as SQL', async () => {
    const calls = mockFetch();
    const user = userEvent.setup();
    const form: FormSchema = {
      components: [
        {
          type: 'PickListComponent', key: 'currency', label: 'Currency', input: true,
          gridColumns: [{ header: 'Code', accessorKey: 'code', fieldName: 'currency.code' }, { header: 'Name', accessorKey: 'name' }],
          searchspec: {
            query: { combinator: 'AND', rules: [{ field: 'currency.currency_name', value: '', operator: '=' }] },
            fields: [{ name: 'currency.currency_name', label: 'Currency Name', inputType: 'text' }, { name: 'currency.rate', label: 'Rate', inputType: 'number' }],
          },
          formx: { picklist: { displayField: 'code', search: request } },
        },
      ],
    };
    render(<Form schema={form} />);
    await user.click(screen.getByRole('button', { name: 'Search Currency' }));
    const dialog = await screen.findByRole('dialog', { name: 'Search Currency' });
    await within(dialog).findByText('INR');
    expect(calls.at(-1)!.searchParams.get('where')).toBe('1=1');

    // The searchspec placeholder is an empty condition, ready to fill.
    await user.click(within(dialog).getByRole('button', { name: 'Filters' }));
    const value = within(dialog).getByRole('textbox', { name: 'Value' });
    await user.type(value, 'Euro');
    await waitFor(() => expect(calls.at(-1)!.searchParams.get('where')).toBe("(LOWER(currency.currency_name) = 'euro')"));
    expect(within(dialog).getByRole('button', { name: /Remove filter: Currency Name equals Euro/ })).toBeTruthy();

    // Sorting sends the column's field name.
    await user.click(within(dialog).getByRole('button', { name: 'Code' }));
    await waitFor(() => expect(calls.at(-1)!.searchParams.get('sort')).toBe('currency.code'));
  });

  it('in the browser: text, column filters and sort run here on one loaded list; several records can be picked', async () => {
    const calls = mockFetch();
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    const form: FormSchema = {
      components: [
        {
          type: 'picklist', key: 'currencies', label: 'Currencies', input: true, multiple: true,
          gridColumns: [{ header: 'Code', accessorKey: 'code' }, { header: 'Country', accessorKey: 'country' }],
          formx: { picklist: { displayField: 'code', search: request, searchOn: 'client' } },
        },
      ],
    };
    render(<Form schema={form} ref={(h) => { handle = h; }} options={{ features: { picklist: { columnFilters: true } } }} />);
    await user.click(screen.getByRole('button', { name: 'Search Currencies' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('EUR');
    await user.type(within(dialog).getByRole('textbox', { name: 'Filter Country' }), 'us');
    await waitFor(() => expect(within(dialog).queryByText('EUR')).toBeNull());
    expect(await within(dialog).findByText(/2 records/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Code' }));
    await user.click(within(dialog).getByRole('button', { name: 'Code' })); // descending
    const rows = within(dialog).getAllByRole('row').slice(2);
    expect(rows.map((r) => within(r).getAllByRole('cell')[1]!.textContent)).toEqual(['USN', 'USD']);
    // One request for everything: searching and sorting did not call the API again.
    expect(calls).toHaveLength(1);
    expect(calls[0]!.searchParams.get('where')).toBe('1=1');

    await user.click(rows[0]!);
    await user.click(rows[1]!);
    await user.click(within(dialog).getByRole('button', { name: 'Select (2)' }));
    await waitFor(() => expect((handle!.engine.getValue('currencies') as Array<{ code: string }>).map((c) => c.code)).toEqual(['USN', 'USD']));
    await user.click(screen.getByRole('button', { name: 'Remove USN' }));
    expect((handle!.engine.getValue('currencies') as Array<{ code: string }>).map((c) => c.code)).toEqual(['USD']);
  });

  it('recent picks, saved searches and "Create new" are features', async () => {
    mockFetch();
    const user = userEvent.setup();
    const created = vi.fn();
    let handle: FormHandle | null = null;
    const form: FormSchema = {
      components: [{ type: 'picklist', key: 'currency', label: 'Currency', input: true, gridColumns: [{ header: 'Code', accessorKey: 'code' }], formx: { picklist: { displayField: 'code', search: request } } }],
    };
    render(<Form schema={form} ref={(h) => { handle = h; }} options={{ features: { picklist: { recent: true, savedSearches: true, createNew: { enabled: true, label: 'Add currency' } } } }} />);
    handle!.on('pickListCreate', created);
    const box = screen.getByRole('combobox', { name: 'Currency' });
    await user.type(box, 'eu');
    await user.pointer({ keys: '[MouseLeft>]', target: await screen.findByRole('option', { name: 'EUR' }) });
    await waitFor(() => expect(handle!.engine.getValue('currency')).toMatchObject({ code: 'EUR' }));
    act(() => handle!.engine.setValue('currency', null));
    await user.click(screen.getByRole('button', { name: 'Search Currency' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    box.blur();
    await user.click(box);
    expect(await screen.findByRole('listbox', { name: 'Recent Currency' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'EUR' })).toBeTruthy();

    // "Create new" in the suggestions emits an event whose pick() sets the new record.
    await user.type(box, 'zzz');
    await user.pointer({ keys: '[MouseLeft>]', target: await screen.findByRole('option', { name: /Add currency “zzz”/ }) });
    expect(created).toHaveBeenCalledTimes(1);
    act(() => (created.mock.calls[0]![0] as { pick(r: unknown): void }).pick({ id: 'n1', code: 'ZZZ' }));
    await waitFor(() => expect(handle!.engine.getValue('currency')).toMatchObject({ code: 'ZZZ', relateDisplay: 'ZZZ' }));

    // Saved searches keep the dialog's text and filters.
    await user.click(screen.getByRole('button', { name: 'Search Currency' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('searchbox', { name: 'Search text' }), 'us');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Saved searches' }), '+ Save this search…');
    await user.type(within(dialog).getByRole('textbox', { name: 'Name for this search' }), 'Dollars');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(JSON.parse(localStorage.getItem('vf-pick-saved:currency')!)).toEqual([{ name: 'Dollars', text: 'us', filter: { items: [], logic: 'and' } }]);
  });

  it('a host provider receives the filters, the query and the where text', async () => {
    const seen: PickListRequest[] = [];
    const provider = vi.fn(async (req: PickListRequest) => {
      seen.push(req);
      return { items: [{ id: 'a1', relateDisplay: 'Alpha Re' }], total: 1 };
    });
    const user = userEvent.setup();
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'type', label: 'Type', input: true, defaultValue: 'Broker' },
        { type: 'PickListComponent', key: 'account', label: 'Account', input: true, viewId: 'v-acc', formx: { picklist: { filters: [{ field: 'account.type', value: '{{data.type}}' }, { field: 'account.active', op: 'isNotEmpty', fixed: false }] } } },
      ],
    };
    render(<Form schema={form} options={{ providers: { picklist: provider } }} />);
    await user.type(screen.getByRole('combobox', { name: 'Account' }), 'al');
    await screen.findByRole('option', { name: 'Alpha Re' });
    const req = seen.at(-1)!;
    expect(req.kind).toBe('autocomplete');
    expect(req.where).toBe("(account.type = 'Broker' and account.active IS NOT NULL)");
    expect(req.fixed!.map((f) => f.value)).toEqual(['Broker']);
    expect(req.query).toEqual({ combinator: 'and', rules: [{ combinator: 'and', rules: [{ field: 'account.type', operator: '=', value: 'Broker' }] }, { combinator: 'and', rules: [{ field: 'account.active', operator: 'notNull' }] }] });
  });
  it('in a controlled form (data passed back from onChange), clearing the pick is not undone by the older data', async () => {
    mockFetch();
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    const form: FormSchema = {
      components: [
        { type: 'select', widget: 'html5', key: 'country', label: 'Country', input: true, dataSrc: 'values', defaultValue: 'US', data: { values: [{ label: 'US', value: 'US' }, { label: 'IN', value: 'IN' }] } },
        { type: 'picklist', key: 'currency', label: 'Currency', input: true, formx: { picklist: { displayField: 'code', search: request, filters: [{ field: 'country', value: '{{data.country}}' }], clearOnFilterChange: true } } },
      ],
    };
    function Controlled() {
      const [data, setData] = useState<Record<string, unknown>>({});
      return <Form schema={form} data={data} onChange={(d) => setData(d)} ref={(h) => { handle = h; }} />;
    }
    render(<Controlled />);
    await user.type(screen.getByRole('combobox', { name: 'Currency' }), 'usd');
    await user.pointer({ keys: '[MouseLeft>]', target: await screen.findByRole('option', { name: 'USD' }) });
    await waitFor(() => expect(handle!.engine.getValue('currency')).toMatchObject({ code: 'USD' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Country' }), 'IN');
    await waitFor(() => expect(handle!.engine.getValue('currency')).toBeFalsy());
    await new Promise((r) => setTimeout(r, 50));
    expect(handle!.engine.getValue('currency')).toBeFalsy();
  });
});
