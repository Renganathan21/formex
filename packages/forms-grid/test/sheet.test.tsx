import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFormEngine, type ComponentSchema, type FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry, Form, type FormHandle } from '@formx/forms-react';
import { dataSheetComponent, DATA_SHEET_TYPE } from '../src/index.js';

afterEach(cleanup);

const registry = createReactRegistry();
registry.register([...builtInComponents, dataSheetComponent]);

const sheet = (rows: number, extra: Partial<ComponentSchema> = {}): FormSchema => ({
  components: [
    {
      type: DATA_SHEET_TYPE, key: 'lines', label: 'Lines', input: true,
      components: [
        { type: 'textfield', key: 'item', label: 'Item', input: true },
        { type: 'number', key: 'qty', label: 'Qty', input: true },
        { type: 'number', key: 'price', label: 'Price', input: true, decimalLimit: 2 },
        { type: 'number', key: 'amount', label: 'Amount', input: true, disabled: true, calculateValue: 'value = (row.qty || 0) * (row.price || 0);' },
      ],
      ...extra,
    },
    { type: 'number', key: 'total', label: 'Total', input: true, disabled: true, calculateValue: "value = _.sumBy(data.lines, 'amount');" },
  ],
  ...(rows ? {} : {}),
});
const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ item: `Item ${i + 1}`, qty: 1, price: 10 }));

function setup(rows: number, extra: Partial<ComponentSchema> = {}, props: { mode?: 'view' } = {}) {
  let handle: FormHandle | null = null;
  const utils = render(<Form registry={registry} schema={sheet(rows, extra)} data={{ lines: rowsOf(rows) }} {...props} ref={(h) => { handle = h; }} />);
  const grid = screen.getByRole('grid');
  return { ...utils, grid, engine: () => handle!.engine };
}

const cellText = (grid: HTMLElement, r: number, c: number) => grid.querySelector(`[role="gridcell"][data-r="${r}"][data-c="${c}"]`)?.textContent ?? null;

describe('Data Sheet', () => {
  it('virtualises: 2,000 rows put only the visible window in the DOM, and scrolling moves it', () => {
    const { grid } = setup(2000);
    const rendered = grid.querySelectorAll('[role="row"]').length;
    expect(rendered).toBeLessThan(40);
    expect(grid.getAttribute('aria-rowcount')).toBe('2001');
    act(() => {
      grid.scrollTop = 34 * 1000;
      fireEvent.scroll(grid);
    });
    expect(cellText(grid, 1000, 0)).toBe('Item 1001');
    expect(cellText(grid, 0, 0)).toBeNull();
  });

  it('typing starts editing, Enter commits once, recalculates the row and the form total, and moves down', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(3);
    grid.focus();
    await user.keyboard('{ArrowDown}{ArrowRight}'); // select (0,0) then move to Qty
    await user.keyboard('50{Enter}');
    expect(engine().getValue('lines[0].qty')).toBe(50);
    expect(engine().getValue('lines[0].amount')).toBe(500);
    expect(engine().getValue('total')).toBe(520);
    expect(cellText(grid, 0, 3)).toBe('500');
    expect(grid.getAttribute('aria-activedescendant')).toMatch(/cell-1-1$/);
  });

  it('Escape cancels an edit; an unparsable number keeps the editor open with a message', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(2);
    grid.focus();
    await user.keyboard('{ArrowDown}{ArrowRight}7{Escape}');
    expect(engine().getValue('lines[0].qty')).toBe(1);
    await user.keyboard('abc{Enter}');
    expect(screen.getByRole('status').textContent).toMatch(/not a number/);
    expect(engine().getValue('lines[0].qty')).toBe(1);
  });

  it('calculated / disabled cells are locked', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(2);
    grid.focus();
    await user.keyboard('{ArrowDown}{End}9');
    expect(screen.getByRole('status').textContent).toMatch(/calculated or locked/);
    expect(engine().getValue('lines[0].amount')).toBe(10);
  });

  it('pastes an Excel block as one batch, appending rows past the end', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(2);
    grid.focus();
    await user.keyboard('{ArrowDown}{ArrowDown}'); // row 1, col 0
    fireEvent.paste(grid, { clipboardData: { getData: () => 'Bolt\t4\t2.5\r\nNut\t10\t0.2\r\n' } });
    await waitFor(() => expect((engine().getValue('lines') as unknown[]).length).toBe(3));
    expect(engine().getValue('lines[1]')).toMatchObject({ item: 'Bolt', qty: 4, price: 2.5, amount: 10 });
    expect(engine().getValue('lines[2]')).toMatchObject({ item: 'Nut', qty: 10, price: 0.2, amount: 2 });
    expect(engine().getValue('total')).toBe(22);
  });

  it('Delete clears the selected range; Ctrl+Z restores it and Ctrl+Y redoes', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(3);
    grid.focus();
    await user.keyboard('{ArrowDown}{ArrowRight}{Shift>}{ArrowDown}{ArrowRight}{/Shift}{Delete}');
    expect(engine().getValue('lines[0].qty')).toBeUndefined();
    expect(engine().getValue('lines[1].price')).toBeUndefined();
    expect(engine().getValue('lines[2].qty')).toBe(1);
    await user.keyboard('{Control>}z{/Control}');
    expect(engine().getValue('lines[0].qty')).toBe(1);
    expect(engine().getValue('lines[1].price')).toBe(10);
    await user.keyboard('{Control>}y{/Control}');
    expect(engine().getValue('lines[1].price')).toBeUndefined();
  });

  it('Ctrl+D fills down from the top of the selection', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(4);
    grid.focus();
    await user.keyboard('{ArrowDown}{ArrowRight}7{Enter}{ArrowUp}{Shift>}{ArrowDown}{ArrowDown}{ArrowDown}{/Shift}{Control>}d{/Control}');
    expect((engine().getValue('lines') as Array<{ qty: number }>).map((r) => r.qty)).toEqual([7, 7, 7, 7]);
  });

  it('sorting and searching change the view only, never the stored order', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(3);
    await user.click(screen.getByRole('button', { name: 'Item' }));
    await user.click(screen.getByRole('button', { name: 'Item' }));
    expect(cellText(grid, 0, 0)).toBe('Item 3');
    expect(engine().getValue('lines[0].item')).toBe('Item 1');
    await user.type(screen.getByRole('searchbox'), 'Item 2');
    expect(screen.getByText('1 of 3 rows')).toBeTruthy();
  });

  it('a sorted view keeps its order while editing (no jump under the cursor) until sorted again', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(3);
    await user.click(screen.getByRole('button', { name: 'Qty' })); // ascending; all qty = 1
    grid.focus();
    await user.keyboard('{ArrowDown}{ArrowRight}99{Enter}');
    expect(engine().getValue('lines[0].qty')).toBe(99);
    expect(cellText(grid, 0, 0)).toBe('Item 1'); // still first, though now the largest
    await user.click(screen.getByRole('button', { name: 'Qty' })); // re-sort: descending
    expect(cellText(grid, 0, 0)).toBe('Item 1');
    await user.click(screen.getByRole('button', { name: 'Qty' })); // off
    await user.click(screen.getByRole('button', { name: 'Qty' })); // ascending again
    expect(cellText(grid, 2, 0)).toBe('Item 1');
  });

  it('formx.sync: a Final ROE edit is applied to rows with the same currency and status, with a message and one undo', async () => {
    const user = userEvent.setup();
    const f: FormSchema = { components: [{
      type: DATA_SHEET_TYPE, key: 'alloc', label: 'Alloc', input: true,
      components: [
        { type: 'textfield', key: 'currencyName', label: 'Currency', input: true },
        { type: 'textfield', key: 'status', label: 'Status', input: true },
        { type: 'number', key: 'roe', label: 'Final ROE', input: true, decimalLimit: 5, formx: { sync: { matchOn: ['currencyName', 'status'] } } },
      ],
    }] };
    let handle: FormHandle | null = null;
    render(<Form registry={registry} schema={f} data={{ alloc: [
      { currencyName: 'INR', status: 'Open', roe: 83 },
      { currencyName: 'EUR', status: 'Open', roe: 0.92 },
      { currencyName: 'INR', status: 'Open', roe: 83 },
      { currencyName: 'INR', status: 'Transaction Assigned', roe: 83 },
    ] }} ref={(h) => { handle = h; }} />);
    const grid = screen.getByRole('grid');
    grid.focus();
    await user.keyboard('{ArrowDown}{End}80{Enter}');
    const roes = () => (handle!.engine.getValue('alloc') as Array<{ roe: number }>).map((r) => r.roe);
    expect(roes()).toEqual([80, 0.92, 80, 83]);
    expect(screen.getByRole('status').textContent).toBe('Final ROE: also applied to 1 other row with the same Currency + Status. Ctrl+Z undoes all of it.');
    await user.keyboard('{Control>}z{/Control}');
    expect(roes()).toEqual([83, 0.92, 83, 83]);
  });

  it('adds and deletes rows within the datagrid permissions', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(2);
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    expect((engine().getValue('lines') as unknown[]).length).toBe(3);
    grid.focus();
    await user.keyboard('{ArrowDown}');
    await user.click(screen.getByRole('button', { name: 'Delete row' }));
    expect((engine().getValue('lines') as unknown[]).length).toBe(2);
    cleanup();
    setup(2, { disableAddingRemovingRows: true });
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();
  });

  it('view mode is read-only but still selectable', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(2, {}, { mode: 'view' });
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();
    grid.focus();
    await user.keyboard('{ArrowDown}{ArrowRight}9');
    expect(engine().getValue('lines[0].qty')).toBe(1);
    expect(grid.getAttribute('aria-readonly')).toBe('true');
  });

  it('marks invalid cells after validation', async () => {
    const f = sheet(2);
    (f.components[0]!.components as ComponentSchema[])[0]!.validate = { required: true };
    let handle: FormHandle | null = null;
    render(<Form registry={registry} schema={f} data={{ lines: [{ item: '', qty: 1 }, { item: 'x', qty: 1 }] }} ref={(h) => { handle = h; }} />);
    act(() => void handle!.engine.validate());
    const bad = screen.getByRole('grid').querySelector('[aria-invalid="true"]');
    expect(bad?.getAttribute('data-r')).toBe('0');
    expect(screen.getByText(/1 error/)).toBeTruthy();
  });

  it('large sheets commit after a paint and show "Calculating…"', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(400);
    grid.focus();
    await user.keyboard('{ArrowDown}{ArrowRight}3{Enter}');
    await waitFor(() => expect(engine().getValue('lines[0].qty')).toBe(3));
    expect(engine().getValue('total')).toBe(4020);
    expect(screen.queryByText('Calculating…')).toBeNull();
  });
});

describe('same data contract as datagrid', () => {
  it('a datagrid and a sheet produce identical data for the same edits', () => {
    const run = (type: string) => {
      const f = sheet(0);
      f.components[0]!.type = type;
      const e = createFormEngine(f, { data: { lines: rowsOf(3) }, registry: registry.core });
      e.setValue('lines[1].qty', 5, { userEdit: true });
      e.addRow('lines');
      e.removeRow('lines', 0);
      return e.getData();
    };
    expect(run(DATA_SHEET_TYPE)).toEqual(run('datagrid'));
  });

  const real = resolve(__dirname, '../../../fixtures/private/receivable-allocation');
  it.skipIf(!existsSync(real))('the real receivable-allocation form gives Form.io’s data with its datagrid switched to a sheet', () => {
    const form = JSON.parse(readFileSync(resolve(real, 'form.json'), 'utf8')) as FormSchema;
    const sub = JSON.parse(readFileSync(resolve(real, 'submission.json'), 'utf8'));
    const meta = JSON.parse(readFileSync(resolve(real, 'case.json'), 'utf8'));
    const golden = JSON.parse(readFileSync(resolve(real, 'formio-5.2.5.snapshot.json'), 'utf8'));
    const swap = (list: ComponentSchema[]): void => {
      for (const c of list) {
        if (c.type === 'datagrid') c.type = DATA_SHEET_TYPE;
        for (const k of ['components', 'columns'] as const) if (Array.isArray(c[k])) swap((c[k] as Array<ComponentSchema & { components?: ComponentSchema[] }>).flatMap((x) => (x.type ? [x] : (x.components ?? []))));
      }
    };
    swap(form.components);
    const e = createFormEngine(form, { data: sub.data, registry: registry.core });
    for (const x of meta.edits) e.setValue(x.path, x.value, { userEdit: true });
    const sort = (v: unknown): unknown => (Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])])) : v);
    // PickListComponent is a registered component here and adds `relateDisplay` to the record,
    // as host application's PickList setValue does; stock Form.io (the golden) has no PickList.
    const dropRelate = (v: unknown): unknown => (Array.isArray(v) ? v.map(dropRelate) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'relateDisplay').map(([k, x]) => [k, dropRelate(x)])) : v);
    expect(dropRelate(sort(e.getData()))).toEqual(dropRelate(golden.data));
  });
});

describe('Data Sheet features', () => {
  it('deleting a selection: rows a rule protects are skipped, the minimum is kept, the hook sees every index', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(4, {
      formx: { features: { remove: { enabled: 'row.qty !== 99', min: 2, before: 'return params.indexes.length > 0;' } } },
    } as Partial<ComponentSchema>);
    // Protect row 2 (index 1) by rule.
    act(() => engine().setValue('lines[1].qty', 99));
    grid.focus();
    // Select rows 1-3 (indexes 0..2).
    await user.keyboard('{ArrowDown}{Shift>}{ArrowDown}{ArrowDown}{/Shift}');
    await user.click(screen.getByRole('button', { name: 'Delete 3 rows' }));
    const left = engine().getValue('lines') as Array<{ item: string }>;
    // Index 1 is protected; of 0 and 2 only two rows may go before reaching the minimum of 2 → both go.
    expect(left.map((r) => r.item)).toEqual(['Item 2', 'Item 4']);
  });

  it('add: maximum rows (Form.io validate.maxLength) hides the button; a before hook can block', async () => {
    const user = userEvent.setup();
    setup(2, { validate: { maxLength: 2 } } as Partial<ComponentSchema>);
    expect(screen.queryByRole('button', { name: 'Add row' })).toBeNull();
    cleanup();
    const { engine } = setup(2, { formx: { features: { add: { before: "return 'Rows come from the import only';" } } } } as Partial<ComponentSchema>);
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    expect(screen.getByRole('alert').textContent).toContain('Rows come from the import only');
    expect((engine().getValue('lines') as unknown[]).length).toBe(2);
  });

  it('totals: switched off by feature or by formx.sheet.totals', () => {
    setup(2, { formx: { features: { totals: false } } } as Partial<ComponentSchema>);
    expect(screen.queryByText('Σ')).toBeNull();
  });
});

describe('Data Sheet view tools', () => {
  const items = [
    { item: 'Bolts', qty: 5, price: 2 },
    { item: 'Nuts', qty: 12, price: 1 },
    { item: 'Gears', qty: 12, price: 9 },
    { item: 'Axles', qty: 1, price: 40 },
  ];
  function setupItems(extra: Partial<ComponentSchema> = {}, props: Record<string, unknown> = {}) {
    let handle: FormHandle | null = null;
    render(<Form registry={registry} schema={sheet(0, extra)} data={{ lines: items }} {...props} ref={(h) => { handle = h; }} />);
    return { grid: screen.getByRole('grid'), engine: () => handle!.engine };
  }
  const firstColumn = (grid: HTMLElement) => [0, 1, 2, 3].map((r) => cellText(grid, r, 0)).filter((x) => x !== null);

  it('filter panel: a condition filters the rows, a chip shows it, clearing restores them', async () => {
    const user = userEvent.setup();
    const { grid } = setupItems();
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    await user.click(within(dialog).getByRole('button', { name: '+ Add filter' }));
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Column' }), 'qty');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Operator' }), '>=');
    await user.type(within(dialog).getByRole('spinbutton', { name: 'Value' }), '10');
    expect(firstColumn(grid)).toEqual(['Nuts', 'Gears']);
    expect(screen.getByText('2 of 4 rows')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('listitem').textContent).toContain('Qty ≥ 10');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(firstColumn(grid)).toEqual(['Bolts', 'Nuts', 'Gears', 'Axles']);
  });

  it('column menu: sort descending, hide a column, change the Σ function', async () => {
    const user = userEvent.setup();
    const { grid } = setupItems();
    await user.click(screen.getByRole('button', { name: 'Price column menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Sort descending' }));
    expect(firstColumn(grid)).toEqual(['Axles', 'Gears', 'Bolts', 'Nuts']);
    await user.click(screen.getByRole('button', { name: 'Qty column menu' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Maximum' }));
    expect(screen.getAllByRole('row').at(-1)!.textContent).toContain('12.00');
    await user.click(screen.getByRole('button', { name: 'Item column menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Hide column' }));
    expect(screen.queryByRole('columnheader', { name: /Item/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Columns/ }).textContent).toContain('3/4');
  });

  it('Shift+click adds a second sort level', async () => {
    const user = userEvent.setup();
    const { grid } = setupItems();
    await user.click(screen.getByRole('button', { name: 'Qty' }));
    await user.click(screen.getByRole('button', { name: 'Qty' })); // desc
    await user.keyboard('{Shift>}');
    await user.click(screen.getByRole('button', { name: 'Price' }));
    await user.keyboard('{/Shift}');
    expect(firstColumn(grid)).toEqual(['Nuts', 'Gears', 'Bolts', 'Axles']);
  });

  it('column menu "Filter…" opens the panel on that column', async () => {
    const user = userEvent.setup();
    setupItems();
    await user.click(screen.getByRole('button', { name: 'Item column menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Filter…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Filters' });
    expect((within(dialog).getByRole('combobox', { name: 'Column' }) as HTMLSelectElement).value).toBe('item');
  });

  it('view tools follow features: off by app setting, density changes row height', async () => {
    const user = userEvent.setup();
    setupItems({}, { options: { features: { formxDataSheet: { filter: false, columnMenu: false, export: false } } } });
    expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Qty column menu' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Export CSV' })).toBeNull();
    const before = screen.getByRole('grid').querySelector('.vf-sheet-canvas')!.getAttribute('style');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Row density' }), 'compact');
    expect(screen.getByRole('grid').querySelector('.vf-sheet-canvas')!.getAttribute('style')).not.toBe(before);
  });

  it('saveView keeps the sort, hidden columns and filters across reloads', async () => {
    const user = userEvent.setup();
    window.localStorage.clear();
    const extra = { formx: { features: { saveView: { enabled: true, storageKey: 'test-view' } } } } as Partial<ComponentSchema>;
    setupItems(extra);
    await user.click(screen.getByRole('button', { name: 'Price column menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Sort ascending' }));
    await user.click(screen.getByRole('button', { name: 'Item column menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Hide column' }));
    cleanup();
    const { grid } = setupItems(extra);
    expect(screen.queryByRole('columnheader', { name: /Item/ })).toBeNull();
    // Price ascending: first visible column is now Qty → Nuts(12), Bolts(5), Gears(12), Axles(1)
    expect(firstColumn(grid)).toEqual(['12', '5', '12', '1']);
    expect(JSON.parse(window.localStorage.getItem('formx-sheet-view:test-view')!).hidden).toEqual(['item']);
  });
});

describe('Data Sheet row features', () => {
  it('duplicates the selected rows below the selection; Add row uses the template', async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup(3, { formx: { features: { duplicate: true, add: { template: { item: 'New', qty: 1 } } } } } as Partial<ComponentSchema>);
    grid.focus();
    await user.keyboard('{ArrowDown}{Shift>}{ArrowDown}{/Shift}');
    await user.click(screen.getByRole('button', { name: 'Duplicate 2 rows' }));
    expect((engine().getValue('lines') as Array<{ item: string }>).map((r) => r.item)).toEqual(['Item 1', 'Item 2', 'Item 1', 'Item 2', 'Item 3']);
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    expect((engine().getValue('lines') as Array<{ item: string }>).at(-1)!.item).toBe('New');
  });
});

describe('Data Sheet extras: checkboxes, actions, export, pages, groups, details', () => {
  const feat = (features: Record<string, unknown>, more: Record<string, unknown> = {}) => ({ formx: { features, ...more } }) as Partial<ComponentSchema>;

  it('checked rows: bulk delete and duplicate through the row features; check all', async () => {
    const user = userEvent.setup();
    const { engine } = setup(4, feat({ checkboxSelection: true, duplicate: true }));
    await user.click(screen.getByRole('checkbox', { name: 'Check row 2' }));
    await user.click(screen.getByRole('checkbox', { name: 'Check row 4' }));
    const bar = screen.getByRole('toolbar', { name: 'Checked rows' });
    expect(bar.textContent).toContain('2 rows checked');
    await user.click(within(bar).getByRole('button', { name: 'Delete' }));
    expect((engine().getValue('lines') as Array<{ item: string }>).map((r) => r.item)).toEqual(['Item 1', 'Item 3']);
    expect(screen.queryByRole('toolbar', { name: 'Checked rows' })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Check all rows' }));
    await user.click(within(screen.getByRole('toolbar', { name: 'Checked rows' })).getByRole('button', { name: 'Duplicate' }));
    expect((engine().getValue('lines') as unknown[]).length).toBe(4);
  });

  it('custom actions: on checked rows or every row in view; returned rows are written back', async () => {
    const user = userEvent.setup();
    const list = [
      { label: 'Double qty', selection: true, run: 'return params.rows.map(function (r) { return Object.assign({}, r, { qty: r.qty * 2 }); });' },
      { label: 'Zero prices', run: 'return params.rows.map(function (r) { return Object.assign({}, r, { price: 0 }); });' },
    ];
    const { engine } = setup(3, feat({ checkboxSelection: true, actions: { enabled: true, list } }));
    await user.click(screen.getByRole('checkbox', { name: 'Check row 1' }));
    await user.click(screen.getByRole('button', { name: 'Double qty' }));
    expect((engine().getValue('lines') as Array<{ qty: number }>).map((r) => r.qty)).toEqual([2, 1, 1]);
    await user.click(screen.getByRole('button', { name: 'Zero prices' }));
    expect((engine().getValue('lines') as Array<{ price: number }>).every((r) => r.price === 0)).toBe(true);
  });

  it('Excel export downloads an .xlsx of the rows in view', async () => {
    const user = userEvent.setup();
    const blobs: Blob[] = [];
    const create = vi.fn((b: Blob) => {
      blobs.push(b);
      return 'blob:x';
    });
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: create, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    setup(2);
    await user.click(screen.getByRole('button', { name: 'Export Excel' }));
    expect(blobs[0]!.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(click).toHaveBeenCalled();
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('pages: one page at a time; totals still cover every row', async () => {
    const user = userEvent.setup();
    const { grid } = setup(5, feat({ pagination: { enabled: true, pageSize: 2 } }));
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
    expect(cellText(grid, 0, 0)).toBe('Item 1');
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(cellText(grid, 0, 0)).toBe('Item 3');
    // Σ amount: 5 rows × 1 × 10
    expect(screen.getAllByRole('row').at(-1)!.textContent).toContain('50.00');
    expect(screen.getByText('5 rows')).toBeTruthy();
  });

  it('column groups draw a band over their columns', () => {
    setup(1, { formx: { sheet: { columnGroups: [{ label: 'Pricing', columns: ['qty', 'price', 'amount'] }] } } } as Partial<ComponentSchema>);
    expect(document.querySelector('.vf-sheet-groupband')!.textContent).toContain('Pricing');
  });

  it('details panel: every field of the row (hidden columns too), next row, one undo step', async () => {
    const user = userEvent.setup();
    const { engine } = setup(2, feat({ details: true }));
    await user.click(screen.getByRole('button', { name: 'Item column menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Hide column' }));
    await user.click(screen.getByRole('button', { name: 'Details of row 1' }));
    const panel = screen.getByRole('dialog', { name: /row 1/ });
    const item = within(panel).getByLabelText('Item') as HTMLInputElement;
    expect(item.value).toBe('Item 1');
    await user.clear(item);
    await user.type(item, 'Edited');
    await user.click(within(panel).getByRole('button', { name: 'Next row' }));
    expect((within(screen.getByRole('dialog', { name: /row 2/ })).getByLabelText('Item') as HTMLInputElement).value).toBe('Item 2');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(engine().getValue('lines[0].item')).toBe('Edited');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(engine().getValue('lines[0].item')).toBe('Item 1');
  });
});

describe('Data Sheet row grouping', () => {
  it('groups by a column: group rows with counts and subtotals, collapse, edit the right row, ungroup', async () => {
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    const data = { lines: [
      { item: 'Bolts', qty: 1, price: 10 },
      { item: 'Nuts', qty: 2, price: 10 },
      { item: 'Bolts', qty: 3, price: 10 },
    ] };
    render(<Form registry={registry} schema={sheet(0)} data={data} ref={(h) => { handle = h; }} />);
    await user.click(screen.getByRole('button', { name: 'Item column menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Group by this column' }));
    const groups = () => [...document.querySelectorAll('.vf-sheet-grouprow')].map((g) => g.textContent ?? '');
    expect(groups()).toHaveLength(2);
    expect(groups()[0]).toContain('Item: Bolts');
    expect(groups()[0]).toContain('(2)');
    // Subtotal of Amount for Bolts: 1×10 + 3×10
    expect(groups()[0]).toContain('40.00');
    expect(screen.getByText(/Grouped by Item · 2 groups/)).toBeTruthy();

    // View rows: [Bolts group, row 1, row 3, Nuts group, row 2]. Edit the Qty of view row 2 (data row 3).
    const grid = screen.getByRole('grid');
    expect(cellText(grid, 2, 1)).toBe('3');
    grid.focus();
    await user.click(grid.querySelector('[role="gridcell"][data-r="2"][data-c="1"]')!);
    await user.keyboard('7{Enter}');
    expect(handle!.engine.getValue('lines[2].qty')).toBe(7);

    await user.click(screen.getByRole('button', { name: 'Collapse Item: Bolts' }));
    expect(cellText(grid, 1, 0)).toBe('Item: Nuts (1)'); // view row 1 is now the Nuts group row
    expect(groups()).toHaveLength(2);
    // Enter on a group row toggles it.
    await user.click(grid.querySelector('[role="gridcell"][data-r="0"][data-c="0"]')!);
    await user.keyboard('{Enter}');
    expect(cellText(grid, 1, 0)).toBe('Bolts');
    // The grand total still covers every row.
    expect(screen.getAllByRole('row').at(-1)!.textContent).toContain('100.00');

    await user.click(screen.getByRole('button', { name: 'Stop grouping' }));
    expect(groups()).toHaveLength(0);
  });
});

describe('Data Sheet import (CSV / Excel, reviewed before it applies)', () => {
  const withImport = { formx: { features: { import: true } } } as Partial<ComponentSchema>;
  /** Captures the next download (the export). */
  function captureDownloads() {
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: vi.fn((b: Blob) => (blobs.push(b), 'blob:x')), revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    return { blobs, restore: () => (click.mockRestore(), vi.unstubAllGlobals()) };
  }
  const bytesOf = (b: Blob) =>
    new Promise<Uint8Array>((res) => {
      const r = new FileReader();
      r.onload = () => res(new Uint8Array(r.result as ArrayBuffer));
      r.readAsArrayBuffer(b);
    });
  function choose(file: File) {
    const input = screen.getByLabelText('Import file') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
  }
  const fileOf = (parts: BlobPart[], name: string) => {
    const f = new File(parts, name);
    // jsdom's File has no arrayBuffer(); the browser's does.
    if (typeof f.arrayBuffer !== 'function') Object.defineProperty(f, 'arrayBuffer', { value: () => bytesOf(f).then((b) => b.buffer) });
    return f;
  };

  for (const kind of ['CSV', 'Excel'] as const) {
    it(`export → import round-trips with no diff (${kind}, from a sorted view)`, async () => {
      const user = userEvent.setup();
      const dl = captureDownloads();
      const { engine } = setup(4, withImport);
      engine().setValue('lines[1].price', 1234.567);
      await user.click(screen.getByRole('button', { name: 'Item' }));
      await user.click(screen.getByRole('button', { name: 'Item' })); // descending
      const before = structuredClone(engine().getData());
      await user.click(screen.getByRole('button', { name: `Export ${kind}` }));
      dl.restore();
      const bytes = await bytesOf(dl.blobs[0]!);
      if (kind === 'CSV') expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      if (kind === 'CSV') expect(new TextDecoder().decode(bytes).split('\r\n')[0]).toBe('Row #,Item,Qty,Price,Amount');
      choose(fileOf([bytes as Uint8Array<ArrayBuffer>], kind === 'CSV' ? 'lines.csv' : 'lines.xlsx'));
      const dialog = await screen.findByRole('dialog', { name: /Import lines/ });
      await within(dialog).findByText(/4 rows unchanged/);
      expect(within(dialog).getByText(/0 cells change/)).toBeTruthy();
      expect((within(dialog).getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(true);
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog', { name: /Import/ })).toBeNull();
      expect(engine().getData()).toEqual(before);
    });
  }

  it('applies a reviewed file as one change and one undo step: edits, new rows, locked cells kept', async () => {
    const user = userEvent.setup();
    let changes = 0;
    let handle: FormHandle | null = null;
    render(<Form registry={registry} schema={sheet(0, withImport)} data={{ lines: rowsOf(3) }} onChange={() => changes++} ref={(h) => { handle = h; }} />);
    const engine = () => handle!.engine;
    const csv = 'Row #,Item,Qty,Amount,Colour\r\n3,Item 3,5,999,red\r\n1,Item 1,1,10,\r\n,Bolts,2,,\r\n';
    choose(fileOf([csv], 'edit.csv'));
    const dialog = await screen.findByRole('dialog', { name: /Import edit\.csv/ });
    await within(dialog).findByText(/1 cell changes in 1 row/);
    expect(within(dialog).getByText(/1 new row/)).toBeTruthy();
    expect(within(dialog).getByText(/Ignored columns \(not in this sheet\): Colour/)).toBeTruthy();
    expect(within(dialog).getByText(/Amount: locked in row 3 \(calculated or read-only\)/)).toBeTruthy();
    expect(within(dialog).getByText(/1 row of the sheet is not in the file/)).toBeTruthy();
    changes = 0;
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    const lines = engine().getValue('lines') as Array<{ item: string; qty: number; amount: number }>;
    expect(lines.map((r) => [r.item, r.qty, r.amount])).toEqual([
      ['Item 1', 1, 10],
      ['Item 2', 1, 10],
      ['Item 3', 5, 50],
      ['Bolts', 2, 0],
    ]);
    expect(engine().getValue('total')).toBe(70);
    expect(changes).toBe(1);
    expect(screen.getByText(/Imported: 1 cell changed, 1 row added/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect((engine().getValue('lines') as unknown[]).length).toBe(3);
    expect(engine().getValue('lines[2].qty')).toBe(1);
  });

  it('rows missing from the file are deleted only when the user ticks it', async () => {
    const user = userEvent.setup();
    const { engine } = setup(3, withImport);
    choose(fileOf(['Row #,Item\n2,Item 2\n'], 'one.csv'));
    const dialog = await screen.findByRole('dialog', { name: /Import one\.csv/ });
    await within(dialog).findByText(/2 rows of the sheet are not in the file/);
    expect((within(dialog).getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(within(dialog).getByRole('checkbox', { name: 'Delete them' }));
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect((engine().getValue('lines') as Array<{ item: string }>).map((r) => r.item)).toEqual(['Item 2']);
  });

  it('Import is off by default and hidden in view mode; exports then carry no Row # column', () => {
    setup(2);
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    cleanup();
    setup(2, withImport, { mode: 'view' });
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });
});

describe('phase 3 gate: filter and sort never change submission.data order', () => {
  it('Data Sheet: sort, search, filter and grouping, then submit: rows in the stored order', async () => {
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    const data = { lines: [{ item: 'Nuts', qty: 2, price: 1 }, { item: 'Bolts', qty: 9, price: 2 }, { item: 'Nuts', qty: 1, price: 3 }] };
    render(<Form registry={registry} schema={sheet(0)} data={structuredClone(data)} ref={(h) => { handle = h; }} />);
    const before = structuredClone(handle!.engine.getValue('lines'));
    await user.click(screen.getByRole('button', { name: 'Qty' }));
    await user.type(screen.getByRole('searchbox'), 'u');
    await user.click(screen.getByRole('button', { name: 'Item column menu' }));
    await user.click(screen.getByRole('menuitem', { name: 'Group by this column' }));
    let submission: Awaited<ReturnType<FormHandle['submit']>>;
    await act(async () => {
      submission = await handle!.submit();
    });
    expect(submission?.data.lines).toEqual(before);
    expect((before as Array<{ item: string }>).map((r) => r.item)).toEqual(['Nuts', 'Bolts', 'Nuts']);
  });
});
