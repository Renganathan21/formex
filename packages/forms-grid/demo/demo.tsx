import { createRoot } from 'react-dom/client';
import { builtInComponents, createReactRegistry, Form, FORMX_FORMS_CSS, type FormHandle } from '@formx/forms-react';
import { dataSheetComponent } from '@formx/forms-grid';
import type { FormSchema } from '@formx/forms-core';

/** Browser demo and perf probe for the Data Sheet: receivable-allocation-like rows. */
const registry = createReactRegistry();
registry.register([...builtInComponents, dataSheetComponent]);
const ROWS = Number(new URLSearchParams(location.search).get('rows') ?? 5000);

const form: FormSchema = {
  components: [
    { type: 'number', key: 'amountReceived', label: 'Amount Received', input: true, delimiter: true, decimalLimit: 2 },
    {
      type: 'formxDataSheet', key: 'alloc', label: 'Allocation Details', input: true,
      formx: { sheet: { height: 520, pinColumns: 1, columns: { roe: { total: false } } } },
      components: [
        { type: 'textfield', key: 'ref', label: 'Ref Number', input: true, disabled: true },
        { type: 'textfield', key: 'insured', label: 'Insured Name', input: true },
        { type: 'textfield', key: 'currency', label: 'Currency', input: true },
        { type: 'number', key: 'outstanding', label: 'Outstanding (Orig)', input: true, delimiter: true, decimalLimit: 2, requireDecimal: true, disabled: true },
        { type: 'number', key: 'allocatedOrig', label: 'Allocated (Orig)', input: true, delimiter: true, decimalLimit: 2, requireDecimal: true },
        // Final ROE is shared per currency + status: editing it copies the value to every row with the
        // same currency and the same status (case / spaces ignored), and their USD amounts recalculate.
        { type: 'number', key: 'roe', label: 'Final ROE', input: true, decimalLimit: 5, formx: { sync: { matchOn: ['currency', 'status'] } } },
        { type: 'number', key: 'allocatedUsd', label: 'Allocated (USD)', input: true, delimiter: true, decimalLimit: 2, requireDecimal: true, disabled: true,
          calculateValue: 'value = row.roe ? Number((row.allocatedOrig / row.roe).toFixed(2)) : 0;' },
        { type: 'number', key: 'balanceOrig', label: 'Balance (Orig)', input: true, delimiter: true, decimalLimit: 2, requireDecimal: true, disabled: true,
          calculateValue: 'value = (row.outstanding || 0) - (row.allocatedOrig || 0);' },
        { type: 'select', key: 'status', label: 'Status', input: true, dataSrc: 'values', data: { values: [{ label: 'Open', value: 'Open' }, { label: 'Transaction Assigned', value: 'Transaction Assigned' }] } },
        { type: 'checkbox', key: 'crf', label: 'CRF', input: true },
        { type: 'datetime', key: 'due', label: 'Due Date', input: true, format: 'dd-MM-yyyy', enableTime: false },
      ],
    },
    { type: 'number', key: 'amountAllocated', label: 'Amount Allocated (USD)', input: true, disabled: true, delimiter: true, decimalLimit: 2, redrawOn: 'data',
      calculateValue: 'value = _.round(_.sumBy(data.alloc || [], (r) => Number(r.allocatedUsd || 0)), 2);' },
    { type: 'number', key: 'balance', label: 'Balance (USD)', input: true, disabled: true, delimiter: true, decimalLimit: 2, redrawOn: 'data',
      calculateValue: 'value = _.round((data.amountReceived || 0) - (data.amountAllocated || 0), 2);' },
  ],
};

const rows = Array.from({ length: ROWS }, (_, i) => ({
  ref: `AR-${String(i + 1).padStart(6, '0')}`, insured: `Insured ${i + 1}`, currency: ['EUR', 'GBP', 'AED'][i % 3],
  outstanding: 1000 + (i % 97) * 13.5, allocatedOrig: 500 + (i % 13) * 7, roe: [0.92, 0.79, 3.6725][i % 3], status: i % 4 === 3 ? 'Transaction Assigned' : 'Open', crf: i % 5 === 0, due: '2026-03-01T00:00:00',
}));

const w = window as unknown as { __handle?: FormHandle; __t0: number; __ready?: number };
w.__t0 = performance.now();
createRoot(document.getElementById('root')!).render(
  <>
    <style>{FORMX_FORMS_CSS}</style>
    <Form registry={registry} schema={form} data={{ amountReceived: 5_000_000, alloc: rows }} ref={(h) => { w.__handle = h ?? undefined; }} onFormReady={() => { w.__ready = performance.now() - w.__t0; }} />
  </>,
);
