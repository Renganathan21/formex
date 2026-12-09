import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { createRequestManager, Form, retryable, type FormHandle } from '../src/index.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('request manager', () => {
  it('merges identical requests in flight and serves fresh results from cache', async () => {
    const m = createRequestManager();
    const d = deferred<string>();
    const fetcher = vi.fn(() => d.promise);
    const a = m.load('k', fetcher);
    const b = m.load('k', fetcher);
    d.resolve('v');
    expect(await a).toBe('v');
    expect(await b).toBe('v');
    expect(await m.load('k', fetcher)).toBe('v');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(m.stats()).toMatchObject({ network: 1, deduped: 1, hits: 1 });
  });

  it('answers a stale result at once and refreshes it in the background', async () => {
    const m = createRequestManager({ ttlMs: 10 });
    let n = 0;
    const fetcher = vi.fn(async () => ++n);
    expect(await m.load('k', fetcher)).toBe(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(await m.load('k', fetcher)).toBe(1);
    await waitFor(() => expect(m.snapshot('k')?.value).toBe(2));
    expect(m.stats().stale).toBe(1);
  });

  it('cancels the network call only when every caller has gone', async () => {
    const m = createRequestManager();
    let signal: AbortSignal | undefined;
    const fetcher = (s: AbortSignal) => {
      signal = s;
      return new Promise<string>(() => undefined);
    };
    const c1 = new AbortController();
    const c2 = new AbortController();
    const p1 = m.load('k', fetcher, { signal: c1.signal }).catch((e: Error) => e.name);
    const p2 = m.load('k', fetcher, { signal: c2.signal }).catch((e: Error) => e.name);
    c1.abort();
    expect(await p1).toBe('AbortError');
    expect(signal!.aborted).toBe(false);
    c2.abort();
    expect(await p2).toBe('AbortError');
    expect(signal!.aborted).toBe(true);
  });

  it('retries retryable failures with backoff, not others; errors are not cached', async () => {
    const m = createRequestManager({ retries: 2, retryDelayMs: 1 });
    let calls = 0;
    const flaky = async () => {
      if (++calls < 3) throw retryable(new Error('HTTP 503'));
      return 'ok';
    };
    expect(await m.load('a', flaky)).toBe('ok');
    expect(m.stats().retries).toBe(2);
    const bad = vi.fn(async () => {
      throw new Error('HTTP 404');
    });
    await expect(m.load('b', bad)).rejects.toThrow('HTTP 404');
    await expect(m.load('b', bad)).rejects.toThrow('HTTP 404');
    expect(bad).toHaveBeenCalledTimes(2);
  });

  it('invalidate bumps the generation; LRU keeps at most maxEntries', async () => {
    const m = createRequestManager({ maxEntries: 2 });
    await m.load('a', async () => 1);
    await m.load('b', async () => 2);
    await m.load('c', async () => 3);
    expect(m.stats().entries).toBe(2);
    expect(m.snapshot('a')).toBeUndefined();
    const unsub = m.subscribe('c', () => undefined);
    m.invalidate('c');
    expect(m.snapshot('c')).toMatchObject({ at: 0, gen: 1 });
    unsub();
  });
});

function mockCurrencies() {
  const urls: string[] = [];
  const fetch = vi.fn(async (url: string) => {
    urls.push(url);
    const u = new URL(url);
    const region = u.searchParams.get('region') ?? 'all';
    const items = region === 'eu' ? [{ code: 'EUR', name: 'Euro' }] : [{ code: 'INR', name: 'Indian Rupee' }, { code: 'EUR', name: 'Euro' }];
    return { ok: true, status: 200, text: async () => JSON.stringify(items) };
  });
  vi.stubGlobal('fetch', fetch);
  return urls;
}

const currencySelect = (extra: Record<string, unknown> = {}) => ({
  type: 'select', widget: 'html5', key: 'currency', label: 'Currency', input: true, dataSrc: 'url',
  data: { url: 'http://api.test/currencies' }, valueProperty: 'code', template: '<span>{{ item.name }}</span>', ...extra,
});

describe('select with a URL source', () => {
  it('lazy loads: no request until the user reaches the field, one request for every row', async () => {
    const urls = mockCurrencies();
    const form: FormSchema = {
      components: [{ type: 'datagrid', key: 'rows', label: 'Rows', input: true, components: [currencySelect()] }],
    };
    render(<Form schema={form} data={{ rows: [{}, {}, {}] }} options={{ requests: createRequestManager() }} />);
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
    expect(selects).toHaveLength(3);
    await act(async () => undefined);
    expect(urls).toHaveLength(0);
    fireEvent.focus(selects[0]!);
    await waitFor(() => expect(selects[0]!.options.length).toBe(3));
    fireEvent.focus(selects[1]!);
    fireEvent.focus(selects[2]!);
    await waitFor(() => expect(selects[2]!.options.length).toBe(3));
    expect(urls).toEqual(['http://api.test/currencies?limit=100&skip=0']);
  });

  it('loads at once when a saved id needs its label, or when lazyLoad is off', async () => {
    const urls = mockCurrencies();
    const requests = createRequestManager();
    render(<Form schema={{ components: [currencySelect()] }} data={{ currency: 'EUR' }} options={{ requests }} />);
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    await waitFor(() => expect(select.selectedOptions[0]?.textContent).toBe('Euro'));
    cleanup();
    render(<Form schema={{ components: [currencySelect({ key: 'c2', lazyLoad: false, disableLimit: true })] }} options={{ requests }} />);
    await waitFor(() => expect(urls).toContain('http://api.test/currencies'));
    expect(urls).toHaveLength(2);
  });

  it('a saved object value shows from its own data without a request', async () => {
    const urls = mockCurrencies();
    render(<Form schema={{ components: [currencySelect({ valueProperty: '' })] }} data={{ currency: { code: 'EUR', name: 'Euro' } }} options={{ requests: createRequestManager() }} />);
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(select.selectedOptions[0]?.textContent).toBe('Euro');
    await act(async () => undefined);
    expect(urls).toHaveLength(0);
  });

  it('refetches only when a value its URL uses changes', async () => {
    const urls = mockCurrencies();
    let handle: FormHandle | null = null;
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'region', label: 'Region', input: true },
        { type: 'textfield', key: 'note', label: 'Note', input: true },
        currencySelect({ data: { url: 'http://api.test/currencies?region={{data.region}}' }, lazyLoad: false, disableLimit: true }),
      ],
    };
    render(<Form schema={form} options={{ requests: createRequestManager() }} ref={(h) => { handle = h; }} />);
    await waitFor(() => expect(urls).toHaveLength(1));
    act(() => handle!.engine.setValue('note', 'unrelated'));
    act(() => handle!.engine.setValue('region', 'eu'));
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(2));
    expect(urls).toEqual(['http://api.test/currencies?region=', 'http://api.test/currencies?region=eu']);
  });
});

describe('searchable select (searchField, minSearch, paging)', () => {
  const people = Array.from({ length: 25 }, (_, i) => ({ id: `p${i}`, name: i % 2 ? `Anna ${i}` : `Bob ${i}` }));
  function mockPeople() {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(url);
      const u = new URL(url);
      const q = (u.searchParams.get('name__regex') ?? '').toLowerCase();
      const skip = Number(u.searchParams.get('skip') ?? 0);
      const limit = Number(u.searchParams.get('limit') ?? 100);
      const hits = people.filter((p) => !q || p.name.toLowerCase().includes(q));
      return { ok: true, status: 200, text: async () => JSON.stringify(hits.slice(skip, skip + limit)) };
    }));
    return urls;
  }
  const schema = (extra: Record<string, unknown> = {}) => ({
    type: 'select', key: 'person', label: 'Person', input: true, dataSrc: 'url', data: { url: 'http://api.test/people' },
    valueProperty: 'id', template: '<span>{{ item.name }}</span>', searchField: 'name__regex', limit: 10, searchDebounce: 0, ...extra,
  });

  it('searches on the server, needs minSearch characters, and pages on scroll', async () => {
    const urls = mockPeople();
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [schema({ minSearch: 2 })] }} options={{ requests: createRequestManager() }} ref={(h) => { handle = h; }} />);
    const box = screen.getByRole('combobox', { name: 'Person' });
    await act(async () => undefined);
    expect(urls).toHaveLength(0);
    fireEvent.focus(box);
    expect(screen.getByText('Type at least 2 characters')).toBeTruthy();
    fireEvent.change(box, { target: { value: 'an' } });
    await screen.findByRole('option', { name: 'Anna 1' });
    expect(urls.at(-1)).toBe('http://api.test/people?name__regex=an&limit=10&skip=0');
    expect(screen.getAllByRole('option')).toHaveLength(10);
    const list = screen.getByRole('listbox');
    Object.defineProperties(list, { scrollHeight: { value: 500 }, clientHeight: { value: 200 }, scrollTop: { value: 300, writable: true } });
    fireEvent.scroll(list);
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(12));
    expect(urls.at(-1)).toBe('http://api.test/people?name__regex=an&limit=10&skip=10');
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Anna 23' }));
    expect(handle!.engine.getValue('person')).toBe('p23');
  });

  it('reopening the same search is served from the cache', async () => {
    const urls = mockPeople();
    render(<Form schema={{ components: [schema()] }} options={{ requests: createRequestManager() }} />);
    const box = screen.getByRole('combobox', { name: 'Person' });
    fireEvent.focus(box);
    await screen.findByRole('option', { name: 'Bob 0' });
    fireEvent.blur(box);
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    fireEvent.focus(box);
    await screen.findByRole('option', { name: 'Bob 0' });
    expect(urls).toHaveLength(1);
  });

  it('without searchField (formx.select.searchable) filters the loaded list; multiple picks show as chips', async () => {
    mockPeople();
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [schema({ searchField: '', multiple: true, formx: { select: { searchable: true } } })] }} options={{ requests: createRequestManager() }} ref={(h) => { handle = h; }} />);
    const box = screen.getByRole('combobox', { name: 'Person' });
    fireEvent.focus(box);
    await screen.findByRole('option', { name: 'Bob 0' });
    fireEvent.change(box, { target: { value: 'anna 1' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Anna 1']);
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Anna 1' }));
    fireEvent.change(box, { target: { value: 'bob 2' } });
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Bob 2' }));
    expect(handle!.engine.getValue('person')).toEqual(['p1', 'p2']);
    expect(screen.getByRole('button', { name: 'Remove Anna 1' })).toBeTruthy();
  });
});
