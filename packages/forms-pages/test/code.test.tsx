import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CodeBlockSchema, FormSchema } from '@formx/forms-core';
import { codeHash, codeVerdict, pathAllowed } from '@formx/forms-core/code';
import { builtInComponents, createReactRegistry, Form, preloadComponents, type FormHandle } from '@formx/forms-react';
import { pagesComponents } from '../src/index.js';

const registry = createReactRegistry();
registry.register([...builtInComponents, ...pagesComponents]);
beforeAll(() => preloadComponents(registry));
afterEach(cleanup);

const block = (extra: Partial<CodeBlockSchema> = {}): CodeBlockSchema => ({
  type: 'formxCode',
  key: 'card',
  label: 'Card',
  input: false,
  html: '<p class="hi">Hello {{ data.name }}</p>',
  css: '.hi { color: red; }',
  js: '',
  reads: ['data.name'],
  writes: [],
  emits: [],
  sandbox: 'iframe',
  ...extra,
});

describe('code block policy (spec 15.9, Q12)', () => {
  it('the hash covers what runs and what the block may touch', async () => {
    const a = codeHash(block());
    expect(a).toMatch(/^sha256-[A-Za-z0-9+/]+=*$/);
    expect(codeHash(block())).toBe(a);
    expect(codeHash(block({ html: '<p>Bye</p>' }))).not.toBe(a);
    expect(codeHash(block({ reads: ['data.name', 'data.ssn'] }))).not.toBe(a);
    expect(codeHash(block({ props: { x: { bind: 'data.ssn' } } }))).not.toBe(a);
    expect(codeHash(block({ sandbox: 'trusted' }))).not.toBe(a);
    // Approval data and labels do not change what runs.
    expect(codeHash(block({ label: 'Other', approval: { status: 'approved', hash: 'x' } }))).toBe(a);
  });

  it('runs only when the app enables code; outside preview only an approved, unchanged hash', async () => {
    const h = codeHash(block());
    expect(codeVerdict(block(), h, undefined)).toEqual({ run: false, reason: 'Code blocks are turned off in this app.' });
    expect(codeVerdict(block(), h, { enabled: true })).toEqual({ run: false, reason: 'This block is waiting for approval.' });
    expect(codeVerdict(block(), h, { enabled: true, preview: true })).toEqual({ run: true, preview: true });
    const approved = block({ approval: { status: 'approved', by: 'admin', hash: h } });
    expect(codeVerdict(approved, h, { enabled: true })).toEqual({ run: true, preview: false });
    const edited = { ...approved, html: '<p>changed</p>' };
    expect(codeVerdict(edited, codeHash(edited), { enabled: true })).toEqual({ run: false, reason: 'This block changed after it was approved; it needs approval again.' });
    expect(codeVerdict(block({ sandbox: 'trusted' }), h, { enabled: true, preview: true })).toMatchObject({ run: false });
    expect(codeVerdict({ ...block(), type: 'formxReact', source: 'x' }, h, { enabled: true, preview: true })).toMatchObject({ run: false, reason: expect.stringContaining('compiled') });
  });

  it('paths: a declared path allows what is inside it, nothing else', () => {
    expect(pathAllowed('data.a.b', ['data.a'])).toBe(true);
    expect(pathAllowed('a', ['data.a'])).toBe(true);
    expect(pathAllowed('lines[0].qty', ['data.lines'])).toBe(true);
    expect(pathAllowed('data.ab', ['data.a'])).toBe(false);
    expect(pathAllowed('page.x', ['data.x'])).toBe(false);
    expect(pathAllowed('data.x', undefined)).toBe(false);
  });
});

describe('code block on the page', () => {
  const form = (c: CodeBlockSchema): FormSchema => ({ components: [{ type: 'textfield', key: 'name', label: 'Name', input: true }, { type: 'textfield', key: 'ssn', label: 'SSN', input: true }, { type: 'textfield', key: 'note', label: 'Note', input: true }, c] });

  it('is refused when code is off, or not approved outside preview; the rest of the form works', async () => {
    render(<Form schema={form(block())} registry={registry} data={{ name: 'Asha' }} />);
    expect(await screen.findByText('Code blocks are turned off in this app.')).toBeTruthy();
    cleanup();
    render(<Form schema={form(block())} registry={registry} data={{ name: 'Asha' }} options={{ code: { enabled: true } }} />);
    expect(await screen.findByText('This block is waiting for approval.')).toBeTruthy();
    expect(screen.getByLabelText('Name')).toBeTruthy();
  });

  it('an approved block runs in a sandboxed frame: allow-scripts only, strict CSP, only its reads', async () => {
    const c = block({ reads: ['data.name'] });
    const approved = { ...c, approval: { status: 'approved' as const, by: 'admin', hash: codeHash(c) } };
    render(<Form schema={form(approved)} registry={registry} data={{ name: 'Asha', ssn: '123' }} options={{ code: { enabled: true } }} />);
    const frame = (await screen.findByTitle('Card')) as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    const doc = frame.getAttribute('srcdoc')!;
    expect(doc).toContain("connect-src 'none'");
    expect(doc).toContain("default-src 'none'");
    expect(doc).not.toContain('123');
    expect(doc).not.toContain('Asha'); // data arrives over the channel, not in the document
  });

  it('trusted (the app allows it): runs on the page; writes and events outside its lists are refused and logged', async () => {
    const js = `function mount(el, ctx) {
      el.querySelector('.hi').setAttribute('data-name', ctx.data.name);
      el.setAttribute('data-ssn', String(ctx.data.ssn));
      ctx.setValue('data.note', 'from block');
      ctx.setValue('data.ssn', 'stolen');
      ctx.emit('download', { id: 1 });
      ctx.emit('sneaky');
    }`;
    const c = block({ sandbox: 'trusted', js, writes: ['data.note'], emits: ['download'] });
    const approved = { ...c, approval: { status: 'approved' as const, by: 'admin', hash: codeHash(c) } };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const events: string[] = [];
    let handle: FormHandle | null = null;
    render(<Form schema={form(approved)} registry={registry} data={{ name: 'Asha', ssn: '123' }} options={{ code: { enabled: true, trusted: true } }} onCustomEvent={(e) => events.push(String((e as { type?: string }).type))} ref={(h) => { handle = h; }} />);
    await waitFor(() => expect(handle!.engine.getValue('note')).toBe('from block'));
    const host = document.querySelector('.vf-code-host')!;
    expect(host.shadowRoot!.querySelector('.hi')!.getAttribute('data-name')).toBe('Asha');
    expect(host.shadowRoot!.querySelector('#formx-root, div')!.getAttribute('data-ssn')).toBe('undefined');
    expect(handle!.engine.getValue('ssn')).toBe('123');
    expect(events).toEqual(['download']);
    expect(warn.mock.calls.map((c) => c[0])).toEqual(['FormX: code block "card" tried to write outside its writes list', 'FormX: code block "card" sent an event it did not declare']);
    warn.mockRestore();
  });

  it('a block that throws shows its fallback; the form keeps working', async () => {
    const c = block({ sandbox: 'trusted', js: 'function mount() { throw new Error("boom"); }' });
    render(<Form schema={form(c)} registry={registry} options={{ code: { enabled: true, trusted: true, preview: true } }} />);
    expect(await screen.findByText(/This block stopped with an error: boom/)).toBeTruthy();
    expect(screen.getByLabelText('Note')).toBeTruthy();
  });

  it('a template-only block re-renders when the data it reads changes', async () => {
    const c = block({ sandbox: 'trusted' });
    let handle: FormHandle | null = null;
    render(<Form schema={form(c)} registry={registry} data={{ name: 'Asha' }} options={{ code: { enabled: true, trusted: true, preview: true } }} ref={(h) => { handle = h; }} />);
    const text = () => document.querySelector('.vf-code-host')?.shadowRoot?.querySelector('.hi')?.textContent;
    await waitFor(() => expect(text()).toBe('Hello Asha'));
    expect(screen.getByText('Preview · not approved')).toBeTruthy();
    await act(async () => handle!.engine.setValue('name', 'Ravi'));
    await waitFor(() => expect(text()).toBe('Hello Ravi'));
  });
});

describe('data source polling limit', () => {
  it('stops after maxSeconds and runs onTimeout; a code block can ask it to run again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: 'PENDING' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    let handle: FormHandle | null = null;
    render(
      <Form
        schema={{
          components: [
            { type: 'formxDataSource', key: 'paymentStatus', input: false, formx: { source: { request: { url: 'https://api.test/pay/1', method: 'GET', into: 'page.payment' }, every: 2, until: "{{ page.payment.status !== 'PENDING' }}", maxSeconds: 6, onTimeout: [{ type: 'set', path: 'page.state', value: 'failed' }] } } },
          ],
        } as FormSchema}
        registry={registry}
        ref={(h) => { handle = h; }}
      />,
    );
    await act(async () => vi.advanceTimersByTimeAsync(9000));
    expect(handle!.engine.getValue('$page.state')).toBe('failed');
    const calls = fetchMock.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(fetchMock.mock.calls.length).toBe(calls); // stopped
    await act(async () => handle!.engine.emit('source:paymentStatus'));
    await act(async () => vi.advanceTimersByTimeAsync(10));
    expect(fetchMock.mock.calls.length).toBe(calls + 1);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
