import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { createRequestManager, Form, type FormHandle } from '../src/index.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockApi(fail = false) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    urls.push(url);
    if (fail) return { ok: false, status: 500, text: async () => 'boom' };
    const policy = new URL(url).searchParams.get('policy');
    const items = policy === 'P2' ? [{ id: 1, title: 'Hull', amount: 99 }] : [{ id: 1, title: 'Cargo', amount: 10 }, { id: 2, title: 'Liability', amount: 20 }];
    return { ok: true, status: 200, text: async () => JSON.stringify({ data: items }) };
  }));
  return urls;
}

const form = (loadRows: Record<string, unknown>): FormSchema => ({
  components: [
    { type: 'textfield', key: 'policy', label: 'Policy', input: true, defaultValue: 'P1' },
    {
      type: 'datagrid', key: 'lines', label: 'Lines', input: true,
      components: [
        { type: 'number', key: 'id', label: 'Id', input: true },
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        { type: 'number', key: 'amount', label: 'Amount', input: true },
      ],
      formx: { features: { loadRows: { enabled: true, request: { url: 'http://api.test/lines?policy={{data.policy}}', resultsPath: 'data' }, mapRow: '({ id: item.id, name: item.title, amount: item.amount })', ...loadRows } } },
    },
  ],
});

describe('loadRows', () => {
  it('loads on load into an empty grid, mapping each item', async () => {
    mockApi();
    let handle: FormHandle | null = null;
    render(<Form schema={form({})} options={{ requests: createRequestManager() }} ref={(h) => { handle = h; }} />);
    await waitFor(() => expect(handle!.engine.getValue('lines')).toEqual([{ id: 1, name: 'Cargo', amount: 10 }, { id: 2, name: 'Liability', amount: 20 }]));
  });

  it('keeps saved rows on load (ifEmpty), and reloads when the request changes (when: change)', async () => {
    const urls = mockApi();
    let handle: FormHandle | null = null;
    render(<Form schema={form({ when: 'change' })} data={{ policy: 'P1', lines: [{ id: 7, name: 'Saved', amount: 1 }] }} options={{ requests: createRequestManager() }} ref={(h) => { handle = h; }} />);
    await act(async () => undefined);
    expect(urls).toHaveLength(0);
    expect(handle!.engine.getValue('lines')).toEqual([{ id: 7, name: 'Saved', amount: 1 }]);
    act(() => handle!.engine.setValue('policy', 'P2'));
    await waitFor(() => expect(handle!.engine.getValue('lines')).toEqual([{ id: 1, name: 'Hull', amount: 99 }]));
    expect(urls).toEqual(['http://api.test/lines?policy=P2']);
  });

  it('a button loads on demand; merge updates rows by key and appends new ones', async () => {
    mockApi();
    let handle: FormHandle | null = null;
    render(<Form schema={form({ when: 'button', mode: 'merge', mergeKey: 'id', buttonLabel: 'Fetch lines' })} data={{ policy: 'P1', lines: [{ id: 1, name: 'Old', amount: 0 }, { id: 9, name: 'Mine', amount: 5 }] }} options={{ requests: createRequestManager() }} ref={(h) => { handle = h; }} />);
    act(() => screen.getByRole('button', { name: 'Fetch lines' }).click());
    await waitFor(() =>
      expect(handle!.engine.getValue('lines')).toEqual([
        { id: 1, name: 'Cargo', amount: 10 },
        { id: 9, name: 'Mine', amount: 5 },
        { id: 2, name: 'Liability', amount: 20 },
      ]),
    );
  });

  it('shows an error with Retry when the request fails', async () => {
    mockApi(true);
    render(<Form schema={form({})} options={{ requests: createRequestManager({ retries: 0 }) }} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('HTTP 500');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });
});
