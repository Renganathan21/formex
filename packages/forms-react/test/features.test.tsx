import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { Form, type FormHandle } from '../src/index.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const lines = (extra: Record<string, unknown> = {}) => ({
  type: 'datagrid', key: 'lines', label: 'Lines', input: true,
  components: [
    { type: 'textfield', key: 'status', label: 'Status', input: true },
    { type: 'number', key: 'qty', label: 'Qty', input: true },
  ],
  ...extra,
});
const data = { lines: [{ status: 'Open', qty: 1 }, { status: 'Closed', qty: 2 }] };

describe('Data Grid features', () => {
  it('add: app-level label and position, a maximum row count', () => {
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [lines({ formx: { features: { add: { max: 3 } } } })] }} data={data} options={{ features: { datagrid: { add: { label: 'Add line', position: 'top' } } } }} ref={(h) => { handle = h; }} />);
    const add = screen.getByRole('button', { name: 'Add line' });
    expect(add.compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    act(() => add.click());
    expect((handle!.engine.getValue('lines') as unknown[]).length).toBe(3);
    expect(screen.queryByRole('button', { name: 'Add line' })).toBeNull();
  });

  it('remove: a per-row rule shows the button only on matching rows, and follows the data', () => {
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [lines({ formx: { features: { remove: "row.status === 'Open'" } } })] }} data={data} ref={(h) => { handle = h; }} />);
    expect(screen.getByRole('button', { name: 'Remove row 1' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove row 2' })).toBeNull();
    act(() => handle!.engine.setValue('lines[1].status', 'Open'));
    expect(screen.getByRole('button', { name: 'Remove row 2' })).toBeTruthy();
  });

  it('remove: confirm first; a before hook can block with a message', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    let handle: FormHandle | null = null;
    const schema: FormSchema = { components: [lines({ formx: { features: { remove: { confirm: true, confirmText: 'Really?', before: "return row.qty > 1 ? 'Rows with quantity over 1 stay' : true;" } } } })] };
    render(<Form schema={schema} data={data} ref={(h) => { handle = h; }} />);
    act(() => screen.getByRole('button', { name: 'Remove row 1' }).click());
    expect(confirm).toHaveBeenCalledWith('Really?');
    expect((handle!.engine.getValue('lines') as unknown[]).length).toBe(2);
    confirm.mockReturnValue(true);
    act(() => screen.getByRole('button', { name: 'Remove row 2' }).click());
    expect(screen.getByRole('alert').textContent).toContain('Rows with quantity over 1 stay');
    expect((handle!.engine.getValue('lines') as unknown[]).length).toBe(2);
    act(() => screen.getByRole('button', { name: 'Dismiss' }).click());
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => screen.getByRole('button', { name: 'Remove row 1' }).click());
    expect(handle!.engine.getValue('lines')).toEqual([{ status: 'Closed', qty: 2 }]);
  });

  it('add: a before hook fills in the new row; Form.io disableAddingRemovingRows still works', () => {
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [lines({ formx: { features: { add: { before: "params.row.status = 'Open'; params.row.qty = params.index + 1;" } } } })] }} data={data} ref={(h) => { handle = h; }} />);
    act(() => screen.getByRole('button', { name: 'Add Another' }).click());
    expect((handle!.engine.getValue('lines') as unknown[])[2]).toEqual({ status: 'Open', qty: 3 });
    cleanup();
    render(<Form schema={{ components: [lines({ disableAddingRemovingRows: true })] }} data={data} />);
    expect(screen.queryByRole('button', { name: 'Add Another' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Remove row/ })).toBeNull();
  });

  it('reorder is off unless switched on; its hooks get from / to', () => {
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [lines()] }} data={data} />);
    expect(screen.queryByRole('button', { name: 'Move down' })).toBeNull();
    cleanup();
    render(<Form schema={{ components: [lines({ formx: { features: { reorder: { enabled: true, before: 'return params.to !== 0;' } } } })] }} data={data} ref={(h) => { handle = h; }} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Move up' })[1]!);
    expect((handle!.engine.getValue('lines') as Array<{ status: string }>)[0]!.status).toBe('Open');
    fireEvent.click(screen.getAllByRole('button', { name: 'Move down' })[0]!);
    expect((handle!.engine.getValue('lines') as Array<{ status: string }>)[0]!.status).toBe('Closed');
  });
});

describe('row templates and duplicate', () => {
  it('Add uses the template; Duplicate copies a row below it, where the per-row rule allows', () => {
    let handle: FormHandle | null = null;
    render(
      <Form
        schema={{ components: [lines({ formx: { features: { add: { template: { status: 'Open', qty: 0 } }, duplicate: "row.status === 'Open'" } } })] }}
        data={data}
        ref={(h) => { handle = h; }}
      />,
    );
    act(() => screen.getByRole('button', { name: 'Add Another' }).click());
    expect((handle!.engine.getValue('lines') as unknown[])[2]).toEqual({ status: 'Open', qty: 0 });
    expect(screen.queryByRole('button', { name: 'Duplicate row 2' })).toBeNull();
    act(() => screen.getByRole('button', { name: 'Duplicate row 1' }).click());
    expect((handle!.engine.getValue('lines') as Array<{ status: string }>).map((r) => r.status)).toEqual(['Open', 'Open', 'Closed', 'Open']);
  });
});

describe('classic grid view tools (search, filters, sort)', () => {
  const people = { lines: [{ status: 'Open', qty: 5 }, { status: 'Closed', qty: 12 }, { status: 'Open', qty: 1 }] };
  const on = { search: true, filter: true, sort: true };

  it('are on by default, like the Data Sheet, and each can be turned off', () => {
    render(<Form schema={{ components: [lines()] }} data={people} />);
    expect(screen.getByRole('searchbox')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Qty' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Qty column menu' })).toBeTruthy();
    cleanup();
    render(<Form schema={{ components: [lines({ formx: { features: { search: false, filter: false, sort: false } } })] }} data={people} />);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Qty/ })).toBeNull();
  });

  it('column menu: sort and filter by that column; pages', () => {
    const many = { lines: Array.from({ length: 30 }, (_, i) => ({ status: i % 3 ? 'Open' : 'Closed', qty: i })) };
    render(<Form schema={{ components: [lines({ formx: { features: { pagination: { enabled: true, pageSize: 10 } } } })] }} data={many} />);
    const qtys = () => [...document.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]')].map((i) => i.value);
    expect(qtys()).toHaveLength(10);
    expect(screen.getByText('1–10 of 30')).toBeTruthy();
    act(() => screen.getByRole('button', { name: 'Next page' }).click());
    expect(qtys()[0]).toBe('10');
    act(() => screen.getByRole('button', { name: 'Qty column menu' }).click());
    act(() => screen.getByRole('menuitem', { name: 'Sort descending' }).click());
    // A new sort starts at the first page.
    expect(qtys()[0]).toBe('29');
    act(() => screen.getByRole('button', { name: 'Status column menu' }).click());
    act(() => screen.getByRole('menuitem', { name: 'Filter…' }).click());
    // The panel opens with a condition on that column.
    const panel = screen.getByRole('dialog', { name: 'Filters' });
    expect((within(panel).getByRole('combobox', { name: 'Column' }) as HTMLSelectElement).value).toBe('status');
  });

  it('Data Grid: header sort, search and a filter; actions keep acting on the right row', () => {
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [lines({ formx: { features: on } })] }} data={people} ref={(h) => { handle = h; }} />);
    const qtys = () => [...document.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]')].map((i) => i.value);
    expect(qtys()).toEqual(['5', '12', '1']);
    act(() => screen.getByRole('button', { name: 'Qty' }).click());
    expect(qtys()).toEqual(['1', '5', '12']);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'closed' } });
    expect(qtys()).toEqual(['12']);
    expect(screen.getByText('1 of 3 rows')).toBeTruthy();
    // Removing the only visible row removes data row 2 (index 1), not the first row.
    act(() => screen.getByRole('button', { name: 'Remove row 2' }).click());
    expect(handle!.engine.getValue('lines')).toEqual([{ status: 'Open', qty: 5 }, { status: 'Open', qty: 1 }]);
    expect(screen.getByText('No rows match.')).toBeTruthy();
  });

  it('Edit Grid: a "Sort by" list and filters', async () => {
    render(<Form schema={{ components: [lines({ type: 'editgrid', formx: { features: on } })] }} data={people} />);
    const order = () => [...document.querySelectorAll('.vf-editgrid-summary')].map((r) => r.textContent ?? '');
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value: 'qty:desc' } });
    expect(order()[0]).toContain('Closed'); // qty 12 first (the summary shows tableView fields only)
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const dialog = await screen.findByRole('dialog', { name: 'Filters' });
    fireEvent.click(within(dialog).getByRole('button', { name: '+ Add filter' }));
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Value' }), { target: { value: 'open' } });
    expect(order()).toHaveLength(2);
    expect(order().every((r) => r.includes('Open'))).toBe(true);
  });
});

describe('phase 3 gate: filter and sort never change submission.data order', () => {
  const people = { lines: [{ status: 'Open', qty: 5 }, { status: 'Closed', qty: 12 }, { status: 'Open', qty: 1 }, { status: 'Closed', qty: 3 }] };
  const on = { search: true, filter: true, sort: true };

  for (const type of ['datagrid', 'editgrid'] as const) {
    it(`${type}: after sort, filter and search the submission keeps the stored order`, async () => {
      let handle: FormHandle | null = null;
      render(<Form schema={{ components: [lines({ type, formx: { features: on } })] }} data={structuredClone(people)} ref={(h) => { handle = h; }} />);
      if (type === 'datagrid') act(() => screen.getByRole('button', { name: 'Qty' }).click());
      else fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value: 'qty:desc' } });
      fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
      const dialog = await screen.findByRole('dialog', { name: 'Filters' });
      fireEvent.click(within(dialog).getByRole('button', { name: '+ Add filter' }));
      fireEvent.change(within(dialog).getByRole('textbox', { name: 'Value' }), { target: { value: 'open' } });
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'o' } });
      let submission: Awaited<ReturnType<FormHandle['submit']>>;
      await act(async () => {
        submission = await handle!.submit();
      });
      expect(submission?.data.lines).toEqual(people.lines);
    });
  }
});
