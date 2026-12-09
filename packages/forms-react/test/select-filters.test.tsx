import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { defaultRequestManager, Form, type FormHandle } from '../src/index.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  defaultRequestManager.invalidate();
});

const cities = [
  { id: 'mum', name: 'Mumbai', country: 'IN', size: 20 },
  { id: 'del', name: 'Delhi', country: 'IN', size: 30 },
  { id: 'nyc', name: 'New York', country: 'US', size: 8 },
];

const optionTexts = (select: HTMLElement) => [...select.querySelectorAll('option')].map((o) => o.textContent).filter((t) => t);

describe('Select filters (shared filter model)', () => {
  it('JSON options filtered by another field; changing that field refilters and clears the pick', async () => {
    let handle: FormHandle | null = null;
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'country', label: 'Country', input: true },
        {
          type: 'select', widget: 'html5', key: 'city', label: 'City', input: true, dataSrc: 'json', valueProperty: 'id', template: '<span>{{ item.name }}</span>',
          data: { json: cities },
          formx: { select: { filters: [{ field: 'country', value: '{{data.country}}' }, { field: 'size', op: '>=', value: 10 }], clearOnFilterChange: true } },
        },
      ],
    };
    render(<Form schema={form} data={{ country: 'IN' }} ref={(h) => { handle = h; }} />);
    const select = screen.getByLabelText('City');
    expect(optionTexts(select)).toEqual(['Mumbai', 'Delhi']);
    await userEvent.setup().selectOptions(select, 'Delhi');
    expect(handle!.engine.getValue('city')).toBe('del');
    await act(async () => fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'US' } }));
    // New York has size 8: the second filter keeps it out.
    expect(optionTexts(screen.getByLabelText('City'))).toEqual([]);
    expect(handle!.engine.getValue('city')).toBe('');
  });

  it('a filter with no value yet is not applied; "values" options filter on label / value', () => {
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'starts', label: 'Starts', input: true },
        {
          type: 'select', widget: 'html5', key: 'pick', label: 'Pick', input: true, dataSrc: 'values',
          data: { values: [{ label: 'Alpha', value: 'a' }, { label: 'Beta', value: 'b' }, { label: 'Alder', value: 'c' }] },
          formx: { select: { filters: [{ field: 'label', op: 'startsWith', value: '{{data.starts}}' }] } },
        },
      ],
    };
    render(<Form schema={form} />);
    expect(optionTexts(screen.getByLabelText('Pick'))).toEqual(['Alpha', 'Beta', 'Alder']);
    cleanup();
    render(<Form schema={form} data={{ starts: 'al' }} />);
    expect(optionTexts(screen.getByLabelText('Pick'))).toEqual(['Alpha', 'Alder']);
  });

  it('a URL source gets {{where}} and {{filter.<field>}}; the request follows the other field', async () => {
    const urls: URL[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (u: string) => {
        const url = new URL(u);
        urls.push(url);
        const c = url.searchParams.get('country');
        return new Response(JSON.stringify(cities.filter((x) => x.country === c)), { headers: { 'content-type': 'application/json' } });
      }),
    );
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'country', label: 'Country', input: true },
        {
          type: 'select', widget: 'html5', key: 'city', label: 'City', input: true, dataSrc: 'url', lazyLoad: false, valueProperty: 'id', template: '<span>{{ item.name }}</span>', disableLimit: true,
          data: { url: 'https://api.test/cities?country={{filter.country}}&where={{where}}' },
          formx: { select: { filters: [{ field: 'country', value: '{{data.country}}' }] } },
        },
      ],
    };
    render(<Form schema={form} data={{ country: 'IN' }} />);
    await waitFor(() => expect(optionTexts(screen.getByLabelText('City'))).toEqual(['Mumbai', 'Delhi']));
    expect(urls[0]!.searchParams.get('where')).toBe("(country = 'IN')");
    await act(async () => fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'US' } }));
    await waitFor(() => expect(optionTexts(screen.getByLabelText('City'))).toEqual(['New York']));
    expect(urls.at(-1)!.searchParams.get('country')).toBe('US');
  });
});
