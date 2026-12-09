import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { CREATE_PARAM, createRequestOf, defaultReactRegistry, defaultRequestManager, Form, NavigateContext, notifyRecordCreated, preloadComponents, type FormHandle } from '../src/index.js';

beforeAll(() => preloadComponents(defaultReactRegistry));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  defaultRequestManager.invalidate();
  localStorage.clear();
  sessionStorage.clear();
});

const fetchNothing = () => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items: [], total: 0 }), { headers: { 'content-type': 'application/json' } })));

const form = (createNew: Record<string, unknown>): FormSchema => ({
  components: [
    {
      type: 'picklist',
      key: 'account',
      label: 'Account',
      input: true,
      gridColumns: [{ header: 'Name', accessorKey: 'name' }],
      formx: { picklist: { displayField: 'name', search: { url: '/api/accounts', params: [{ key: 'q', value: '{{text}}' }], resultsPath: 'items' } }, features: { createNew: { enabled: true, label: 'New account', ...createNew } } },
    } as never,
  ],
});

/** Types text and chooses the "Create new" suggestion. */
async function createFromSuggestions(text: string) {
  const user = userEvent.setup();
  const box = screen.getByRole('combobox', { name: 'Account' });
  await user.type(box, text);
  await user.pointer({ keys: '[MouseLeft>]', target: await screen.findByRole('option', { name: new RegExp(`New account “${text}”`) }) });
}

describe('Create new: the page where records are created', () => {
  it('"App route" goes through the app router with the typed text, the way back and a request id; the reported record is picked', async () => {
    fetchNothing();
    const navigate = vi.fn();
    let handle: FormHandle | null = null;
    render(
      <NavigateContext.Provider value={navigate}>
        <Form schema={form({ url: '/accounts/new?name={{text}}&back={{returnUrl}}', target: 'route' })} ref={(h) => { handle = h; }} />
      </NavigateContext.Provider>,
    );
    await createFromSuggestions('Acme');
    expect(navigate).toHaveBeenCalledTimes(1);
    const [url, info] = navigate.mock.calls[0]! as [string, { reason: string }];
    expect(info).toEqual({ reason: 'createNew' });
    expect(url).toMatch(/^\/accounts\/new\?name=Acme&back=http%3A%2F%2F/);
    const requestId = createRequestOf(url)!;
    expect(url).toContain(`${CREATE_PARAM}=${requestId}`);
    // The create page (here: the same window) reports the saved record.
    await act(async () => void notifyRecordCreated({ id: 'a9', name: 'Acme Ltd' }, requestId));
    await waitFor(() => expect(handle!.engine.getValue('account')).toMatchObject({ id: 'a9', name: 'Acme Ltd' }));
  });

  it('a form option navigate wins over the app router', async () => {
    fetchNothing();
    const appNav = vi.fn();
    const formNav = vi.fn();
    render(
      <NavigateContext.Provider value={appNav}>
        <Form schema={form({ url: '/accounts/new', target: 'route' })} options={{ navigate: formNav }} />
      </NavigateContext.Provider>,
    );
    await createFromSuggestions('x');
    expect(formNav).toHaveBeenCalledTimes(1);
    expect(appNav).not.toHaveBeenCalled();
  });

  it('"Dialog over the form" shows the create page in a frame; the record it reports is picked and the dialog closes', async () => {
    fetchNothing();
    let handle: FormHandle | null = null;
    render(<Form schema={form({ url: '/accounts/new?name={{text}}', target: 'dialog', dialogTitle: 'Create an account' })} ref={(h) => { handle = h; }} />);
    await createFromSuggestions('Globex');
    const dialog = screen.getByRole('dialog', { name: 'Create an account' });
    const frame = dialog.querySelector('iframe')!;
    expect(frame.getAttribute('src')).toMatch(/^\/accounts\/new\?name=Globex&vfCreate=/);
    await act(async () => void notifyRecordCreated({ id: 'g1', name: 'Globex' }, createRequestOf(frame.getAttribute('src')!)));
    await waitFor(() => expect(handle!.engine.getValue('account')).toMatchObject({ id: 'g1' }));
    expect(screen.queryByRole('dialog', { name: 'Create an account' })).toBeNull();
  });

  it('closing the dialog picks nothing', async () => {
    fetchNothing();
    let handle: FormHandle | null = null;
    render(<Form schema={form({ url: '/accounts/new', target: 'dialog' })} ref={(h) => { handle = h; }} />);
    await createFromSuggestions('y');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(handle!.engine.getValue('account')).toBeFalsy();
  });

  it('created in this tab: when the user comes back to the form, the record is picked', async () => {
    fetchNothing();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, href: 'http://localhost/claims/1', pathname: '/claims/1', origin: 'http://localhost', assign });
    render(<Form schema={form({ url: '/accounts/new', target: '_self' })} />);
    await createFromSuggestions('Initech');
    const url = assign.mock.calls[0]![0] as string;
    cleanup(); // the user left the form
    notifyRecordCreated({ id: 'i1', name: 'Initech' }, createRequestOf(url)); // the create page saves
    let handle: FormHandle | null = null;
    render(<Form schema={form({ url: '/accounts/new', target: '_self' })} ref={(h) => { handle = h; }} />); // back on the form
    await waitFor(() => expect(handle!.engine.getValue('account')).toMatchObject({ id: 'i1', name: 'Initech' }));
    // Taken once.
    expect(Object.keys(localStorage).filter((k) => k.startsWith('formx-created:'))).toEqual([]);
  });

  it('notifyRecordCreated does nothing on a page that was not opened by "Create new"', () => {
    expect(notifyRecordCreated({ id: 1 }, null)).toBe(false);
  });
});
