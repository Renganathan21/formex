import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFormEngine, type ComponentSchema, type FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry } from '@formx/forms-react';
import { FormBuilder, preloadBuilderEditor, walk } from '../src/index.js';

beforeAll(async () => {
  await preloadBuilderEditor();
  await import('../src/FormWizard.js');
  await import('../src/Navigator.js');
});
afterEach(cleanup);

const registry = createReactRegistry();
registry.register(builtInComponents);
const keys = (f: FormSchema) => walk(f).filter((e) => e.path).map((e) => e.c.key);

describe('form wizard', () => {
  it('pick elements → name them → sections with columns → place → a rule → create', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={{ components: [{ type: 'textfield', key: 'existing', label: 'Existing', input: true }] }} registry={registry} onChange={onChange} editOnAdd={false} />);
    await user.click(screen.getByRole('button', { name: 'Form wizard' }));
    const dlg = await screen.findByRole('dialog', { name: 'Form wizard' }, { timeout: 5000 });

    // 1. Fields: two text fields and a dropdown.
    await user.clear(within(dlg).getByRole('spinbutton', { name: 'How many Text' }));
    await user.type(within(dlg).getByRole('spinbutton', { name: 'How many Text' }), '2');
    await user.clear(within(dlg).getByRole('spinbutton', { name: 'How many Dropdown' }));
    await user.type(within(dlg).getByRole('spinbutton', { name: 'How many Dropdown' }), '1');
    await user.click(within(dlg).getByRole('button', { name: 'Add these fields' }));
    await user.clear(within(dlg).getByRole('textbox', { name: 'Name of field 1' }));
    await user.type(within(dlg).getByRole('textbox', { name: 'Name of field 1' }), 'Customer');
    await user.clear(within(dlg).getByRole('textbox', { name: 'Name of field 3' }));
    await user.type(within(dlg).getByRole('textbox', { name: 'Name of field 3' }), 'Type');
    const options = within(dlg).getByRole('textbox', { name: 'Options of Type' });
    await user.clear(options);
    await user.type(options, 'Person, Company');
    await user.tab();

    // 2. Layout: two sections, the first with 2 columns.
    await user.click(within(dlg).getByRole('button', { name: 'Next' }));
    await user.click(within(dlg).getByRole('button', { name: /Sections/ }));
    await user.click(within(dlg).getByRole('button', { name: 'Add a section' }));
    await user.clear(within(dlg).getByRole('textbox', { name: 'Name of section 2' }));
    await user.type(within(dlg).getByRole('textbox', { name: 'Name of section 2' }), 'More');

    // 3. Place: Text 2 goes into "More", full width.
    await user.click(within(dlg).getByRole('button', { name: 'Next' }));
    await user.selectOptions(within(dlg).getByRole('combobox', { name: 'Section of Text 2' }), 'More');
    await user.selectOptions(within(dlg).getByRole('combobox', { name: 'Width of Text 2' }), 'full');

    // 4. Rules: Customer required; Text 2 only when Type is Company.
    await user.click(within(dlg).getByRole('button', { name: 'Next' }));
    await user.click(within(within(dlg).getByText('Customer').closest('.vb-wiz-row') as HTMLElement).getByRole('checkbox'));
    const when = within(dlg).getByRole('combobox', { name: 'Show Text 2 only when' });
    await user.selectOptions(when, within(when).getByRole('option', { name: 'Only when Type is…' }));
    await user.selectOptions(within(dlg).getByRole('combobox', { name: 'Type value that shows Text 2' }), 'Company');

    // 5. Review and create (replacing the form).
    await user.click(within(dlg).getByRole('button', { name: 'Next' }));
    expect(within(dlg).getByLabelText('Preview of the new form')).toBeTruthy();
    await user.click(within(dlg).getByRole('button', { name: 'Create the form' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Form wizard' })).toBeNull());

    const form = onChange.mock.lastCall![0] as FormSchema;
    expect(form.components.map((c) => [c.type, c.title])).toEqual([['panel', 'Details'], ['panel', 'More'], ['button', undefined]]);
    expect(keys(form)).toEqual(['customer', 'type', 'text2', 'submit']);
    const details = form.components[0]!.components as ComponentSchema[];
    expect(details[0]!.type).toBe('columns'); // Customer and Type side by side
    const e = createFormEngine(form, { data: { type: 'company' } });
    expect(e.isVisible('text2')).toBe(true);
    e.setValue('type', 'person');
    expect(e.isVisible('text2')).toBe(false);
    expect((walk(form).find((x) => x.c.key === 'customer')!.c.validate as { required: boolean }).required).toBe(true);

    // One undo brings the old form back.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(keys(onChange.mock.lastCall![0] as FormSchema)).toEqual(['existing']);
  });

  it('describe it in words, add what is missing, and add it to the form being built', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={{ components: [{ type: 'textfield', key: 'existing', label: 'Existing', input: true }] }} registry={registry} onChange={onChange} editOnAdd={false} />);
    await user.click(screen.getByRole('button', { name: 'Form wizard' }));
    const dlg = await screen.findByRole('dialog', { name: 'Form wizard' }, { timeout: 5000 });
    await user.click(within(dlg).getByRole('tab', { name: 'Describe it' }));
    await user.type(within(dlg).getByRole('textbox', { name: 'Describe the form' }), 'claim number, email, list of lines with qty and price');
    await user.click(within(dlg).getByRole('button', { name: 'Read it' }));
    expect(within(dlg).getByDisplayValue('Claim number')).toBeTruthy();
    await user.click(within(dlg).getByRole('button', { name: 'Suggest what is missing' }));
    expect(within(dlg).getByRole('status').textContent).toMatch(/Suggested: .*Claim date/);
    for (let i = 0; i < 4; i++) await user.click(within(dlg).getByRole('button', { name: 'Next' }));
    await user.click(within(dlg).getByRole('button', { name: 'Add to the form being built' }));
    const form = onChange.mock.lastCall![0] as FormSchema;
    expect(keys(form)).toEqual(expect.arrayContaining(['existing', 'claimNumber', 'email', 'lines', 'qty', 'price', 'amount', 'linesTotal', 'claimDate']));
    expect(keys(form)[0]).toBe('existing');
  });
});
