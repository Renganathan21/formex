import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry } from '@formx/forms-react';
import { FormBuilder, preloadBuilderEditor } from '../src/index.js';
import { uniqueTabKey } from '../src/tabs.js';

beforeAll(() => preloadBuilderEditor());
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const registry = createReactRegistry();
registry.register(builtInComponents);

const form = (): FormSchema => ({
  components: [
    {
      type: 'tabs',
      key: 'claimTabs',
      label: 'Claim tabs',
      input: false,
      components: [
        { key: 'insured', label: 'Insured', components: [{ type: 'textfield', key: 'insuredName', label: 'Insured name', input: true }] },
        { key: 'loss', label: 'Loss', components: [] },
      ],
    } as unknown as ComponentSchema,
  ],
});

const palItem = (title: string) => [...document.querySelectorAll<HTMLElement>('.vb-pal-item')].find((b) => b.textContent?.endsWith(title))!;
const tabsOf = (f: FormSchema) => (f.components[0]!.components as unknown as Array<{ key: string; components: ComponentSchema[] }>);

describe('tabs in the builder', () => {
  it('a palette click adds into the tab opened on the canvas, and the palette says where', async () => {
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} editOnAdd={false} />);
    expect(document.querySelector('.vb-pal-where')!.textContent).toMatch(/at the end of the form/);
    await act(async () => fireEvent.click(screen.getByRole('tab', { name: 'Loss' })));
    expect(document.querySelector('.vb-pal-where')!.textContent).toMatch(/in the "Loss" tab of Claim tabs/);
    await act(async () => fireEvent.click(palItem('Number')));
    const saved = onChange.mock.lastCall![0] as FormSchema;
    expect(saved.components).toHaveLength(1);
    expect(tabsOf(saved)[1]!.components.map((c) => c.type)).toEqual(['number']);
    expect(tabsOf(saved)[0]!.components.map((c) => c.key)).toEqual(['insuredName']);
  });

  it('dropping on a tab title adds to that tab', async () => {
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} editOnAdd={false} />);
    const dataTransfer = { setData: vi.fn(), getData: vi.fn(), setDragImage: vi.fn(), dropEffect: 'copy', effectAllowed: 'all' };
    fireEvent.dragStart(palItem('Email'), { dataTransfer });
    fireEvent.dragOver(screen.getByRole('tab', { name: 'Loss' }), { dataTransfer });
    await act(async () => fireEvent.drop(screen.getByRole('tab', { name: 'Loss' }), { dataTransfer }));
    expect(tabsOf(onChange.mock.lastCall![0] as FormSchema)[1]!.components.map((c) => c.type)).toEqual(['email']);
  });

  it('new tabs get keys no other tab uses', () => {
    expect(uniqueTabKey('Tab 2', ['tab1', 'tab2'])).toBe('tab22');
    expect(uniqueTabKey('Loss details', ['lossDetails'])).toBe('lossDetails2');
    expect(uniqueTabKey('Loss details', [])).toBe('lossDetails');
    expect(uniqueTabKey('!!', [])).toBe('tab');
  });
});

describe('palette', () => {
  it('search matches what a component does; Enter adds the first match; recently used comes first', async () => {
    const onChange = vi.fn();
    render(<FormBuilder initialForm={{ components: [] }} registry={registry} onChange={onChange} editOnAdd={false} />);
    const search = screen.getByRole('searchbox', { name: 'Search components' });
    fireEvent.change(search, { target: { value: 'excel' } });
    expect([...document.querySelectorAll('.vb-pal-item')].map((b) => b.textContent)).toEqual([]);
    fireEvent.change(search, { target: { value: 'start and end' } });
    expect([...document.querySelectorAll('.vb-pal-item')].map((b) => b.textContent)).toEqual(['Date Range']);
    await act(async () => fireEvent.keyDown(search, { key: 'Enter' }));
    expect((onChange.mock.lastCall![0] as FormSchema).components.map((c) => c.type)).toEqual(['dateRange']);
    expect((search as HTMLInputElement).value).toBe('');
    const recent = screen.getByRole('region', { name: 'Recently used' });
    expect(within(recent).getByText('Date Range')).toBeTruthy();
  });

  it('groups fold and stay folded', async () => {
    render(<FormBuilder initialForm={{ components: [] }} registry={registry} />);
    const toggle = screen.getByRole('button', { name: /^Layout/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await act(async () => fireEvent.click(toggle));
    expect(screen.getByRole('button', { name: /^Layout/ }).getAttribute('aria-expanded')).toBe('false');
    expect(palItem('Panel')).toBeUndefined();
    cleanup();
    render(<FormBuilder initialForm={{ components: [] }} registry={registry} />);
    expect(screen.getByRole('button', { name: /^Layout/ }).getAttribute('aria-expanded')).toBe('false');
  });
});

describe('Form settings → Custom CSS', () => {
  it('saves the CSS in formx.css and shows how it is scoped', async () => {
    const onChange = vi.fn();
    render(<FormBuilder initialForm={{ components: [{ type: 'panel', key: 'p', title: 'P', input: false, customClass: 'panel-first', components: [] }] }} registry={registry} onChange={onChange} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Form settings/ })));
    await act(async () => fireEvent.click(screen.getByRole('tab', { name: 'Custom CSS' })));
    const box = await screen.findByRole('textbox', { name: 'Custom CSS' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '.panel-first' })));
    expect((box as HTMLTextAreaElement).value).toContain('.panel-first {');
    fireEvent.change(box, { target: { value: '@import url(x.css);\n.panel-first { color: red }' } });
    expect(screen.getByText(/Removed @import/)).toBeTruthy();
    expect(document.querySelector('.vb-css-out pre')!.textContent).toContain('.formx-scope-form .panel-first { color: red }');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
    expect((onChange.mock.lastCall![0] as FormSchema).formx).toEqual({ css: '@import url(x.css);\n.panel-first { color: red }' });
  });
});

describe('sample API answers for the canvas and preview', () => {
  it('a request button\'s saved sample goes under its key, or is merged; other buttons are ignored', async () => {
    const { sampleDataOf, walk } = await import('../src/model.js');
    const form: FormSchema = {
      components: [
        { type: 'button', key: 'a', label: 'A', input: true, action: 'request', formx: { request: { into: 'response', sample: [{ id: 1 }] } } },
        { type: 'button', key: 'b', label: 'B', input: true, action: 'request', formx: { request: { sample: { total: 3, response2: [] } } } },
        { type: 'button', key: 'c', label: 'C', input: true, action: 'custom', formx: { request: { into: 'x', sample: 1 } } },
      ] as never,
    };
    expect(sampleDataOf(walk(form))).toEqual({ response: [{ id: 1 }], total: 3, response2: [] });
  });

  it('sample data also comes from action steps (in "when" branches) and data sources; page.x lands in screen state', async () => {
    const { sampleDataOf, walk } = await import('../src/model.js');
    const form: FormSchema = {
      components: [
        { type: 'button', key: 'a', label: 'A', input: true, action: 'actions', formx: { actions: [{ type: 'when', if: true, then: [{ type: 'request', request: { into: 'page.quote', sample: { id: 'Q1' } } }] }] } },
        { type: 'formxDataSource', key: 'src', input: false, formx: { source: { request: { into: 'page.offers', sample: [{ id: 1 }] } } } },
      ] as never,
    };
    expect(sampleDataOf(walk(form))).toEqual({ $page: { quote: { id: 'Q1' }, offers: [{ id: 1 }] } });
  });
});
