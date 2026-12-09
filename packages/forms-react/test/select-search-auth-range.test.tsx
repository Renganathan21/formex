import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { AuthContext, authHeaders, defaultReactRegistry, defaultRequestManager, Form, preloadComponents, preloadDateRangePicker, type FormHandle } from '../src/index.js';

// The date range inputs load on demand; load them first, as a form does when it gets its schema.
beforeAll(async () => {
  await preloadComponents(defaultReactRegistry);
  await preloadDateRangePicker();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  defaultRequestManager.invalidate();
});

const countries = [['India', 'IN'], ['Indonesia', 'ID'], ['Ireland', 'IE'], ['Japan', 'JP'], ['Kenya', 'KE']].map(([label, value]) => ({ label: label!, value: value! }));
/** The options of the open searchable list. */
const options = () => within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent);

describe('searchable dropdown (every source)', () => {
  it('a plain values select is searchable: type to narrow, Enter picks, × clears', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [{ type: 'select', key: 'country', label: 'Country', input: true, data: { values: countries } }] }} ref={(h) => { handle = h; }} />);
    const box = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.focus(box);
    expect(options()).toEqual(['India', 'Indonesia', 'Ireland', 'Japan', 'Kenya']);
    fireEvent.change(box, { target: { value: 'ind' } });
    expect(options()).toEqual(['India', 'Indonesia']);
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(handle!.engine.getValue('country')).toBe('ID');
    expect((box as HTMLInputElement).value).toBe('Indonesia');
    fireEvent.click(screen.getByRole('button', { name: 'Clear Country' }));
    expect(handle!.engine.getValue('country')).toBe('');
  });

  it('multiple: chips, picked options are ticked, clicking again or Backspace removes one', () => {
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [{ type: 'select', key: 'markets', label: 'Markets', input: true, multiple: true, data: { values: countries } }] }} ref={(h) => { handle = h; }} />);
    const box = screen.getByRole('combobox', { name: 'Markets' });
    fireEvent.focus(box);
    const list = screen.getByRole('listbox', { name: 'Markets' });
    expect(list.getAttribute('aria-multiselectable')).toBe('true');
    fireEvent.mouseDown(within(list).getByRole('option', { name: 'Japan' }));
    fireEvent.change(box, { target: { value: 'ke' } });
    fireEvent.mouseDown(within(list).getByRole('option', { name: 'Kenya' }));
    expect(handle!.engine.getValue('markets')).toEqual(['JP', 'KE']);
    expect(screen.getByRole('button', { name: 'Remove Japan' })).toBeTruthy();
    fireEvent.change(box, { target: { value: '' } });
    expect(within(list).getByRole('option', { name: /Japan/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.mouseDown(within(list).getByRole('option', { name: /Japan/ }));
    expect(handle!.engine.getValue('markets')).toEqual(['KE']);
    fireEvent.keyDown(box, { key: 'Backspace' });
    expect(handle!.engine.getValue('markets')).toEqual([]);
  });

  it('JSON and custom-code options are searchable too; Form.io widget "html5" or searchEnabled false keep the native select', () => {
    render(
      <Form
        schema={{
          components: [
            { type: 'select', key: 'a', label: 'From JSON', input: true, dataSrc: 'json', valueProperty: 'id', template: '<span>{{ item.name }}</span>', data: { json: [{ id: 1, name: 'Alpha' }, { id: 2, name: 'Beta' }] } },
            { type: 'select', key: 'b', label: 'Native', input: true, widget: 'html5', data: { values: countries } },
            { type: 'select', key: 'c', label: 'No search', input: true, searchEnabled: false, data: { values: countries } },
          ],
        }}
      />,
    );
    const a = screen.getByRole('combobox', { name: 'From JSON' });
    fireEvent.focus(a);
    fireEvent.change(a, { target: { value: 'bet' } });
    expect(options()).toEqual(['Beta']);
    expect(screen.getByLabelText('Native').tagName).toBe('SELECT');
    expect(screen.getByLabelText('No search').tagName).toBe('SELECT');
  });

  it('a URL select without server search loads when opened (lazy) and is searched here', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(countries), { headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    render(<Form schema={{ components: [{ type: 'select', key: 'c', label: 'Remote', input: true, dataSrc: 'url', data: { url: 'https://api.test/countries' }, valueProperty: 'value', template: '<span>{{ item.label }}</span>' }] }} />);
    expect(fetchMock).not.toHaveBeenCalled();
    const box = screen.getByRole('combobox', { name: 'Remote' });
    await act(async () => fireEvent.focus(box));
    await waitFor(() => expect(options()).toContain('Kenya'));
    fireEvent.change(box, { target: { value: 'ire' } });
    expect(options()).toEqual(['Ireland']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('API token (auth)', () => {
  const remote = (key: string, url: string, headers: Array<{ key: string; value: string }> = []) => ({
    type: 'select', key, label: key, input: true, dataSrc: 'url', lazyLoad: false, widget: 'html5', disableLimit: true, valueProperty: 'value', template: '<span>{{ item.label }}</span>', data: { url, headers },
  });

  function captureHeaders() {
    const seen: Array<{ url: string; headers: Record<string, string> }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        seen.push({ url, headers: { ...(init?.headers as Record<string, string>) } });
        return new Response('[]', { headers: { 'content-type': 'application/json' } });
      }),
    );
    return seen;
  }

  it('<Form auth> sends the token as "Authorization: Bearer …" on every request to the app\'s own origin', async () => {
    const seen = captureHeaders();
    const schema: FormSchema = { components: [remote('own', '/api/a'), remote('other', 'https://elsewhere.test/b')] };
    render(<Form schema={schema} auth={{ token: 'abc123' }} />);
    await waitFor(() => expect(seen.length).toBe(2));
    expect(seen.find((s) => s.url.endsWith('/api/a'))!.headers.Authorization).toBe('Bearer abc123');
    // Another origin does not get it unless listed.
    expect(seen.find((s) => s.url.startsWith('https://elsewhere.test'))!.headers.Authorization).toBeUndefined();
  });

  it('header name, scheme, extra headers and allowed origins are configurable; a token function is called per request', async () => {
    const seen = captureHeaders();
    const token = vi.fn(async () => 'fresh-token');
    render(
      <AuthContext.Provider value={{ token, header: 'X-Auth-Token', scheme: '', headers: { 'X-Tenant': 'formx' }, origins: ['https://api.test'] }}>
        <Form schema={{ components: [remote('a', 'https://api.test/lookups')] }} />
      </AuthContext.Provider>,
    );
    await waitFor(() => expect(seen.length).toBe(1));
    expect(seen[0]!.headers).toMatchObject({ 'X-Auth-Token': 'fresh-token', 'X-Tenant': 'formx' });
    expect(token).toHaveBeenCalled();
  });

  it('a header the request sets itself wins over the standard one', async () => {
    const seen = captureHeaders();
    render(<Form schema={{ components: [remote('a', '/api/a', [{ key: 'Authorization', value: 'Basic special' }])] }} options={{ auth: { token: 'abc' } }} />);
    await waitFor(() => expect(seen.length).toBe(1));
    expect(seen[0]!.headers.Authorization).toBe('Basic special');
  });

  it('authHeaders: no token, nothing added; "*" sends everywhere', async () => {
    expect(await authHeaders({}, '/x')).toEqual({});
    expect(await authHeaders({ token: 't', origins: '*' }, 'https://any.example/x')).toEqual({ Authorization: 'Bearer t' });
    expect(await authHeaders(undefined, '/x')).toEqual({});
  });
});

describe('date range', () => {
  const range = (extra: Record<string, unknown> = {}): FormSchema => ({ components: [{ type: 'dateRange', key: 'period', label: 'Period', input: true, ...extra }] });
  const day = (name: RegExp) => screen.getByRole('button', { name });

  it('one control: the calendar opens, a start and an end click pick the range, which shows formatted with its length', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 5, 10, 0));
    let handle: FormHandle | null = null;
    render(<Form schema={range()} ref={(h) => { handle = h; }} />);
    const box = screen.getByRole('combobox', { name: 'Period' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open calendar' })));
    const dialog = await screen.findByRole('dialog', { name: /Period/ });
    expect(within(dialog).getAllByRole('grid').map((g) => g.getAttribute('aria-label'))).toEqual(['March 2026', 'April 2026']);
    await act(async () => fireEvent.click(day(/^Tuesday, 10 March 2026$/)));
    expect(within(dialog).getByText('Now pick the end date')).toBeTruthy();
    await act(async () => fireEvent.click(day(/^Friday, 20 March 2026$/)));
    expect(handle!.engine.getValue('period')).toEqual({ start: '2026-03-10', end: '2026-03-20' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((box as HTMLInputElement).value).toBe('10 Mar 2026 – 20 Mar 2026');
    expect(screen.getByText('11 days')).toBeTruthy();
  });

  it('typing a range works; an end before the start is swapped; quick picks fill both dates', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 16, 10, 0));
    let handle: FormHandle | null = null;
    render(<Form schema={range()} ref={(h) => { handle = h; }} />);
    const box = screen.getByRole('combobox', { name: 'Period' });
    fireEvent.change(box, { target: { value: '31/03/2026 - 01/03/2026' } });
    await act(async () => fireEvent.blur(box));
    expect(handle!.engine.getValue('period')).toEqual({ start: '2026-03-01', end: '2026-03-31' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open calendar' })));
    const dialog = await screen.findByRole('dialog', { name: /Period/ });
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Last month' })));
    expect(handle!.engine.getValue('period')).toEqual({ start: '2026-10-01', end: '2026-10-31' });
  });

  it('date and time: times are picked in the calendar and Apply confirms', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 5, 10, 0));
    let handle: FormHandle | null = null;
    render(<Form schema={range({ formx: { dateRange: { enableTime: true } } })} ref={(h) => { handle = h; }} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open calendar' })));
    const dialog = await screen.findByRole('dialog', { name: /Period/ });
    await act(async () => fireEvent.click(day(/, 10 March 2026$/)));
    await act(async () => fireEvent.click(day(/, 12 March 2026$/)));
    fireEvent.change(within(dialog).getByLabelText('Start time'), { target: { value: '09:30' } });
    fireEvent.change(within(dialog).getByLabelText('End time'), { target: { value: '18:00' } });
    expect(handle!.engine.getValue('period')).toBeFalsy();
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' })));
    expect(handle!.engine.getValue('period')).toEqual({ start: '2026-03-10T09:30', end: '2026-03-12T18:00' });
    expect((screen.getByRole('combobox', { name: 'Period' }) as HTMLInputElement).value).toBe('10 Mar 2026, 09:30 – 12 Mar 2026, 18:00');
  });

  it('days outside the bounds and beyond the longest range are disabled; keyboard moves and picks; Esc closes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 5, 10, 0));
    let handle: FormHandle | null = null;
    render(<Form schema={range({ formx: { dateRange: { minDate: '2026-03-03', maxDays: 3, months: 1 } } })} ref={(h) => { handle = h; }} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open calendar' })));
    const dialog = await screen.findByRole('dialog', { name: /Period/ });
    expect(within(dialog).getAllByRole('grid')).toHaveLength(1);
    expect((day(/, 2 March 2026$/) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => fireEvent.click(day(/, 10 March 2026$/)));
    expect((day(/, 14 March 2026$/) as HTMLButtonElement).disabled).toBe(true);
    expect((day(/, 12 March 2026$/) as HTMLButtonElement).disabled).toBe(false);
    const grid = within(dialog).getByRole('grid').parentElement!.parentElement!;
    await act(async () => fireEvent.keyDown(grid, { key: 'ArrowRight' }));
    await act(async () => fireEvent.keyDown(grid, { key: 'Enter' }));
    expect(handle!.engine.getValue('period')).toEqual({ start: '2026-03-10', end: '2026-03-11' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open calendar' })));
    await act(async () => fireEvent.keyDown(screen.getByRole('dialog', { name: /Period/ }), { key: 'Escape' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('checks: both dates, order, longest range, fixed bounds; required; reads an ISO interval string; view mode text', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={range({ validate: { required: true }, formx: { dateRange: { maxDays: 7, minDate: '2026-01-01' } } })} data={{ period: '2026-03-01/2026-03-20' }} ref={(h) => { handle = h; }} />);
    expect((screen.getByRole('combobox', { name: 'Period' }) as HTMLInputElement).value).toBe('01 Mar 2026 – 20 Mar 2026');
    expect(handle!.engine.validate().map((e) => e.message)).toEqual(['The range can be at most 7 days.']);
    await act(async () => handle!.engine.setValue('period', { start: '2026-03-10', end: '' }));
    expect(handle!.engine.validate().map((e) => e.message)).toEqual(['Enter both the start and the end date.']);
    await act(async () => handle!.engine.setValue('period', { start: '2026-03-10', end: '2026-03-01' }));
    expect(handle!.engine.validate().map((e) => e.message)).toEqual(['The end date must be on or after the start date.']);
    await act(async () => handle!.engine.setValue('period', { start: '2025-12-30', end: '2026-01-02' }));
    expect(handle!.engine.validate().map((e) => e.message)).toEqual(['The range cannot start before 2026-01-01.']);
    await act(async () => handle!.engine.setValue('period', null));
    expect(handle!.engine.validate().map((e) => e.message)[0]).toMatch(/required/);
    cleanup();
    render(<Form schema={range()} mode="view" data={{ period: { start: '2026-03-01', end: '2026-03-31' } }} />);
    expect(screen.getByText('01 Mar 2026 – 31 Mar 2026')).toBeTruthy();
  });
});
