import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry, Form, NavigateContext, preloadComponents, type FormHandle } from '@formx/forms-react';
import { pagesComponents } from '../src/index.js';

const registry = createReactRegistry();
registry.register([...builtInComponents, ...pagesComponents]);
beforeAll(() => preloadComponents(registry));
afterEach(cleanup);

const plans = [
  { planVal: 'Gold', insurer: 'Aster General', short: 'AG', totalPremium: 1900, grossPremium: 1810, vat: 'VAT 5%', csr: 97.5, cover_details_1: [{ coverType: 'Own damage', name: 'Agency repair', coverValue: 'Covered' }, { coverType: 'Add-ons', name: 'Rent-a-car', coverValue: 'Not covered' }] },
  { planVal: 'Silver', insurer: 'Bluebay Insurance', short: 'BB', totalPremium: 1500, grossPremium: 1430, vat: 'VAT 5%', csr: 94.1, cover_details_1: [{ coverType: 'Own damage', name: 'Agency repair', coverValue: 'Not covered' }, { coverType: 'Add-ons', name: 'Rent-a-car', coverValue: 'Up to 7 days' }] },
  { planVal: 'Bronze', insurer: 'Cedar Insurance', short: 'CI', totalPremium: 1200, grossPremium: 1140, vat: 'VAT 5%', csr: 92.0, cover_details_1: [{ coverType: 'Own damage', name: 'Agency repair', coverValue: 'Covered' }, { coverType: 'Add-ons', name: 'Rent-a-car', coverValue: 'Not covered' }] },
];

describe('choice cards', () => {
  it('stores the chosen value like a radio, moves with the arrow keys, and drives conditions', async () => {
    let handle: FormHandle | null = null;
    render(
      <Form
        schema={{
          components: [
            { type: 'formxChoiceCards', key: 'product', label: 'Cover', input: true, defaultValue: 'car', values: [{ label: 'Car', value: 'car', icon: 'car' }, { label: 'Health', value: 'health', icon: 'health', description: 'Family' }] },
            { type: 'textfield', key: 'carMake', label: 'Make', input: true, conditional: { show: true, when: 'product', eq: 'car' } },
          ],
        } as FormSchema}
        registry={registry}
        ref={(h) => { handle = h; }}
      />,
    );
    expect(screen.getByRole('radio', { name: /Car/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('Make')).toBeTruthy();
    await act(async () => fireEvent.keyDown(screen.getByRole('radio', { name: /Car/ }), { key: 'ArrowRight' }));
    expect(handle!.engine.getValue('product')).toBe('health');
    expect(screen.queryByLabelText('Make')).toBeNull();
  });
});


/** A quote page made only of generic blocks: list of cards, selection, selection bar, compare. */
const quotePage = (extra: object[] = []): FormSchema =>
  ({
    components: [
      {
        type: 'formxRepeater',
        key: 'offers',
        input: false,
        formx: {
          list: {
            items: '{{ page.offers }}',
            key: 'planVal',
            layout: 'grid',
            selection: { path: 'page.compare' },
            search: { fields: 'planVal, insurer', placeholder: 'Search plans' },
            sorts: [{ label: 'Price: low to high', by: 'totalPremium', dir: 'asc' }],
            filters: [{ label: 'Agency repair', if: "{{ item.cover_details_1.some(function (c) { return c.name === 'Agency repair' && c.coverValue === 'Covered'; }) }}" }],
            loading: '{{ page.loading }}',
          },
        },
        components: [
          {
            type: 'formxCard',
            key: 'offer',
            input: false,
            formx: {
              card: { title: '{{ item.planVal }}', subtitle: '{{ item.insurer }}', selected: '{{ selected }}', onClick: [{ type: 'toggle', path: 'page.compare', value: '{{ item.planVal }}', max: 2 }] },
            },
            components: [
              { type: 'formxStat', key: 'price', input: false, formx: { stat: { label: 'Total', value: '{{ item.totalPremium }}', format: 'currency', currency: 'AED' } } },
              { type: 'formxBadge', key: 'top', input: false, formx: { badge: { text: 'Top claims', tone: 'success' }, showIf: '{{ item.csr > 95 }}' } },
            ],
          },
        ],
      },
      {
        type: 'formxSelectionBar',
        key: 'bar',
        input: false,
        formx: { selection: { path: 'page.compare', text: '{{ page.compare.length }} selected' } },
        components: [],
      },
      ...extra,
    ],
  }) as unknown as FormSchema;

async function renderPage(schema: FormSchema, navigate?: (url: string) => void) {
  let handle: FormHandle | null = null;
  const utils = render(
    <NavigateContext.Provider value={navigate}>
      <Form schema={schema} registry={registry} ref={(h) => { handle = h; }} />
    </NavigateContext.Provider>,
  );
  await act(async () => undefined);
  return { ...utils, handle: () => handle! };
}
const names = (c: HTMLElement) => [...c.querySelectorAll('.vp-surface-title')].map((n) => n.textContent);

describe('page blocks: a list of cards from data', () => {
  it('repeats the cards per item with item templates, shows placeholders while loading, and search / filter / sort', async () => {
    const { container, handle } = await renderPage(quotePage());
    await act(async () => handle().engine.setValue('$page.loading', true));
    expect(container.querySelectorAll('.vp-skeleton').length).toBe(3);
    await act(async () => handle().engine.batch(() => {
      handle().engine.setValue('$page.offers', plans);
      handle().engine.setValue('$page.loading', false);
    }));
    expect(names(container)).toEqual(['Gold', 'Silver', 'Bronze']);
    expect([...container.querySelectorAll('.vp-stat-value')].map((n) => n.textContent)).toEqual(['AED 1,900', 'AED 1,500', 'AED 1,200']);
    // A block's "Show only if" reads the item.
    expect(container.querySelectorAll('.vp-badge').length).toBe(1);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search plans' }), { target: { value: 'bluebay' } });
    expect(names(container)).toEqual(['Silver']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search plans' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agency repair' }));
    expect(names(container)).toEqual(['Gold', 'Bronze']);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '0' } });
    expect(names(container)).toEqual(['Bronze', 'Gold']);
  });

  it('cards select into screen state (at most 2), show as selected, and the selection bar counts and clears', async () => {
    const { container, handle } = await renderPage(quotePage());
    await act(async () => handle().engine.setValue('$page.offers', plans));
    const card = (n: string) => screen.getAllByRole('button').find((b) => b.classList.contains('vp-surface') && b.textContent?.includes(n))!;
    await act(async () => fireEvent.click(card('Gold')));
    await act(async () => fireEvent.click(card('Bronze')));
    await act(async () => fireEvent.click(card('Silver')));
    expect(handle().engine.getData().$page).toMatchObject({ compare: ['Gold', 'Bronze'] });
    expect(card('Gold').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelectorAll('.vp-surface-selected').length).toBe(2);
    expect(screen.getByRole('region', { name: 'Selection' }).textContent).toContain('2 selected');
    expect(handle().engine.submit().submission.data).not.toHaveProperty('$page');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Clear' })));
    expect(screen.queryByRole('region', { name: 'Selection' })).toBeNull();
  });
});

describe('page blocks: compare', () => {
  const compare = {
    type: 'formxCompare',
    key: 'cmp',
    input: false,
    formx: {
      compare: {
        items: '{{ page.offers }}',
        key: 'planVal',
        only: '{{ page.compare }}',
        heading: '{{ item.planVal }}',
        subheading: '{{ item.insurer }}',
        rows: [{ group: 'Price', label: 'Total', value: '{{ item.totalPremium }}', format: 'currency', currency: 'AED', best: 'min' }],
        fromList: { list: 'cover_details_1', label: 'name', value: 'coverValue', group: 'coverType' },
        pick: { label: 'Choose', steps: [{ type: 'set', path: 'plan', value: '{{ item.planVal }}' }, { type: 'navigate', url: '/buy/{{ item.planVal }}', target: 'route' }] },
      },
    },
  };

  it('puts the selected items side by side, marks the best value, hides equal rows on request, and a column button runs steps with its item', async () => {
    const navigate = vi.fn();
    const { container, handle } = await renderPage({ components: [compare] } as unknown as FormSchema, navigate);
    await act(async () => handle().engine.batch(() => {
      handle().engine.setValue('$page.offers', plans);
      handle().engine.setValue('$page.compare', ['Gold', 'Bronze']);
    }));
    const table = screen.getByRole('table');
    expect([...table.querySelectorAll('.vp-cmp-name')].map((n) => n.textContent)).toEqual(['Gold', 'Bronze']);
    expect(within(table).getByText('AED 1,200').closest('td')!.classList.contains('vp-cmp-best')).toBe(true);
    expect(within(table).getAllByRole('row').map((r) => r.querySelector('th')?.textContent)).toEqual(['', 'Price', 'Total', 'Own damage', 'Agency repair', 'Add-ons', 'Rent-a-car']);
    // Gold and Bronze cover the same: only the price differs.
    fireEvent.click(screen.getByRole('switch', { name: 'Only differences' }));
    expect(within(table).getAllByRole('row').map((r) => r.querySelector('th')?.textContent)).toEqual(['', 'Price', 'Total']);
    await act(async () => fireEvent.click(within(table).getAllByRole('button', { name: 'Choose' })[1]!));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/buy/Bronze', { reason: 'action' }));
    expect(handle().engine.getValue('plan')).toBe('Bronze');
    expect(container.querySelector('.vp-cmp')).toBeTruthy();
  });
});

describe('page blocks: status and progress', () => {
  const statusPage = {
    components: [
      {
        type: 'formxStatusView',
        key: 'payment',
        input: false,
        formx: {
          status: {
            value: '{{ page.payment.status }}',
            states: [
              { match: 'paid, success', tone: 'success', title: 'Payment received', message: 'AED {{ page.payment.amount }} paid.' },
              { match: 'pending', tone: 'info', busy: true, title: 'Confirming your payment' },
              { match: 'failed', tone: 'danger', title: 'Payment failed', message: 'Nothing was charged.' },
              { match: '', tone: 'neutral', title: 'Waiting' },
            ],
            details: [{ label: 'Reference', value: '{{ page.payment.ref }}' }],
          },
        },
        components: [{ type: 'button', key: 'retry', label: 'Try again', input: true, action: 'event', event: 'retry', customConditional: "show = page.payment && page.payment.status === 'failed'" }],
      },
      { type: 'formxSteps', key: 'kyc', input: false, formx: { steps: { steps: [{ key: 'sent', label: 'Sent' }, { key: 'review', label: 'In review' }, { key: 'done', label: 'Verified' }], current: '{{ page.kyc }}', failed: "{{ page.kycFailed }}" } } },
    ],
  } as unknown as FormSchema;

  it('one Status view covers every state of a payment (or any process), from the data', async () => {
    const { container, handle } = await renderPage(statusPage);
    expect(screen.getByRole('status').textContent).toContain('Waiting');
    await act(async () => handle().engine.setValue('$page.payment', { status: 'pending' }));
    expect(screen.getByRole('heading', { name: 'Confirming your payment' })).toBeTruthy();
    expect(container.querySelector('.vp-status2-busy')).toBeTruthy();
    await act(async () => handle().engine.setValue('$page.payment', { status: 'failed' }));
    expect(screen.getByRole('alert').textContent).toContain('Nothing was charged.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    await act(async () => handle().engine.setValue('$page.payment', { status: 'paid', amount: 1890, ref: 'PAY-77' }));
    expect(screen.getByRole('heading', { name: 'Payment received' })).toBeTruthy();
    expect(screen.getByText('AED 1890 paid.')).toBeTruthy();
    expect(screen.getByText('PAY-77')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('the progress tracker marks done, current and failed steps', async () => {
    const { container, handle } = await renderPage(statusPage);
    await act(async () => handle().engine.setValue('$page.kyc', 'review'));
    expect([...container.querySelectorAll('.vp-step')].map((s) => s.className.replace('vp-step vp-step-', ''))).toEqual(['done', 'current', 'todo']);
    await act(async () => handle().engine.setValue('$page.kycFailed', true));
    expect(container.querySelector('.vp-step-failed .vp-step-label')!.textContent).toBe('In review');
  });
});

describe('page blocks: layout', () => {
  it('Stack, Grid and Card hold any components; templates read data', async () => {
    const { container } = await renderPage({
      components: [
        {
          type: 'formxStack',
          key: 'hero',
          input: false,
          formx: { stack: { direction: 'row', gap: 'lg' } },
          components: [
            { type: 'formxText', key: 'h', input: false, formx: { text: { text: 'Hello {{ data.name }}', variant: 'title' } } },
            { type: 'textfield', key: 'name', label: 'Name', input: true, defaultValue: 'Ann' },
          ],
        },
        { type: 'formxGrid', key: 'g', input: false, formx: { grid: { min: 200 } }, components: [{ type: 'formxCard', key: 'c1', input: false, formx: { card: { title: 'One', variant: 'raised' } }, components: [] }] },
      ],
    } as unknown as FormSchema);
    expect(screen.getByRole('heading', { name: 'Hello Ann' })).toBeTruthy();
    expect(container.querySelector('.vp-stack.vp-row.vp-gap-lg')).toBeTruthy();
    expect(container.querySelector('.vp-grid .vp-surface-raised .vp-surface-title')!.textContent).toBe('One');
  });
});

describe('page blocks: tree grid', () => {
  const accounts = [
    { id: 'A', name: 'Assets', children: [{ id: 'A1', name: 'Cash', amount: 100 }, { id: 'A2', name: 'Bank', children: [{ id: 'A21', name: 'Current', amount: 250 }, { id: 'A22', name: 'Savings', amount: 650 }] }] },
    { id: 'L', name: 'Liabilities', children: [{ id: 'L1', name: 'Loan', amount: 400 }] },
  ];
  const treeSchema = {
    components: [
      {
        type: 'formxTreeGrid',
        key: 'accounts',
        label: 'Accounts',
        input: false,
        formx: {
          tree: {
            items: '{{ page.accounts }}',
            idKey: 'id',
            openLevels: 1,
            selection: { path: 'page.account' },
            columns: [
              { label: 'Account', value: 'name' },
              { label: 'Balance', value: 'amount', format: 'currency', currency: 'AED', align: 'end', rollup: 'sum' },
              { label: 'Note', value: "{{ item.amount > 500 ? 'Large' : '' }}" },
            ],
          },
        },
      },
    ],
  } as unknown as FormSchema;
  const rowNames = () => screen.getAllByRole('row').slice(1).map((r) => r.querySelector('[role=gridcell]')!.textContent);

  it('shows rows in rows, totals on parents, expands with clicks and keys, searches keeping parents, selects', async () => {
    const { handle } = await renderPage(treeSchema);
    await act(async () => handle().engine.setValue('$page.accounts', accounts));
    expect(rowNames()).toEqual(['Assets', 'Cash', 'Bank', 'Liabilities', 'Loan']);
    const assets = screen.getAllByRole('row')[1]!;
    expect(assets.getAttribute('aria-level')).toBe('1');
    expect(assets.textContent).toContain('AED 1,000');
    // Expand Bank with the arrow key, then move down to Current.
    const bank = screen.getAllByRole('row').find((r) => r.textContent?.startsWith('Bank'))!;
    await act(async () => fireEvent.keyDown(bank, { key: 'ArrowRight' }));
    expect(rowNames()).toEqual(['Assets', 'Cash', 'Bank', 'Current', 'Savings', 'Liabilities', 'Loan']);
    expect(screen.getAllByRole('row').find((r) => r.textContent?.startsWith('Savings'))!.textContent).toContain('Large');
    // Collapse Assets with its button.
    await act(async () => fireEvent.click(within(assets).getByRole('button', { name: 'Collapse' })));
    expect(rowNames()).toEqual(['Assets', 'Liabilities', 'Loan']);
    // Search keeps the parents of a match, open.
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Accounts' }), { target: { value: 'sav' } });
    expect(rowNames()).toEqual(['Assets', 'Bank', 'Savings']);
    // Clicking selects (into screen state).
    await act(async () => fireEvent.click(screen.getAllByRole('row').find((r) => r.textContent?.startsWith('Savings'))!));
    expect(handle().engine.getData().$page).toMatchObject({ account: 'A22' });
    expect(screen.getAllByRole('row').find((r) => r.textContent?.startsWith('Savings'))!.getAttribute('aria-selected')).toBe('true');
  });

  it('large trees draw only the rows in view', async () => {
    const big = Array.from({ length: 40 }, (_, g) => ({ id: `g${g}`, name: `Group ${g}`, children: Array.from({ length: 50 }, (_, i) => ({ id: `g${g}-${i}`, name: `Item ${g}.${i}`, amount: i })) }));
    const { handle } = await renderPage(treeSchema);
    await act(async () => handle().engine.setValue('$page.accounts', big));
    expect(screen.getByText('2040 rows shown')).toBeTruthy();
    expect(screen.getAllByRole('row').length).toBeLessThan(60);
  });
});
