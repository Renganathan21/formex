import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { Form, type FormHandle } from '../src/index.js';

afterEach(cleanup);

/** One question in a list: the question text, then an answer whose kind comes from the data. */
const questionItem = [
  { type: 'htmlelement', key: 'q', input: false, tag: 'span', content: '{{ row.question }}', label: 'Question' },
  { type: 'dynamicField', key: 'answer', label: 'Answer', input: true, validate: { required: true }, formx: { dynamic: { type: '{{ row.answerType }}', options: '{{ row.options }}' } } },
];

const schema = {
  components: [
    {
      type: 'datagrid',
      key: 'applicants',
      label: 'Applicants',
      input: true,
      components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        // Two columns that each hold a list of questions.
        { type: 'formxList', key: 'kyc', label: 'KYC', input: true, formx: { list: { summary: '{{ (row.kyc || []).filter(function (a) { return a.answer !== null && a.answer !== undefined && a.answer !== ""; }).length }} of {{ (row.kyc || []).length }} answered' } }, components: questionItem },
        { type: 'formxList', key: 'health', label: 'Health', input: true, components: questionItem },
        // Shown under the row: a nested table.
        {
          type: 'datagrid',
          key: 'documents',
          label: 'Documents',
          input: true,
          formx: { detail: true },
          components: [
            { type: 'textfield', key: 'title', label: 'Title', input: true },
            { type: 'dynamicField', key: 'status', label: 'Status', input: true, formx: { dynamic: { type: 'select', options: 'Pending, Verified, Rejected' } } },
          ],
        },
      ],
    },
  ],
} as unknown as FormSchema;

const data = {
  applicants: [
    {
      name: 'Aisha',
      kyc: [
        { question: 'Nationality', answerType: 'select', options: ['UAE', 'India', 'UK'], answer: 'India' },
        { question: 'Are you a PEP?', answerType: 'yesno', answer: null },
        { question: 'Annual income', answerType: 'number', answer: null },
      ],
      health: [{ question: 'Smoker?', answerType: 'boolean', answer: false }],
      documents: [{ title: 'Passport', status: 'Verified' }],
    },
  ],
};

async function renderTable() {
  let handle: FormHandle | null = null;
  const utils = render(<Form schema={schema} data={data} ref={(h) => { handle = h; }} />);
  await screen.findByRole('textbox', { name: /Name/ });
  return { ...utils, handle: () => handle! };
}

describe('tables: list cells, dynamic fields, row details', () => {
  it('a list column shows a one-line summary; any number of columns can be lists', async () => {
    await renderTable();
    expect(screen.getByRole('button', { name: 'KYC: 1 of 3 answered' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Health: 1 item' })).toBeTruthy();
  });

  it('the list opens in a popover; each answer takes the type the data asks for', async () => {
    const { handle } = await renderTable();
    fireEvent.click(screen.getByRole('button', { name: /^KYC:/ }));
    const pop = await screen.findByRole('dialog', { name: 'KYC' });
    expect(within(pop).getByText('Are you a PEP?')).toBeTruthy();
    // select with the options from the data, yes/no radios, a number input
    expect((within(pop).getAllByRole('combobox')[0] as HTMLSelectElement).selectedOptions[0]!.textContent).toBe('India');
    fireEvent.click(within(within(pop).getByRole('radiogroup')).getByLabelText('Yes'));
    fireEvent.change(within(pop).getByRole('spinbutton'), { target: { value: '250000' } });
    expect(handle().engine.getData().applicants).toMatchObject([{ kyc: [{ answer: 'India' }, { answer: true }, { answer: 250000 }] }]);
    expect(screen.getByRole('button', { name: 'KYC: 3 of 3 answered' })).toBeTruthy();
    // false is an answer (yes/no), not an empty value
    fireEvent.click(screen.getByRole('button', { name: /^Health:/ }));
    const health = await screen.findByRole('dialog', { name: 'Health' });
    expect((within(health).getByLabelText('No') as HTMLInputElement).checked).toBe(true);
  });

  it('required answers inside a list count as problems on the summary after submit', async () => {
    const { handle } = await renderTable();
    await act(async () => {
      handle().engine.validate({ all: true });
    });
    expect(screen.getByRole('button', { name: /^KYC:/ }).textContent).toContain('2 to fill');
  });

  it('row details hold a nested table, open per row or all at once', async () => {
    await renderTable();
    expect(screen.queryByText('Documents')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show details of row 1' }));
    expect(screen.getByText('Documents')).toBeTruthy();
    expect((screen.getByDisplayValue('Passport') as HTMLInputElement).value).toBe('Passport');
    fireEvent.click(screen.getByRole('button', { name: 'Hide details of row 1' }));
    expect(screen.queryByText('Documents')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Expand all rows' }));
    expect(screen.getByText('Documents')).toBeTruthy();
  });
});
