import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { AuthContext, defaultReactRegistry, Form, preloadComponents, preloadFormExtras, type FormHandle } from '../src/index.js';

beforeAll(async () => {
  await preloadComponents(defaultReactRegistry);
  await preloadFormExtras();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const plans = [
  { planVal: 'Gold', grossPremium: 1000, totalPremium: 1050, vat: 'VAT 5%', cover_details_1: [{ coverType: 'Own damage', name: 'Agency repair', coverValue: 'Covered' }, { coverType: 'Add-ons', name: 'Rent-a-car', coverValue: 'Not covered' }] },
  { planVal: 'Silver', grossPremium: 800, totalPremium: 840, vat: 'VAT 5%', cover_details_1: [{ coverType: 'Own damage', name: 'Agency repair', coverValue: 'Not covered' }, { coverType: 'Add-ons', name: 'Rent-a-car', coverValue: 'Up to 7 days' }] },
];

/** A Form.io-style comparison template: {% %} logic, {{ }} values, an inline handler and a <style>. */
const TEMPLATE = `<div class="cmp">{% if (data.response && data.response.length) { %}
<table><thead><tr><th>Name</th>{% data.response.forEach(function(p, i) { %}<th class="plan-{{ i }}">{{ p.planVal }} · AED {{ p.totalPremium }}</th>{% }) %}</tr></thead>
<tbody>{% data.response[0].cover_details_1.forEach(function(c, r) { %}<tr><td>{{ c.name }}</td>{% data.response.forEach(function(p, i) { %}<td class="plan-{{ i }}">{% var v = p.cover_details_1[r].coverValue.toLowerCase(); %}{% if (v.indexOf('not covered') > -1) { %}<span class="tag-not">{{ p.cover_details_1[r].coverValue }}</span>{% } else { %}<span class="tag-ok">{{ p.cover_details_1[r].coverValue }}</span>{% } %}</td>{% }) %}</tr>{% }) %}</tbody></table>
<button type="button" class="hide-1" onclick="document.querySelectorAll('.plan-1').forEach(function(el){ el.style.display='none'; })">Hide Silver</button>
{% } else { %}<p class="empty">No policies found yet</p>{% } %}</div><style>.cmp { padding: 4px; }</style>`;

describe('Form.io low-code pages: templates and buttons as the app uses them', () => {
  it('a {% %} template re-renders when the data it reads changes; inline handlers and <style> work with sanitize: false', async () => {
    let handle: FormHandle | null = null;
    const { container } = render(<Form schema={{ components: [{ type: 'htmlelement', key: 'html', input: false, tag: 'div', refreshOnChange: true, content: TEMPLATE } as never] }} options={{ sanitize: false }} ref={(h) => { handle = h; }} />);
    expect(container.querySelector('.empty')!.textContent).toBe('No policies found yet');
    await act(async () => handle!.engine.setValue('response', plans, { userEdit: false }));
    expect([...container.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['Name', 'Gold · AED 1050', 'Silver · AED 840']);
    expect([...container.querySelectorAll('.tag-not')].map((s) => s.textContent)).toEqual(['Not covered', 'Not covered']);
    fireEvent.click(container.querySelector('.hide-1')!);
    expect([...container.querySelectorAll<HTMLElement>('.plan-1')].every((el) => el.style.display === 'none')).toBe(true);
    // The <style> is scoped to the form.
    expect([...document.querySelectorAll('style')].some((s) => /formx-scope-\S+ \.cmp \{/.test(s.textContent ?? ''))).toBe(true);
  });

  it('the application-hook button script (collect keys → fetch → form.submission.data → form.redraw()) fills the template', async () => {
    const fetchMock = vi.fn(async () => json({ response: plans }));
    vi.stubGlobal('fetch', fetchMock);
    const script = `
      var payload = { product: data.product };
      fetch('/api/v2/business/application-hook/abc', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json(); })
        .then(function (result) {
          for (var key in result) { if (result.hasOwnProperty(key)) form.submission.data[key] = result[key]; }
          form.redraw();
        });`;
    const schema: FormSchema = {
      components: [
        { type: 'textfield', key: 'product', label: 'Product', input: true, defaultValue: 'car' },
        { type: 'button', key: 'fetch', label: 'Fetch', input: true, action: 'custom', custom: script },
        { type: 'htmlelement', key: 'html', input: false, tag: 'div', refreshOnChange: true, content: TEMPLATE } as never,
      ],
    };
    const { container } = render(<Form schema={schema} options={{ sanitize: false }} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Fetch' })));
    await waitFor(() => expect(container.querySelectorAll('tbody tr')).toHaveLength(2));
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ product: 'car' });
  });
});

describe('button action "request" (an API call with no code)', () => {
  const schema = (request: Record<string, unknown>): FormSchema => ({
    formx: { features: { form: { toasts: true } } },
    components: [
      { type: 'textfield', key: 'product', label: 'Product', input: true, defaultValue: 'car' },
      { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } },
      { type: 'textfield', key: 'secret', label: 'Secret', input: true, defaultValue: 'not sent' },
      { type: 'button', key: 'go', label: 'Fetch quotes', input: true, action: 'request', formx: { request } },
      { type: 'htmlelement', key: 'out', input: false, tag: 'div', content: '{% if (data.quotesLoading) { %}<p class="loading">Loading</p>{% } %}<p class="count">{{ (data.response || []).length }} plans</p><p class="err">{{ data.quotesError }}</p>' } as never,
    ],
  });
  const base = { url: '/api/v2/business/application-hook/quote-engine', method: 'POST', send: ['product', 'name'], loadingKey: 'quotesLoading', errorKey: 'quotesError', validate: true, busyLabel: 'Fetching quotes…', success: 'Quotes are ready.' };

  it('checks the form, sends the chosen fields with the app token, shows a loading state and merges the answer into the data', async () => {
    let resolve!: (r: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
    vi.stubGlobal('fetch', fetchMock);
    let handle: FormHandle | null = null;
    const { container } = render(
      <AuthContext.Provider value={{ token: () => 'tok-1' }}>
        <Form schema={schema(base)} ref={(h) => { handle = h; }} />
      </AuthContext.Provider>,
    );
    // Invalid form: nothing is sent, the error shows.
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Fetch quotes' })));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('1 field needs attention')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Priya' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Fetch quotes' })));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/api\/v2\/business\/application-hook\/quote-engine$/);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok-1');
    expect(JSON.parse(String(init.body))).toEqual({ product: 'car', name: 'Priya' });
    expect(container.querySelector('.loading')).toBeTruthy();
    const btn = screen.getByRole('button', { name: /Fetching quotes/ }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    await act(async () => resolve(json({ response: plans })));
    await waitFor(() => expect(container.querySelector('.count')!.textContent).toBe('2 plans'));
    expect(container.querySelector('.loading')).toBeNull();
    expect(handle!.engine.getValue('response')).toEqual(plans);
    expect(await screen.findByText('Quotes are ready.')).toBeTruthy();
  });

  it('puts the answer under a key from a response path; a failure fills the error key and keeps the old data', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: { items: plans } })));
    let handle: FormHandle | null = null;
    render(<Form schema={schema({ ...base, validate: false, resultPath: 'data.items', into: 'response' })} ref={(h) => { handle = h; }} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Fetch quotes' })));
    await waitFor(() => expect(handle!.engine.getValue('response')).toEqual(plans));
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'Rating engine is down.' }, 503)));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Fetch quotes' })));
    await waitFor(() => expect(handle!.engine.getValue('quotesError')).toBe('Rating engine is down.'));
    expect(handle!.engine.getValue('response')).toEqual(plans);
    expect(handle!.engine.getValue('quotesLoading')).toBe(false);
  });
});

describe('customClass on every component (as Form.io)', () => {
  it('tabs, columns, wells, field sets, tables, HTML elements and buttons carry it', () => {
    const { container } = render(
      <Form
        schema={{
          components: [
            { type: 'tabs', key: 't', input: false, customClass: 'my-tabs', components: [{ key: 'a', label: 'A', components: [] }] },
            { type: 'columns', key: 'c', input: false, customClass: 'my-cols', columns: [{ width: 12, components: [] }] },
            { type: 'well', key: 'w', input: false, customClass: 'my-well', components: [] },
            { type: 'fieldset', key: 'f', input: false, customClass: 'my-fs', components: [] },
            { type: 'table', key: 'tb', input: false, customClass: 'my-table', rows: [[{ components: [] }]] },
            { type: 'htmlelement', key: 'h', input: false, tag: 'p', content: 'x', customClass: 'my-html' },
            { type: 'button', key: 'b', label: 'B', input: true, action: 'event', customClass: 'my-btn' },
          ] as never,
        }}
      />,
    );
    for (const c of ['my-tabs', 'my-cols', 'my-well', 'my-fs', 'my-table', 'my-html', 'my-btn']) expect(container.querySelector(`.${c}`), c).toBeTruthy();
  });
});

describe('a host that copies onChange data into its own object', () => {
  it('does not reload it in a loop (the builder preview with sample data did this)', async () => {
    const { useState } = await import('react');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Host() {
      const [data, setData] = useState<Record<string, unknown>>({ response: [1, 2] });
      // A new object each time, with the same values: the pattern that looped.
      return <Form schema={{ components: [{ type: 'radio', key: 'pick', label: 'Pick', input: true, values: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }] }] } as FormSchema} data={data} onChange={(d) => setData({ ...d })} />;
    }
    render(<Host />);
    await act(async () => fireEvent.click(screen.getByLabelText('B')));
    expect((screen.getByLabelText('B') as HTMLInputElement).checked).toBe(true);
    expect(errors.mock.calls.some((c) => String(c[0]).includes('Maximum update depth'))).toBe(false);
    errors.mockRestore();
  });
});
