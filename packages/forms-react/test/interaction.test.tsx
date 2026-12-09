import { StrictMode, useState } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { BuilderContext, createReactRegistry, builtInComponents, defineComponent, Field, Form, NodeView, useField, type ComponentRenderProps, type FormHandle } from '../src/index.js';

afterEach(cleanup);

const calcForm: FormSchema = {
  components: [
    { type: 'number', key: 'qty', label: 'Qty', input: true },
    { type: 'number', key: 'price', label: 'Price', input: true },
    { type: 'number', key: 'total', label: 'Total', input: true, disabled: true, calculateValue: 'value = (data.qty || 0) * (data.price || 0);' },
    { type: 'checkbox', key: 'gift', label: 'Gift', input: true },
    { type: 'textfield', key: 'message', label: 'Gift message', input: true, conditional: { show: true, when: 'gift', eq: 'true' } },
    { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } },
    { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true },
  ],
};

describe('<Form> interaction', () => {
  it('typing recalculates dependent fields and conditionals show / hide inputs', async () => {
    const user = userEvent.setup();
    render(<Form schema={calcForm} />);
    await user.type(screen.getByLabelText('Qty'), '3');
    await user.type(screen.getByLabelText('Price'), '2.5');
    expect((screen.getByLabelText('Total') as HTMLInputElement).value).toBe('7.5');
    expect(screen.queryByLabelText('Gift message')).toBeNull();
    await user.click(screen.getByLabelText('Gift'));
    expect(screen.getByLabelText('Gift message')).toBeTruthy();
  });

  it('keeps partial number input ("1.") while typing', async () => {
    const user = userEvent.setup();
    render(<Form schema={calcForm} />);
    const qty = screen.getByLabelText('Qty') as HTMLInputElement;
    await user.type(qty, '1.');
    expect(qty.value).toBe('1.');
  });

  it('submit validates, shows errors with an error summary, then calls onSubmit with the data', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Form schema={calcForm} onSubmit={onSubmit} />);
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(screen.getByText('Please fix the following errors before submitting.')).toBeTruthy());
    expect(screen.getAllByText('Name is required').length).toBeGreaterThan(0);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Name/).getAttribute('aria-invalid')).toBe('true');

    await user.type(screen.getByLabelText(/Name/), 'Ada');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0].data).toMatchObject({ name: 'Ada' });
    // Buttons default to persistent: false, which is stripped from the submission (spec section 4).
    expect(onSubmit.mock.calls[0]![0].data).not.toHaveProperty('submit');
  });

  it('onChange carries the changed paths, not just the data', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Form schema={calcForm} data={{ price: 2 }} onChange={onChange} />);
    await user.type(screen.getByLabelText('Qty'), '4');
    const meta = onChange.mock.calls.at(-1)![1];
    expect(meta.changedPaths).toEqual(expect.arrayContaining(['qty', 'total']));
  });

  it('validateOn blur shows the error only after leaving the field', async () => {
    const user = userEvent.setup();
    const f: FormSchema = { components: [{ type: 'textfield', key: 'code', label: 'Code', input: true, validateOn: 'blur', validate: { minLength: 3 } }, { type: 'textfield', key: 'other', label: 'Other', input: true }] };
    render(<Form schema={f} />);
    await user.type(screen.getByLabelText('Code'), 'ab');
    expect(screen.queryByText(/at least 3 characters/)).toBeNull();
    await user.click(screen.getByLabelText('Other'));
    expect(screen.getByText('Code must have at least 3 characters.')).toBeTruthy();
  });
});

describe('formx.layout and builder hooks', () => {
  it('a container with direction row lays its children out as flex items with widths', () => {
    const f: FormSchema = { components: [{ type: 'panel', key: 'p', title: 'P', input: false, formx: { layout: { direction: 'row', gap: 'lg', justify: 'between' } }, components: [
      { type: 'textfield', key: 'a', label: 'A', input: true, formx: { layout: { width: '30%', hideOn: ['mobile'] } } },
      { type: 'textfield', key: 'b', label: 'B', input: true },
    ] }] };
    const { container } = render(<Form schema={f} />);
    const row = container.querySelector('.vf-panel-body > .vf-flow-row') as HTMLElement;
    expect(row.className).toContain('vf-justify-between');
    expect(row.style.gap).toBe('24px');
    const placed = row.querySelector(':scope > .vf-place-w') as HTMLElement;
    expect(placed.style.getPropertyValue('--vf-w')).toBe('30%');
    expect(placed.className).toContain('vf-hide-mobile');
  });

  it('builder hooks frame every component (hidden ones too) and receive each list with its slot', () => {
    const lists: string[] = [];
    const framed: string[] = [];
    const hooks = {
      frame: (node: { key: string }, _s: unknown, el: React.ReactNode) => { framed.push(node.key); return el; },
      list: (parent: { key: string } | null, slot: string, nodes: Array<{ id: string; key: string }>) => {
        lists.push(`${parent?.key ?? '(root)'}:${slot}:${nodes.map((n) => n.key).join(',')}`);
        return nodes.map((n) => <NodeView key={n.id} node={n as never} />);
      },
    };
    const f: FormSchema = { components: [
      { type: 'columns', key: 'cols', input: false, columns: [{ components: [{ type: 'textfield', key: 'a', label: 'A', input: true }] }, { components: [] }] },
      { type: 'textfield', key: 'hiddenOne', label: 'H', input: true, conditional: { show: true, when: 'a', eq: 'x' } },
    ] };
    render(<BuilderContext.Provider value={hooks as never}><Form schema={f} /></BuilderContext.Provider>);
    expect(lists).toEqual(['(root):root:cols,hiddenOne', 'cols:columns.0:a', 'cols:columns.1:']);
    expect(framed).toEqual(expect.arrayContaining(['cols', 'a', 'hiddenOne']));
  });
});

describe('controlled data', () => {
  it('passing onChange data back as the data prop does not loop (clearOnHide changes data on load)', async () => {
    const user = userEvent.setup();
    const f: FormSchema = { components: [
      { type: 'textfield', key: 'status', label: 'Status', input: true },
      { type: 'textfield', key: 'note', label: 'Note', input: true, conditional: { json: { '==': [{ var: 'data.status' }, 'Closed'] } } as never },
    ] };
    function Controlled() {
      const [data, setData] = useState<Record<string, unknown>>({ status: 'Open', note: 'cleared on load' });
      return <Form schema={f} data={data} onChange={(d) => setData(d)} />;
    }
    render(<Controlled />);
    await user.type(screen.getByLabelText('Status'), 'x');
    expect(screen.queryByLabelText('Note')).toBeNull();
    await user.clear(screen.getByLabelText('Status'));
    await user.type(screen.getByLabelText('Status'), 'Closed');
    expect(screen.getByLabelText('Note')).toBeTruthy();
  });
});

describe('view mode', () => {
  it('renders read-only, shows saved data unchanged, and hides submit', () => {
    const onChange = vi.fn();
    let handle: FormHandle | null = null;
    const saved = { qty: 2, price: 3, total: 999, gift: false, message: 'kept', name: 'Ada', submit: false };
    render(<Form schema={calcForm} mode="view" data={saved} onChange={onChange} ref={(h) => { handle = h; }} />);
    expect((screen.getByLabelText('Total') as HTMLInputElement).value).toBe('999');
    expect((screen.getByLabelText('Qty') as HTMLInputElement).readOnly).toBe(true);
    expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
    expect(screen.queryByLabelText('Gift message')).toBeNull();
    expect(JSON.stringify(handle!.engine.getData())).toBe(JSON.stringify(saved));
  });
});

describe('grids', () => {
  const grid: FormSchema = {
    components: [
      { type: 'datagrid', key: 'lines', label: 'Lines', input: true, components: [
        { type: 'number', key: 'qty', label: 'Qty', input: true },
        { type: 'number', key: 'amount', label: 'Amount', input: true, calculateValue: 'value = (row.qty || 0) * 10;' },
      ] },
      { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: "value = _.sumBy(data.lines, 'amount');" },
    ],
  };

  it('datagrid: add and remove rows; totals follow', async () => {
    const user = userEvent.setup();
    render(<Form schema={grid} data={{ lines: [{ qty: 1 }] }} />);
    await user.click(screen.getByRole('button', { name: 'Add Another' }));
    const qtys = screen.getAllByLabelText('Qty');
    expect(qtys).toHaveLength(2);
    await user.type(qtys[1]!, '4');
    expect((screen.getByLabelText('Total') as HTMLInputElement).value).toBe('50');
    await user.click(screen.getByRole('button', { name: 'Remove row 1' }));
    expect((screen.getByLabelText('Total') as HTMLInputElement).value).toBe('40');
  });

  it('editgrid: open, cancel restores, save validates, and an open row blocks submit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const f: FormSchema = { components: [
      { type: 'editgrid', key: 'items', label: 'Items', input: true, components: [{ type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } }] },
      { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true },
    ] };
    let handle: FormHandle | null = null;
    render(<Form schema={f} data={{ items: [{ name: 'A' }] }} onSubmit={onSubmit} ref={(h) => { handle = h; }} />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const input = screen.getByLabelText(/Name/);
    await user.clear(input);
    await user.type(input, 'Changed');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(handle!.engine.getValue('items[0].name')).toBe('A');

    await user.click(screen.getByRole('button', { name: 'Add Another' }));
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(screen.getByText('Please save all rows before proceeding.')).toBeTruthy());
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy(); // invalid row stays open
    await user.type(screen.getByLabelText(/Name/), 'B');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0].data.items).toEqual([{ name: 'A' }, { name: 'B' }]);
  });
});

describe('wizard', () => {
  it('Next validates only the current page', async () => {
    const user = userEvent.setup();
    const f: FormSchema = { display: 'wizard', components: [
      { type: 'panel', key: 'p1', title: 'Step 1', input: false, components: [{ type: 'textfield', key: 'a', label: 'A', input: true, validate: { required: true } }] },
      { type: 'panel', key: 'p2', title: 'Step 2', input: false, components: [{ type: 'textfield', key: 'b', label: 'B', input: true, validate: { required: true } }] },
    ] };
    render(<Form schema={f} />);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getAllByText('A is required').length).toBeGreaterThan(0);
    await user.type(screen.getByLabelText(/A/), 'x');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByLabelText(/B/)).toBeTruthy();
    expect(screen.queryByText('B is required')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect((screen.getByLabelText(/A/) as HTMLInputElement).value).toBe('x');
  });
});

describe('custom components and React 19 rules', () => {
  it('a defineComponent function component with normalize keeps the PickList data shape', async () => {
    const user = userEvent.setup();
    function PickList({ node, state }: ComponentRenderProps) {
      const { setValue } = useField();
      return (
        <Field node={node} state={state}>
          {() => (
            <button type="button" onClick={() => setValue({ id: 7, name: 'Acme' })}>
              Pick {String((state.value as { relateDisplay?: string } | null)?.relateDisplay ?? '')}
            </button>
          )}
        </Field>
      );
    }
    const registry = createReactRegistry();
    registry.register([...builtInComponents, defineComponent({
      type: 'PickListComponent',
      schema: { input: true, redrawOn: 'data' },
      emptyValue: () => null,
      normalize: (v) => (v && typeof v === 'object' ? { ...(v as object), relateDisplay: (v as { relateDisplay?: string; name?: string }).relateDisplay ?? (v as { name?: string }).name } : v),
      render: PickList,
    })]);
    let handle: FormHandle | null = null;
    render(<Form registry={registry} schema={{ components: [{ type: 'PickListComponent', key: 'customer', label: 'Customer', input: true }] }} ref={(h) => { handle = h; }} />);
    await user.click(screen.getByRole('button', { name: /Pick/ }));
    expect(handle!.engine.getValue('customer')).toEqual({ id: 7, name: 'Acme', relateDisplay: 'Acme' });
    expect(screen.getByRole('button', { name: 'Pick Acme' })).toBeTruthy();
  });

  it('typing in one field does not re-render unrelated fields (per-field subscriptions)', async () => {
    const user = userEvent.setup();
    const renders = vi.fn();
    function Probe({ node, state }: ComponentRenderProps) {
      renders(node.key);
      return <Field node={node} state={state}>{() => <span>{String(state.value ?? '')}</span>}</Field>;
    }
    const registry = createReactRegistry();
    registry.register([...builtInComponents, defineComponent({ type: 'probe', schema: { input: true }, render: Probe })]);
    render(<Form registry={registry} schema={{ components: [
      { type: 'textfield', key: 'typed', label: 'Typed', input: true },
      { type: 'probe', key: 'unrelated', label: 'Unrelated', input: true },
    ] }} />);
    const before = renders.mock.calls.length;
    await user.type(screen.getByLabelText('Typed'), 'hello');
    expect(renders.mock.calls.length).toBe(before);
  });

  it('StrictMode causes no duplicate ready events', async () => {
    const onReady = vi.fn();
    render(
      <StrictMode>
        <Form schema={calcForm} onFormReady={onReady} />
      </StrictMode>,
    );
    await act(async () => undefined);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('rejects class-based components with a pointer to the porting guide', () => {
    const registry = createReactRegistry();
    expect(() => registry.register(function LegacyClass() {} as never)).toThrow(/porting guide/);
  });
});

describe('editgrid draft rows (Form.io editRows)', () => {
  it('edits go to a draft: totals outside keep saved values until Save; a new row joins the data only on Save', async () => {
    const user = userEvent.setup();
    const f: FormSchema = { components: [
      { type: 'editgrid', key: 'items', label: 'Items', input: true, components: [
        { type: 'number', key: 'qty', label: 'Qty', input: true },
        { type: 'number', key: 'double', label: 'Double', input: true, disabled: true, calculateValue: 'value = (row.qty || 0) * 2 + rowIndex;' },
      ] },
      { type: 'number', key: 'total', label: 'Total', input: true, disabled: true, calculateValue: "value = _.sumBy(data.items, 'qty');" },
    ] };
    let handle: FormHandle | null = null;
    render(<Form schema={f} data={{ items: [{ qty: 1 }, { qty: 2 }] }} ref={(h) => { handle = h; }} />);
    expect(handle!.engine.getValue('total')).toBe(3);

    await user.click(screen.getAllByRole('button', { name: 'Edit' })[1]!);
    const qty = within(screen.getByRole('group', { name: 'Row 2' })).getByLabelText('Qty');
    await user.clear(qty);
    await user.type(qty, '10');
    // The row's own calculation runs in the draft (row, rowIndex as in the real grid)...
    expect((within(screen.getByRole('group', { name: 'Row 2' })).getByLabelText('Double') as HTMLInputElement).value).toBe('21');
    // ...while the form's data and the total outside are unchanged.
    expect(handle!.engine.getValue('items[1].qty')).toBe(2);
    expect(handle!.engine.getValue('total')).toBe(3);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(handle!.engine.getValue('items[1]')).toEqual({ qty: 10, double: 21 });
    expect(handle!.engine.getValue('total')).toBe(11);

    await user.click(screen.getByRole('button', { name: 'Add Another' }));
    expect((handle!.engine.getValue('items') as unknown[]).length).toBe(2);
    await user.type(within(screen.getByRole('group', { name: 'Row 3' })).getByLabelText('Qty'), '5');
    expect((handle!.engine.getValue('items') as unknown[]).length).toBe(2);
    // The row editor's Cancel (Form.io's default delete label on saved rows is also "Cancel").
    await user.click(within(screen.getByRole('group', { name: 'Row 3' })).getByRole('button', { name: 'Cancel' }));
    expect((handle!.engine.getValue('items') as unknown[]).length).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Add Another' }));
    await user.type(within(screen.getByRole('group', { name: 'Row 3' })).getByLabelText('Qty'), '5');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(handle!.engine.getValue('total')).toBe(16);
  });
});
