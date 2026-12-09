import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry } from '@formx/forms-react';
import { FormBuilder, preloadBuilderEditor, walk } from '../src/index.js';
import { pageStatesOf, withPageValue } from '../src/page-states.js';
import { pathSuggestions } from '../src/path-suggestions.js';
import { BUILT_IN_TEMPLATES, summarize, type FormTemplate } from '../src/templates.js';

beforeAll(async () => {
  await preloadBuilderEditor();
  await import('../src/Navigator.js');
});
afterEach(cleanup);

const registry = createReactRegistry();
registry.register(builtInComponents);

const payment = BUILT_IN_TEMPLATES.find((t) => t.id === 'payment-status')!;

describe('page states and path suggestions', () => {
  it('finds page.* values the form compares with, in JSON Logic, templates, simple conditions and set steps', () => {
    expect(pageStatesOf(payment.schema)).toEqual([
      { path: 'page.payment.status', values: ['PENDING', 'SUCCESS', 'FAILED'] },
      { path: 'page.state', values: ['success', 'failed', 'processing'] },
    ]);
    expect(pageStatesOf({ components: [{ type: 'panel', key: 'p', input: false, conditional: { show: true, when: 'page.tab', eq: 'two' } }] })).toEqual([{ path: 'page.tab', values: ['two'] }]);
    expect(withPageValue({ a: 1, $page: { payment: { status: 'PENDING' } } }, 'page.payment.status', 'FAILED')).toEqual({ a: 1, $page: { payment: { status: 'FAILED' } } });
    expect(withPageValue({ $page: { state: 'x' } }, 'page.state', '')).toEqual({ $page: {} });
  });

  it('suggests every data field (containers as a.b, grids as a whole) and every page key', () => {
    const quote = BUILT_IN_TEMPLATES.find((t) => t.id === 'quote')!.schema;
    const values = pathSuggestions(quote, walk(quote)).map((x) => x.value);
    expect(values).toEqual(['customer', 'validUntil', 'lines', 'total', 'notes']);
    expect(pathSuggestions(payment.schema, walk(payment.schema)).map((x) => x.value)).toContain('page.payment.status');
  });

  it('every built-in template is valid Form.io JSON with unique keys and a summary', () => {
    for (const t of BUILT_IN_TEMPLATES) {
      const keys = walk(t.schema).filter((e) => e.path).map((e) => e.tplPath);
      expect(new Set(keys).size, t.id).toBe(keys.length);
      expect(summarize(t.schema)).toBeTruthy();
    }
    expect(summarize(BUILT_IN_TEMPLATES.find((t) => t.id === 'quote')!.schema)).toBe('8 fields · 1 table');
  });
});

describe('template gallery', () => {
  it('an empty form opens the gallery; a template replaces the form and one undo brings it back', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={{ components: [] }} registry={registry} onChange={onChange} editOnAdd={false} />);
    const gallery = await screen.findByRole('dialog', { name: 'Start from a template' }, { timeout: 5000 });
    await user.click(within(gallery).getByRole('button', { name: 'Pages' }));
    expect(within(gallery).queryByRole('button', { name: 'Use the template Contact / enquiry' })).toBeNull();
    await user.click(within(gallery).getByRole('button', { name: 'All' }));
    await user.type(within(gallery).getByRole('searchbox', { name: 'Search templates' }), 'quote');
    await user.click(within(gallery).getByRole('button', { name: 'Use the template Quote with line items' }));
    expect(screen.queryByRole('dialog', { name: 'Start from a template' })).toBeNull();
    const used = onChange.mock.lastCall![0] as FormSchema;
    expect(used.components.map((c) => c.key)).toEqual(['customer', 'validUntil', 'lines', 'total', 'notes', 'submit']);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect((onChange.mock.lastCall![0] as FormSchema).components).toEqual([]);
  });

  it("saves the form as a team template (kept by the app), lists it under Team, and deletes it", async () => {
    const user = userEvent.setup();
    let team: FormTemplate[] = [];
    const onTemplatesChange = vi.fn((t: FormTemplate[]) => (team = t));
    const form: FormSchema = { components: [{ type: 'textfield', key: 'claimNo', label: 'Claim number', input: true }] };
    const { rerender } = render(<FormBuilder initialForm={form} registry={registry} templates={team} onTemplatesChange={onTemplatesChange} sampleData={{ claimNo: 'C-1' }} />);
    await user.click(screen.getByRole('button', { name: 'Templates' }));
    const gallery = await screen.findByRole('dialog', { name: 'Start from a template' }, { timeout: 5000 });
    await user.type(within(gallery).getByRole('textbox', { name: 'Template name' }), 'Motor claim');
    await user.click(within(gallery).getByRole('button', { name: 'Save this form as a template' }));
    expect(team).toHaveLength(1);
    expect(team[0]).toMatchObject({ title: 'Motor claim', category: 'Team', schema: form, sampleData: { claimNo: 'C-1' } });
    expect(JSON.stringify(team[0]!.schema)).not.toContain('"id"');
    rerender(<FormBuilder initialForm={form} registry={registry} templates={team} onTemplatesChange={onTemplatesChange} sampleData={{ claimNo: 'C-1' }} />);
    await user.click(within(screen.getByRole('dialog', { name: 'Start from a template' })).getByRole('button', { name: 'Team' }));
    expect(within(screen.getByRole('dialog', { name: 'Start from a template' })).getByRole('button', { name: 'Use the template Motor claim' })).toBeTruthy();
    await user.click(within(screen.getByRole('dialog', { name: 'Start from a template' })).getByRole('button', { name: 'Delete the template Motor claim' }));
    expect(team).toEqual([]);
  });

  it('features.templates false: no gallery, no button', () => {
    render(<FormBuilder initialForm={{ components: [] }} registry={registry} features={{ templates: false }} />);
    expect(screen.queryByRole('button', { name: 'Templates' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('outline and preview switches', () => {
  const form = (): FormSchema => ({
    components: [
      { type: 'panel', key: 'details', title: 'Details', input: false, components: [{ type: 'number', key: 'qty', label: 'Qty', input: true }, { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: 'value = data.qty * 2;' }] },
      { type: 'textfield', key: 'note', label: 'Note', input: true, conditional: { json: { '==': [{ var: 'page.state' }, 'done'] } } },
    ],
  });

  it('lists components as a tree with what they do; selects, collapses, finds and opens settings', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} editOnAdd={false} />);
    await user.click(screen.getByRole('tab', { name: 'Outline' }));
    const outline = await screen.findByRole('region', { name: 'Outline' }, { timeout: 5000 });
    const names = () => within(outline).getAllByRole('button').filter((b) => b.className.includes('vb-outline-item')).map((b) => b.querySelector('.vb-ol-label')!.textContent);
    expect(names()).toEqual(['Details', 'Qty', 'Total', 'Note']);
    expect(within(outline).getByTitle('Calculated')).toBeTruthy();
    expect(within(outline).getByTitle('Shown on a condition')).toBeTruthy();
    await user.click(within(outline).getByRole('button', { name: 'Collapse Details' }));
    expect(names()).toEqual(['Details', 'Note']);
    await user.type(within(outline).getByRole('searchbox', { name: 'Find a component' }), 'tot');
    expect(names()).toEqual(['Total']);
    const total = within(outline).getAllByRole('button').find((b) => b.textContent?.includes('Total'))!;
    await user.click(total);
    expect(total.getAttribute('aria-current')).toBe('true');
    expect(document.querySelector('.vb-canvas [data-key="total"][data-vb-id]')?.className).toMatch(/vb-f-sel/);
    await user.dblClick(total);
    expect((within(screen.getByRole('dialog')).getByLabelText('Label') as HTMLInputElement).value).toBe('Total');
  });

  it('the preview jumps to a page state and to a device width', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} editOnAdd={false} />);
    await user.click(screen.getByRole('tab', { name: 'Preview' }));
    const preview = screen.getByRole('region', { name: 'Live preview' });
    expect(within(preview).queryByLabelText('Note')).toBeNull();
    await user.selectOptions(await within(preview).findByRole('combobox', { name: 'Preview page.state' }, { timeout: 5000 }), 'done');
    await waitFor(() => expect(within(preview).getByLabelText('Note')).toBeTruthy());
    await user.selectOptions(within(preview).getByRole('combobox', { name: 'Device' }), 'mobile');
    expect((preview.querySelector('.vb-device') as HTMLElement).style.width).toBe('375px');
  });

  it('path settings suggest the form fields and page keys', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={{ components: [...form().components, { type: 'button', key: 'go', label: 'Go', input: true, action: 'actions', formx: { actions: [{ type: 'set', path: '', value: 1 }] } }] }} registry={registry} editOnAdd={false} />);
    const frame = document.querySelector('.vb-canvas [data-key="go"][data-vb-id]') as HTMLElement;
    await user.click(within(frame).getAllByRole('button', { name: 'Edit Go' })[0]!);
    const dlg = screen.getByRole('dialog');
    const pathInput = within(dlg).getAllByPlaceholderText('page.tab')[0] as HTMLInputElement;
    const list = document.getElementById(pathInput.getAttribute('list')!)!;
    expect([...list.querySelectorAll('option')].map((o) => o.getAttribute('value'))).toEqual(['qty', 'total', 'note', 'page.state']);
  });
});
