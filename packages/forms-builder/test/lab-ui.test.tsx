import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry } from '@formx/forms-react';
import { FormBuilder, preloadBuilderEditor, type BuilderLab } from '../src/index.js';

beforeAll(async () => {
  await preloadBuilderEditor();
  await import('../src/LabPanels.js');
});
afterEach(cleanup);

const registry = createReactRegistry();
registry.register(builtInComponents);

// Form.io JSON as a host would store it: no ids.
const form = (): FormSchema => ({
  components: [
    { type: 'number', key: 'qty', label: 'Qty', input: true },
    { type: 'number', key: 'price', label: 'Price', input: true },
    { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: 'value = (data.qty || 0) * (data.price || 0);' },
    { type: 'number', key: 'tax', label: 'Tax', input: true, calculateValue: 'value = data.total * data.rate;' },
  ],
});

describe('Checks view', () => {
  it('lists problems, opens a component from one, and inspects what reads what', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} editOnAdd={false} />);
    await user.click(screen.getByRole('tab', { name: 'Checks' }));
    const checks = await screen.findByRole('region', { name: 'Checks' });
    expect(within(checks).getByText('0 errors · 1 warning · 0 notes')).toBeTruthy();
    const issue = within(checks).getByRole('button', { name: /Calculated value of "Tax" reads data\.rate/ });

    await user.selectOptions(within(checks).getByRole('combobox', { name: 'Component to inspect' }), within(checks).getByRole('option', { name: 'Qty (qty)' }));
    const deps = checks.querySelector('.vb-deps') as HTMLElement;
    expect(within(deps).getByRole('button', { name: 'Total · calculated value' })).toBeTruthy();
    await user.click(within(deps).getByRole('button', { name: 'Total · calculated value' }));
    expect(within(deps).getByText('Price')).toBeTruthy(); // Total reads Qty and Price
    expect(within(deps).getByRole('button', { name: 'Tax · calculated value' })).toBeTruthy();

    await user.click(issue);
    expect((within(screen.getByRole('dialog')).getByLabelText('Label') as HTMLInputElement).value).toBe('Tax');
  });
});

describe('Test lab and save review', () => {
  it('saves a scenario, records a test from the preview, runs it, and warns on save when an edit breaks it', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    let lab: BuilderLab = { scenarios: [], tests: [] };
    const onLabChange = vi.fn((l: BuilderLab) => (lab = l));
    const { rerender } = render(<FormBuilder initialForm={form()} registry={registry} editOnAdd={false} sampleData={{ qty: 2, price: 5 }} onSave={onSave} lab={lab} onLabChange={onLabChange} />);
    const again = () => rerender(<FormBuilder initialForm={form()} registry={registry} editOnAdd={false} sampleData={{ qty: 2, price: 5 }} onSave={onSave} lab={lab} onLabChange={onLabChange} />);

    // Save the sample data as a scenario.
    await user.click(screen.getByRole('tab', { name: 'Test lab' }));
    const labView = await screen.findByRole('region', { name: 'Test lab' });
    await user.type(within(labView).getByRole('textbox', { name: 'Scenario name' }), 'Two at five');
    await user.click(within(labView).getByRole('button', { name: 'Save preview data' }));
    again();
    expect(lab.scenarios.map((s) => [s.name, s.data])).toEqual([['Two at five', { qty: 2, price: 5 }]]);

    // Change the quantity in the preview, then record.
    await user.click(screen.getByRole('tab', { name: 'Preview' }));
    const qty = within(screen.getByRole('region', { name: 'Live preview' })).getByLabelText('Qty');
    await user.clear(qty);
    await user.type(qty, '3');
    await waitFor(() => expect((within(screen.getByRole('region', { name: 'Live preview' })).getByLabelText('Total') as HTMLInputElement).value).toBe('15'));
    await user.click(screen.getByRole('tab', { name: 'Test lab' }));
    await user.type(within(screen.getByRole('region', { name: 'Test lab' })).getByRole('textbox', { name: 'Test name' }), 'Total follows qty');
    await user.click(within(screen.getByRole('region', { name: 'Test lab' })).getByRole('button', { name: 'Record from preview' }));
    again();
    expect(lab.tests[0]).toMatchObject({ name: 'Total follows qty', scenario: lab.scenarios[0]!.id, steps: [{ do: 'set', path: 'qty', value: 3 }] });
    expect(lab.tests[0]!.expect).toContainEqual({ path: 'total', is: 'equals', value: 15 });

    await user.click(within(screen.getByRole('region', { name: 'Test lab' })).getByRole('button', { name: 'Run tests' }));
    expect(within(screen.getByRole('region', { name: 'Test lab' })).getByText('1 of 1 pass')).toBeTruthy();

    // Break the calculation through the form JSON, then save: the review says so.
    await user.click(screen.getByRole('tab', { name: 'Form JSON' }));
    const box = screen.getByRole('textbox', { name: 'Form JSON' }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: box.value.replace('(data.qty || 0) * (data.price || 0)', '(data.qty || 0) + (data.price || 0)') } });
    fireEvent.blur(box);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const review = await screen.findByRole('dialog', { name: 'Review changes before saving' });
    expect(within(review).getByText('1 behaviour test fails with these changes')).toBeTruthy();
    expect(within(review).getByText(/expected total equals 15, but it is 8/)).toBeTruthy();
    expect(within(review).getByText('Changed "Total" (number)')).toBeTruthy();
    await user.click(within(review).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    // The saved form is the host's JSON with the edit, and no builder ids.
    const saved = onSave.mock.calls[0]![0] as FormSchema;
    expect(saved.components.map((c) => c.id)).toEqual([undefined, undefined, undefined, undefined]);
    expect(saved.components[2]!.calculateValue).toBe('value = (data.qty || 0) + (data.price || 0);');

    // Saved: the next review starts from it.
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(within(await screen.findByRole('dialog', { name: 'Review changes before saving' })).getByText('No changes since the last save')).toBeTruthy();
  });

  it('the preview answers from a scenario\'s mocks and never sends a POST', async () => {
    const real = vi.fn(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', real);
    const { previewFetch } = await import('../src/preview-fetch.js');
    const f = previewFetch([{ url: '/rates', method: 'POST', body: { ok: true } }]);
    expect(await (await f('/rates', { method: 'POST' })).json()).toEqual({ ok: true });
    expect((await f('/save', { method: 'PUT' })).status).toBe(403);
    expect(real).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
