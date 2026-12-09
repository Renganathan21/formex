import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi, beforeAll } from 'vitest';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry } from '@formx/forms-react';
import { dataSheetComponent } from '@formx/forms-grid';
import { FormBuilder, preloadBuilderEditor } from '../src/index.js';

// The component editor loads on demand; load it before the tests open it.
beforeAll(() => preloadBuilderEditor());

afterEach(cleanup);

const registry = createReactRegistry();
registry.register([...builtInComponents, dataSheetComponent]);

const form = (): FormSchema => ({
  components: [
    { type: 'select', key: 'status', label: 'Status', input: true, dataSrc: 'values', data: { values: [{ label: 'Open', value: 'Open' }, { label: 'Closed', value: 'Closed' }] } },
    { type: 'columns', key: 'cols', input: false, columns: [
      { width: 6, size: 'md', components: [{ type: 'number', key: 'qty', label: 'Qty', input: true }] },
      { width: 6, size: 'md', components: [{ type: 'number', key: 'price', label: 'Price', input: true }] },
    ] } as ComponentSchema,
    { type: 'number', key: 'total', label: 'Total', input: true, disabled: true, calculateValue: { '*': [{ var: 'data.qty' }, { var: 'data.price' }] } as never },
    { type: 'panel', key: 'more', title: 'More', input: false, components: [] },
  ],
});

const frame = (key: string) => document.querySelector(`.vb-canvas [data-key="${key}"][data-vb-id]`) as HTMLElement;
const dialog = () => screen.getByRole('dialog');
const lastSaved = (fn: ReturnType<typeof vi.fn>) => fn.mock.lastCall![0] as FormSchema;

/** A drag from `from` to `to` with the DataTransfer jsdom lacks. */
function dragTo(from: Element, to: Element) {
  const dataTransfer = { setData: vi.fn(), getData: vi.fn(), dropEffect: 'move', effectAllowed: 'all' };
  fireEvent.dragStart(from, { dataTransfer });
  fireEvent.dragOver(to, { dataTransfer, clientY: 0 });
  fireEvent.drop(to, { dataTransfer, clientY: 0 });
}

describe('<FormBuilder> canvas', () => {
  it('renders the real components in their real layout, each framed with an edit icon', () => {
    render(<FormBuilder initialForm={form()} registry={registry} />);
    const columns = document.querySelector('.vb-canvas .vf-columns') as HTMLElement;
    expect(columns.querySelectorAll(':scope > .vf-column')).toHaveLength(2);
    expect(within(frame('qty')).getByLabelText('Qty')).toBeTruthy(); // the actual number input
    for (const key of ['status', 'cols', 'qty', 'price', 'total', 'more']) expect(within(frame(key)).getAllByRole('button', { name: /^Edit / }).length).toBeGreaterThan(0);
    expect(within(frame('more')).getByText('Drop components here')).toBeTruthy();
  });

  it('dropping a palette item opens its settings; Cancel removes it again, Save keeps it', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} />);
    const item = () => screen.getAllByRole('button').find((b) => b.className.includes('vb-pal-item') && b.textContent?.endsWith('Text Field'))!;
    dragTo(item(), within(frame('more')).getByText('Drop components here'));
    expect(within(dialog()).getByText('Text Field component — new')).toBeTruthy();
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    expect(frame('textField')).toBeNull();

    dragTo(item(), within(frame('more')).getByText('Drop components here'));
    await user.clear(within(dialog()).getByLabelText('Label'));
    await user.type(within(dialog()).getByLabelText('Label'), 'Reference');
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    const saved = lastSaved(onChange).components[3]!.components as ComponentSchema[];
    expect(saved[0]).toMatchObject({ type: 'textfield', key: 'textField', label: 'Reference' });
    expect(within(frame('textField')).getByLabelText('Reference')).toBeTruthy();
  });

  it('drags a component before another one, across columns', () => {
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} />);
    dragTo(frame('price'), frame('qty'));
    const cols = lastSaved(onChange).components[1]!.columns as Array<{ components: ComponentSchema[] }>;
    expect(cols[0]!.components.map((c) => c.key)).toEqual(['price', 'qty']);
    expect(cols[1]!.components).toEqual([]);
  });
});

describe('component editor', () => {
  it('opens from the gear icon with Form.io tabs and a live single-component preview', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} sampleData={{ qty: 2, price: 5 }} />);
    await user.click(within(frame('total')).getAllByRole('button', { name: 'Edit Total' })[0]!);
    const tabs = within(dialog()).getAllByRole('tab').map((t) => t.textContent);
    // A number field has switches (clear, copy, character count, tooltip): a Features tab.
    expect(tabs).toEqual(['Display', 'Data', 'Validation', 'API', 'Conditional', 'Logic', 'Layout', 'Features', 'JSON']);
    expect(within(dialog()).getByLabelText('Component preview')).toBeTruthy();
  });

  it('the formula builder edits the calculation and shows its result on the sample data', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} sampleData={{ qty: 2, price: 5 }} onChange={onChange} />);
    await user.click(within(frame('total')).getAllByRole('button', { name: 'Edit Total' })[0]!);
    await user.click(within(dialog()).getByRole('tab', { name: /Data/ }));
    expect(within(dialog()).getByRole('radio', { name: 'Formula builder' }).getAttribute('aria-checked')).toBe('true');
    expect(dialog().querySelector('.vb-result')?.textContent).toBe('10');
    await user.selectOptions(within(dialog()).getByRole('combobox', { name: 'Operator' }), '+');
    expect(dialog().querySelector('.vb-result')?.textContent).toBe('7');
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    expect(lastSaved(onChange).components[2]!.calculateValue).toEqual({ '+': [{ var: 'data.qty' }, { var: 'data.price' }] });
  });

  it('the condition builder writes Form.io conditional JSON Logic', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} sampleData={{ status: 'Open' }} onChange={onChange} />);
    await user.click(within(frame('price')).getAllByRole('button', { name: 'Edit Price' })[0]!);
    await user.click(within(dialog()).getByRole('tab', { name: 'Conditional' }));
    await user.click(within(dialog()).getByRole('radio', { name: 'Rule builder' }));
    const rule = dialog().querySelector('.vb-cond-rule') as HTMLElement;
    await user.selectOptions(within(rule).getByRole('combobox', { name: 'Field' }), 'data.status');
    await user.type(within(rule).getByRole('textbox', { name: 'Value' }), 'Closed');
    expect(dialog().querySelector('.vb-result')?.textContent).toBe('false');
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    const price = (lastSaved(onChange).components[1]!.columns as Array<{ components: ComponentSchema[] }>)[1]!.components[0]!;
    expect(price.conditional).toEqual({ json: { '==': [{ var: 'data.status' }, 'Closed'] } });
  });

  it('JSON tab edits the component directly; the other tabs see the change', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} />);
    await user.click(frame('qty')); // select it: its toolbar appears (canvas inputs take no clicks)
    await user.click(within(frame('qty')).getByRole('button', { name: 'Edit JSON of Qty' }));
    const box = within(dialog()).getByRole('textbox', { name: 'Component JSON' }) as HTMLTextAreaElement;
    const json = JSON.parse(box.value);
    fireEvent.change(box, { target: { value: JSON.stringify({ ...json, label: 'Quantity', validate: { required: true } }, null, 2) } });
    await user.click(within(dialog()).getByRole('tab', { name: /Display/ }));
    expect((within(dialog()).getByLabelText('Label') as HTMLInputElement).value).toBe('Quantity');
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    const qty = (lastSaved(onChange).components[1]!.columns as Array<{ components: ComponentSchema[] }>)[0]!.components[0]!;
    expect(qty).toMatchObject({ label: 'Quantity', validate: { required: true } });
  });

  it('opens as a side panel when the builder is set to, and can switch to the dialog', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} editor="drawer" />);
    await user.click(within(frame('qty')).getAllByRole('button', { name: 'Edit Qty' })[0]!);
    expect(document.querySelector('.vb-drawer')).toBeTruthy();
    expect(document.querySelector('.vb-backdrop')).toBeNull();
    await user.click(within(dialog()).getByRole('button', { name: /Dialog/ }));
    expect(document.querySelector('.vb-backdrop .vb-modal')).toBeTruthy();
  });

  it('every component gets all of Form.io’s tabs; tabs that do not apply say why', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} />);
    await user.click(within(frame('more')).getAllByRole('button', { name: 'Edit More' })[0]!);
    expect(within(dialog()).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Display', 'Data', 'Validation', 'API', 'Conditional', 'Logic', 'Layout', 'JSON']);
    await user.click(within(dialog()).getByRole('tab', { name: 'Validation' }));
    expect(within(dialog()).getByText(/holds no value, so it has nothing to validate/)).toBeTruthy();
  });

  it('JSON Logic opens for a rule the formula builder can show; switching to JavaScript explains itself in a toast', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} sampleData={{ qty: 2, price: 5 }} />);
    await user.click(within(frame('total')).getAllByRole('button', { name: 'Edit Total' })[0]!);
    await user.click(within(dialog()).getByRole('tab', { name: /Data/ }));
    const calc = [...dialog().querySelectorAll('fieldset')].find((f) => f.querySelector('legend')?.textContent === 'Calculated value') as HTMLElement;
    await user.click(within(calc).getByRole('radio', { name: 'JSON Logic' }));
    expect(within(calc).getByRole('radio', { name: 'JSON Logic' }).getAttribute('aria-checked')).toBe('true');
    expect(within(calc).getByRole('textbox', { name: 'JSON' })).toBeTruthy();
    await user.click(within(calc).getByRole('radio', { name: 'JavaScript' }));
    expect(screen.getByText(/JSON Logic is not converted to JavaScript/)).toBeTruthy();
    await user.click(within(calc).getByRole('radio', { name: 'Formula builder' }));
    expect(screen.getByText(/earlier JSON Logic was restored/)).toBeTruthy();
    expect(calc.querySelector('.vb-result')?.textContent).toBe('10');
  });

  it('redraw is chosen from the form’s fields and saved as Form.io redrawOn', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} />);
    await user.click(within(frame('total')).getAllByRole('button', { name: 'Edit Total' })[0]!);
    await user.click(within(dialog()).getByRole('tab', { name: /Data/ }));
    const redraw = [...dialog().querySelectorAll('fieldset')].find((f) => f.querySelector('legend')?.textContent === 'Redraw & refresh') as HTMLElement;
    const [redrawAdd] = within(redraw).getAllByRole('combobox', { name: 'Add a field' });
    await user.selectOptions(redrawAdd!, 'qty');
    await user.selectOptions(within(redraw).getAllByRole('combobox', { name: 'Add a field' })[0]!, 'data');
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    expect(lastSaved(onChange).components[2]!.redrawOn).toEqual(['qty', 'data']);
  });

  it('a Pick List’s lookup request is configured with key / value rows and tested from the editor', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ data: { items: [{ id: 1, relateDisplay: 'One' }], total: 1 } }) }));
    vi.stubGlobal('fetch', fetch);
    const user = userEvent.setup();
    const onChange = vi.fn();
    const f = form();
    f.components.push({ type: 'picklist', key: 'rec', label: 'Record', input: true } as ComponentSchema);
    render(<FormBuilder initialForm={f} registry={registry} onChange={onChange} />);
    await user.click(within(frame('rec')).getAllByRole('button', { name: 'Edit Record' })[0]!);
    await user.click(within(dialog()).getByRole('tab', { name: /Data/ }));
    await user.type(within(dialog()).getAllByRole('textbox', { name: 'Request URL' })[0]!, 'https://api.test/records');
    await user.click(within(dialog()).getAllByRole('tab', { name: /Headers/ })[0]!);
    await user.click(within(dialog()).getByRole('button', { name: '+ Add header' }));
    const keys = within(dialog()).getAllByRole('textbox', { name: 'Key' });
    await user.type(keys[keys.length - 1]!, 'Authorization');
    const values = within(dialog()).getAllByRole('textbox', { name: 'Value' });
    await user.type(values[values.length - 1]!, 'Bearer abc');
    await user.click(within(dialog()).getAllByRole('tab', { name: 'Response' })[0]!);
    await user.type(within(dialog()).getAllByPlaceholderText(/data.items/)[0]!, 'data.items');
    await user.click(within(dialog()).getAllByRole('button', { name: /Test request/ })[0]!);
    expect(await within(dialog()).findByText(/HTTP 200/)).toBeTruthy();
    const [url, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toContain('https://api.test/records?search=&page=0&size=25'.replace('search=&', ''));
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer abc');
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    const rec = lastSaved(onChange).components[4]!;
    expect(rec.formx).toMatchObject({ picklist: { search: { url: 'https://api.test/records', headers: [{ key: 'Authorization', value: 'Bearer abc' }], resultsPath: 'data.items' } } });
    vi.unstubAllGlobals();
  });

  it('a Pick List’s filters: a fixed filter from another field, mapped to its own param, searched on the server', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const f = form();
    f.components.push({ type: 'picklist', key: 'rec', label: 'Record', input: true } as ComponentSchema);
    render(<FormBuilder initialForm={f} registry={registry} onChange={onChange} />);
    await user.click(within(frame('rec')).getAllByRole('button', { name: 'Edit Record' })[0]!);
    await user.click(within(dialog()).getByRole('tab', { name: /Data/ }));
    await user.click(within(dialog()).getByRole('button', { name: '+ Add filter' }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Filter field 1' }), 'country');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Value 1' }), '{{{{data.country}}');
    await user.click(within(dialog()).getByRole('button', { name: '+ Map a filter' }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Mapped field 1' }), 'country');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Param name 1' }), 'countryCode');
    await user.selectOptions(within(dialog()).getByRole('combobox', { name: 'Sent in 1' }), 'Header');
    await user.click(within(dialog()).getByRole('checkbox', { name: /Clear the pick/ }));
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    const rec = lastSaved(onChange).components[4]!;
    expect((rec.formx as { picklist: unknown }).picklist).toMatchObject({
      filters: [{ field: 'country', value: '{{data.country}}' }],
      filterMap: [{ field: 'country', name: 'countryCode', in: 'header' }],
      clearOnFilterChange: true,
    });
  });

  it('Layout tab: a panel set to "side by side" lays its children out as a flex row in the canvas', async () => {
    const user = userEvent.setup();
    const f = form();
    f.components[3]!.components = [{ type: 'textfield', key: 'a', label: 'A', input: true }, { type: 'textfield', key: 'b', label: 'B', input: true }];
    render(<FormBuilder initialForm={f} registry={registry} />);
    await user.click(within(frame('more')).getAllByRole('button', { name: 'Edit More' })[0]!);
    await user.click(within(dialog()).getByRole('tab', { name: 'Layout' }));
    await user.selectOptions(within(dialog()).getByLabelText('Direction'), 'row');
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    const row = frame('more').querySelector('.vf-panel-body > .vf-flow-row') as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.querySelectorAll(':scope > .vb-f')).toHaveLength(2);
  });
});

/** Renders a builder with one component, opens its editor; saved() returns that component after Save. */
function openEditor(component: ComponentSchema) {
  const onChange = vi.fn();
  render(<FormBuilder initialForm={{ components: [component] }} registry={registry} onChange={onChange} />);
  const label = String(component.label ?? component.key);
  fireEvent.click(within(frame(component.key)).getAllByRole('button', { name: `Edit ${label}` })[0]!);
  return { saved: () => lastSaved(onChange).components[0]! };
}

describe('Features tab', () => {
  it('appears for components with features, edits formx.features, shows inherited Form.io settings', async () => {
    const user = userEvent.setup();
    const { saved } = openEditor({ type: 'datagrid', key: 'lines', label: 'Lines', input: true, addAnotherPosition: 'top', components: [{ type: 'textfield', key: 'item', label: 'Item', input: true }] });
    await user.click(screen.getByRole('tab', { name: 'Features' }));
    expect(screen.getByRole('group', { name: /Add rows/ })).toBeTruthy();
    // Inherited from Form.io addAnotherPosition.
    expect(screen.getByRole('option', { name: 'Default (Top)' })).toBeTruthy();
    const remove = screen.getByRole('group', { name: /Remove rows/ });
    await user.click(within(remove).getByRole('radio', { name: 'When…' }));
    const rule = within(remove).getByRole('textbox', { name: 'Remove rows rule' });
    await user.clear(rule);
    await user.type(rule, "row.item !== 'locked'");
    await user.type(within(remove).getByRole('textbox', { name: 'Remove rows: before hook' }), "return 'no';");
    await user.click(within(dialog()).getByRole('button', { name: 'Save' }));
    expect(saved().formx).toEqual({ features: { remove: { enabled: "row.item !== 'locked'", before: "return 'no';" } } });
  });

  it('is not offered for components without features', async () => {
    const user = userEvent.setup();
    openEditor({ type: 'checkbox', key: 'ok', label: 'OK', input: true });
    await user.click(screen.getByRole('tab', { name: 'Display' }));
    expect(screen.queryByRole('tab', { name: 'Features' })).toBeNull();
  });
});
