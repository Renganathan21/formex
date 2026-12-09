import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { defaultRequestManager, Form, type FormHandle } from '../src/index.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  defaultRequestManager.invalidate();
});

const optionTexts = (select: HTMLElement) => [...select.querySelectorAll('option')].map((o) => o.textContent).filter((t) => t);

/** Country (values) → State (values, "parent" column) → City (API, ?state=…). Three separate selects. */
const chain = (cityExtra: Record<string, unknown> = {}): FormSchema => ({
  components: [
    { type: 'select', widget: 'html5', key: 'country', label: 'Country', input: true, data: { values: [{ label: 'India', value: 'IN' }, { label: 'USA', value: 'US' }] } },
    {
      type: 'select', widget: 'html5', key: 'state', label: 'State', input: true,
      data: { values: [{ label: 'Tamil Nadu', value: 'TN', parent: 'IN' }, { label: 'Karnataka', value: 'KA', parent: 'IN' }, { label: 'Texas', value: 'TX', parent: 'US' }, { label: 'Other', value: 'OT' }] },
      formx: { cascade: { dependsOn: [{ field: 'country' }] } },
    },
    {
      type: 'select', widget: 'html5', key: 'city', label: 'City', input: true, dataSrc: 'url', lazyLoad: false, disableLimit: true,
      data: { url: 'https://api.test/cities' }, valueProperty: 'id', template: '<span>{{ item.name }}</span>',
      formx: { cascade: { dependsOn: [{ field: 'state', param: 'stateCode' }, { field: 'country' }] } },
      ...cityExtra,
    },
  ],
});

const CITIES: Record<string, Array<{ id: string; name: string }>> = {
  TN: [{ id: 'chn', name: 'Chennai' }, { id: 'cbe', name: 'Coimbatore' }],
  KA: [{ id: 'blr', name: 'Bengaluru' }],
};

function api() {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      const state = new URL(url).searchParams.get('stateCode') ?? new URL(url).pathname.split('/').pop() ?? '';
      return new Response(JSON.stringify(CITIES[state] ?? []), { headers: { 'content-type': 'application/json' } });
    }),
  );
  return calls;
}

describe('cascading selects (formx.cascade)', () => {
  it('each select waits for its parent, lists only its options, and is cleared down the chain', async () => {
    const calls = api();
    let handle: FormHandle | null = null;
    render(<Form schema={chain()} ref={(h) => { handle = h; }} />);
    const state = screen.getByLabelText('State') as HTMLSelectElement;
    const city = screen.getByLabelText('City') as HTMLSelectElement;
    // Nothing chosen: both children disabled, saying what to choose first; no request yet.
    expect(state.disabled).toBe(true);
    expect(state.textContent).toContain('Choose Country first');
    expect(city.disabled).toBe(true);
    expect(calls).toEqual([]);

    await act(async () => fireEvent.change(screen.getByLabelText('Country'), { target: { value: '0' } }));
    // Options of India, and those that belong to every country.
    expect(optionTexts(screen.getByLabelText('State'))).toEqual(['Tamil Nadu', 'Karnataka', 'Other']);
    expect(city.disabled).toBe(true);

    await act(async () => fireEvent.change(screen.getByLabelText('State'), { target: { value: '0' } }));
    await waitFor(() => expect(optionTexts(screen.getByLabelText('City'))).toContain('Chennai'));
    // Each parent goes as a query parameter: param name, or the field key.
    expect(calls[0]).toBe('https://api.test/cities?stateCode=TN&country=IN');
    await act(async () => fireEvent.change(screen.getByLabelText('City'), { target: { value: String(optionTexts(screen.getByLabelText('City')).indexOf('Chennai')) } }));
    expect(handle!.engine.getValue('city')).toBe('chn');

    // Another state: the city is cleared and the list fetched for that state.
    await act(async () => fireEvent.change(screen.getByLabelText('State'), { target: { value: '1' } }));
    expect(handle!.engine.getValue('city')).toBe('');
    await waitFor(() => expect(optionTexts(screen.getByLabelText('City'))).toContain('Bengaluru'));

    // Another country: state and city both cleared; the city waits again.
    await act(async () => fireEvent.change(screen.getByLabelText('Country'), { target: { value: '1' } }));
    expect(handle!.engine.getValue('state')).toBe('');
    expect((screen.getByLabelText('City') as HTMLSelectElement).disabled).toBe(true);
    expect(optionTexts(screen.getByLabelText('State'))).toEqual(['Texas', 'Other']);
  });

  it('{{ cascade.param }} puts a parent into the URL path instead of the query', async () => {
    const calls = api();
    render(<Form schema={chain({ data: { url: 'https://api.test/states/{{ cascade.stateCode }}' }, formx: { cascade: { dependsOn: [{ field: 'state', param: 'stateCode' }] } } })} data={{ country: 'IN', state: 'KA' }} />);
    await waitFor(() => expect(optionTexts(screen.getByLabelText('City'))).toContain('Bengaluru'));
    expect(calls[0]).toBe('https://api.test/states/KA');
  });

  it('works per grid row: each row\'s state follows that row\'s country', async () => {
    const form: FormSchema = {
      components: [{ type: 'datagrid', key: 'addresses', label: 'Addresses', input: true, components: chain().components.slice(0, 2) }],
    };
    let handle: FormHandle | null = null;
    render(<Form schema={form} data={{ addresses: [{ country: 'IN', state: 'TN' }, { country: 'US' }] }} ref={(h) => { handle = h; }} />);
    const states = screen.getAllByLabelText('State') as HTMLSelectElement[];
    expect(optionTexts(states[0]!)).toEqual(['Tamil Nadu', 'Karnataka', 'Other']);
    expect(optionTexts(states[1]!)).toEqual(['Texas', 'Other']);
    await act(async () => fireEvent.change(screen.getAllByLabelText('Country')[1]!, { target: { value: '0' } }));
    expect(handle!.engine.getValue('addresses[0].state')).toBe('TN');
  });
});
