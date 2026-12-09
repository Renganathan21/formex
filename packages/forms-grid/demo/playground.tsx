import { createRoot } from 'react-dom/client';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { builtInComponents, createReactRegistry, defineComponent, Field, Form, useField, FORMX_FORMS_CSS, type ComponentRenderProps, type FormHandle } from '@formx/forms-react';
import { dataSheetComponent } from '@formx/forms-grid';
import { createFormEngine, type ComponentSchema, type FormSchema, type RenderMode } from '@formx/forms-core';

/**
 * Playground: every built-in component, the calculation patterns of the real claims and
 * receivable-allocation forms, a Data Sheet with N rows (?rows=, default 500), a classic
 * datagrid and an editgrid, plus a timing overlay. ?mode=create|edit|view.
 */

const params = new URLSearchParams(location.search);
const ROWS = Math.max(1, Number(params.get('rows') ?? 500));
const MODE = (params.get('mode') ?? 'edit') as RenderMode;

// ------------------------------------------------------------------ a demo PickList (the real one lives in the private preset)

const CURRENCIES = [
  { id: 'cur-eur', currencyName: 'EUR', conversionRateUsd: 0.92, relateDisplay: 'EUR' },
  { id: 'cur-gbp', currencyName: 'GBP', conversionRateUsd: 0.79, relateDisplay: 'GBP' },
  { id: 'cur-aed', currencyName: 'AED', conversionRateUsd: 3.6725, relateDisplay: 'AED' },
  { id: 'cur-inr', currencyName: 'INR', conversionRateUsd: 83.2, relateDisplay: 'INR' },
  { id: 'cur-usd', currencyName: 'USD', conversionRateUsd: 1, relateDisplay: 'USD' },
];

function DemoPickList({ node, state }: ComponentRenderProps) {
  const field = useField();
  const value = state.value as { id?: string } | null;
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy }) => (
        <select id={inputId} aria-describedby={describedBy} className="vf-input vf-select" disabled={state.disabled} value={value?.id ?? ''} onChange={(e) => field.setValue(CURRENCIES.find((c) => c.id === e.target.value) ?? null)}>
          <option value="">Pick a record…</option>
          {CURRENCIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.currencyName} — {c.conversionRateUsd}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

const registry = createReactRegistry();
registry.register([
  ...builtInComponents,
  dataSheetComponent,
  defineComponent({
    type: 'PickListComponent',
    schema: { input: true },
    emptyValue: () => null,
    normalize: (v) => (v && typeof v === 'object' ? { ...(v as object), relateDisplay: (v as { relateDisplay?: string; currencyName?: string }).relateDisplay ?? (v as { currencyName?: string }).currencyName } : v),
    render: DemoPickList,
    cell: { render: ({ value }) => <span>{(value as { relateDisplay?: string } | null)?.relateDisplay ?? ''}</span> },
  }),
]);

// ------------------------------------------------------------------ schema helpers

const num = (key: string, label: string, extra: Partial<ComponentSchema> = {}): ComponentSchema => ({ type: 'number', key, label, input: true, delimiter: true, decimalLimit: 2, requireDecimal: true, ...extra });
const cols = (...cells: ComponentSchema[][]): ComponentSchema => ({ type: 'columns', key: `cols_${Math.random().toString(36).slice(2, 7)}`, input: false, columns: cells.map((components) => ({ components, width: Math.floor(12 / cells.length), size: 'md' })) });
const disableWhen = (js: string, name = 'Disable'): ComponentSchema['logic'] => [{ name, trigger: { type: 'javascript', javascript: js }, actions: [{ name, type: 'property', property: { label: 'Disabled', type: 'boolean', value: 'disabled' }, state: true }] }];
const requiredWhen = (when: string, eq: string): ComponentSchema['logic'] => [{ name: 'Required', trigger: { type: 'simple', simple: { show: true, when, eq } }, actions: [{ name: 'Required', type: 'property', property: { label: 'Required', type: 'boolean', value: 'validate.required' }, state: true }] }];
const statusValues = (...v: string[]) => ({ values: v.map((x) => ({ label: x, value: x })) });

// ------------------------------------------------------------------ claims-like section

const claims: ComponentSchema = {
  type: 'panel', key: 'claimPanel', title: 'Claim Details (claims form patterns)', input: false, collapsible: true,
  logic: [{ name: 'Treaty title', trigger: { type: 'simple', simple: { show: true, when: 'placementType', eq: 'Treaty' } }, actions: [{ name: 'Title', type: 'property', property: { label: 'Title', type: 'string', value: 'title' }, text: 'Treaty Details (claims form patterns)' }] }],
  components: [
    cols(
      [{ type: 'radio', key: 'placementType', label: 'Placement Type', input: true, inline: true, values: [{ label: 'Facultative', value: 'Facultative' }, { label: 'Treaty', value: 'Treaty' }], defaultValue: 'Facultative' }],
      [{ type: 'textfield', key: 'insuredName', label: 'Insured Name', input: true, validate: { required: true },
        logic: [{ name: 'Label', trigger: { type: 'javascript', javascript: "result = data.placementType === 'Treaty';" }, actions: [{ name: 'Label', type: 'property', property: { label: 'Label', type: 'string', value: 'label' }, text: 'Treaty Name' }] }] }],
      [{ type: 'select', key: 'claimStatus', label: 'Claim Status', input: true, dataSrc: 'values', data: statusValues('Claim Registered', 'Claim Report Sent to RI', 'Debit note sent', 'Re-opened', 'Closed') }],
    ),
    cols(
      [{ type: 'PickListComponent', key: 'Currency_4', label: 'Claim Currency', input: true, validate: { required: true },
        logic: [{ name: 'ROE from currency', trigger: { type: 'event', event: 'change' }, actions: [{ name: 'Set ROE', type: 'customAction', customAction:
          'if (data.Currency_4) {\n  var roeEmpty = data.roe === undefined || data.roe === null || data.roe === "" || data.roe === 0;\n  if (roeEmpty || data._prevClaimCurrencyId !== data.Currency_4.id) data.roe = data.Currency_4.conversionRateUsd;\n  data._prevClaimCurrencyId = data.Currency_4.id;\n}' }] }] }],
      [num('roe', 'ROE', { disabled: true, decimalLimit: 5, delimiter: false, redrawOn: 'Currency_4', defaultValue: 0 })],
      [num('estimatedClaim100PerOrig', 'Estimated Claim 100% (Orig)')],
      [num('estimatedClaimPer', 'Estimated Claim 100% (USD)', { disabled: true, calculateValue: 'if (data.Currency_4 != undefined && data.roe) { value = data.estimatedClaim100PerOrig / data.roe; }' })],
    ),
    cols(
      [num('claimAmount100PerOrig', 'Claim Payment 100% (Orig)', { redrawOn: 'claimStatus', logic: disableWhen("result = data.claimStatus === 'Debit note sent';") })],
      [num('claimAmount100PerUsd', 'Claim Payment 100% (USD)', { disabled: true, calculateValue: 'if (data.Currency_4 != undefined && data.roe) { value = data.claimAmount100PerOrig / data.roe; }' })],
      [num('surveyFee100PerOrig', 'Survey Fee 100% (Orig)', { logic: [{ name: 'Disable', trigger: { type: 'simple', simple: { show: true, when: 'claimStatus', eq: 'Debit note sent' } }, actions: [{ name: 'Disable', type: 'property', property: { label: 'Disabled', type: 'boolean', value: 'disabled' }, state: true }] }] })],
      [num('surveyFee100PerUsd', 'Survey Fee 100% (USD)', { disabled: true, calculateValue: 'if (data.Currency_4 != undefined && data.roe) { value = data.surveyFee100PerOrig / data.roe; }' })],
    ),
    cols(
      [num('totalIncurredOrig', 'Total Incurred (Orig)', { disabled: true, calculateValue: 'value = (data.claimAmount100PerOrig || 0) + (data.surveyFee100PerOrig || 0) + (data.estimatedClaim100PerOrig || 0);' })],
      [num('totalIncurredUsd', 'Total Incurred (USD)', { disabled: true, calculateValue: { $expr: { lang: 'jsonlogic', logic: { if: [{ var: 'data.roe' }, { '/': [{ var: 'data.totalIncurredOrig' }, { var: 'data.roe' }] }, 0] } } } as unknown as string })],
      [{ type: 'datetime', key: 'dnSentDate', label: 'Debit Note Sent Date', input: true, format: 'dd-MM-yyyy', enableTime: false, redrawOn: 'claimStatus',
        logic: [...requiredWhen('claimStatus', 'Debit note sent')!, ...disableWhen("result = data.claimStatus === 'Debit note sent' && !!data.dnSentDate;", 'Lock once set')!] }],
      [{ type: 'datetime', key: 'reportReceivedDate', label: 'Report Received Date', input: true, format: 'dd-MM-yyyy', enableTime: false, logic: requiredWhen('claimStatus', 'Claim Report Sent to RI') }],
    ),
    cols(
      [{ type: 'textfield', key: 'reason', label: 'Re-open Reason', input: true, logic: requiredWhen('claimStatus', 'Re-opened') }],
      [{ type: 'select', key: 'lossEventNameRequired', label: 'Loss Event Name Required', input: true, dataSrc: 'values', data: statusValues('Yes', 'No') }],
      [{ type: 'textfield', key: 'lossEventName', label: 'Loss Event Name', input: true, conditional: { show: true, when: 'lossEventNameRequired', eq: 'Yes' }, clearOnHide: true }],
      [num('rOS', 'Premium OS Count', { decimalLimit: 0, requireDecimal: false })],
    ),
    { type: 'htmlelement', key: 'rosWarning', input: false, tag: 'div', className: 'alert alert-warning', content: '<strong>⚠ Warning:</strong> Premium not received ({{ data.rOS }} outstanding).', customConditional: 'show = Number(data.rOS) > 0;', refreshOnChange: true },
  ],
};

// ------------------------------------------------------------------ receivable-allocation section with the big sheet

const sheet: ComponentSchema = {
  type: 'formxDataSheet', key: 'accounting_allocation_details_1', label: `Accounting Allocation Details (${ROWS} rows)`, input: true,
  formx: {
    sheet: {
      height: 560, pinColumns: 1, columns: { initialRoe: { total: false }, roe: { total: false } },
      columnGroups: [{ label: 'Original currency', columns: ['amountOriginalCurrency', 'amountAllocatedOriginal', 'amountUnallocatedOriginal'] }, { label: 'USD', columns: ['amount', 'amountAllocated', 'amountUnallocated', 'exchangeGain'] }],
    },
    // Phase 2 extras switched on for the demo (all are off by default).
    features: {
      checkboxSelection: true, details: true, duplicate: true, saveView: true,
      actions: { enabled: true, list: [{ label: 'Mark CRF', selection: true, run: 'return params.rows.map(function (r) { return Object.assign({}, r, { crf: true }); });' }] },
    },
  },
  components: [
    { type: 'textfield', key: 'refNo', label: 'Ref Number', input: true, disabled: true },
    { type: 'textfield', key: 'insuredName', label: 'Insured Name', input: true, validate: { required: true } },
    { type: 'PickListComponent', key: 'Currency_7', label: 'Currency', input: true },
    num('amountOriginalCurrency', 'Outstanding (Orig)', { disabled: true }),
    num('amountAllocatedOriginal', 'Allocated (Orig)', {
      logic: disableWhen("result = row.status !== 'Open';"),
      validate: { custom: "valid = (row.amountOriginalCurrency >= 0 ? input <= row.amountOriginalCurrency + 0.1 : input >= row.amountOriginalCurrency) ? true : 'Allocated is greater than outstanding';" },
    }),
    num('initialRoe', 'Initial ROE', { disabled: true, decimalLimit: 5, delimiter: false, calculateValue: 'value = row.initialRoe || (row.Currency_7 ? row.Currency_7.conversionRateUsd : 1);' }),
    num('roe', 'Final ROE', { decimalLimit: 5, delimiter: false, formx: { sync: { matchOn: ['Currency_7', 'status'] } }, logic: disableWhen("result = row.status !== 'Open';"), validate: { custom: "valid = Number(input) > 0 ? true : 'Final ROE cannot be 0';" } }),
    num('amount', 'Outstanding (USD)', { disabled: true, redrawOn: 'data', calculateValue: 'if (row.amountOriginalCurrency && row.roe) { var r = row.amountOriginalCurrency / row.roe; value = Math.abs(r) < 0.005 ? 0 : Number(r.toFixed(2)); }' }),
    num('amountAllocated', 'Allocated (USD)', { disabled: true, calculateValue: 'var r = row.roe ? row.amountAllocatedOriginal / row.roe : 0; value = Math.abs(r) < 0.005 ? 0 : Number(r.toFixed(2));',
      validate: { custom: "valid = Number(row.amountAllocated) === 0 ? 'Allocated Amount cannot be 0' : true;" } }),
    num('amountUnallocatedOriginal', 'Balance (Orig)', { disabled: true, calculateValue: 'value = (row.amountOriginalCurrency || 0) - (row.amountAllocatedOriginal || 0);' }),
    num('amountUnallocated', 'Balance (USD)', { disabled: true, calculateValue: 'var r = (row.amount || 0) - (row.amountAllocated || 0); value = Math.abs(r) < 0.005 ? 0 : Number(r.toFixed(2));' }),
    num('exchangeGain', 'Exchange Gain / Loss', { disabled: true, calculateValue: 'var r = (row.roe && row.initialRoe) ? (row.amountAllocatedOriginal / row.roe) - (row.amountAllocatedOriginal / row.initialRoe) : 0; value = Math.abs(r) < 0.005 ? 0 : Number(r.toFixed(2));' }),
    { type: 'select', key: 'status', label: 'Status', input: true, dataSrc: 'custom', data: { custom: 'values = [{ label: "Open", value: "Open" }, { label: "Transaction Assigned", value: "Transaction Assigned" }];' }, defaultValue: 'Open' },
    { type: 'checkbox', key: 'crf', label: 'CRF', input: true },
    { type: 'datetime', key: 'dueDate', label: 'Due Date', input: true, format: 'dd-MM-yyyy', enableTime: false },
  ],
};

const receivable: ComponentSchema = {
  type: 'panel', key: 'receiptPanel', title: 'Receipt Information (receivable-allocation patterns)', input: false,
  components: [
    cols(
      [{ type: 'select', key: 'status', label: 'Receipt Status', input: true, dataSrc: 'values', data: statusValues('Not Started', 'Partially Allocated', 'Fully Allocated'), defaultValue: 'Not Started' }],
      [num('amountReceived', 'Amount Received (Orig)', { validate: { required: true }, logic: disableWhen("result = data.status !== 'Not Started';") })],
      [num('receiptRoe', 'ROE', { decimalLimit: 5, delimiter: false, logic: disableWhen("result = data.status !== 'Not Started';") })],
      [num('amount', 'Amount Received (USD)', { disabled: true, calculateValue: 'value = data.receiptRoe ? data.amountReceived / data.receiptRoe : 0;' })],
    ),
    cols(
      [num('bankCharges', 'Bank Charges (USD)', { defaultValue: 0, logic: disableWhen("result = ['Fully Allocated'].includes(data.status);") })],
      [num('adjustmentValue', 'Other Allocation Value')],
      [num('amountAllocated', 'Amount Allocated (USD)', { disabled: true, redrawOn: 'data',
        calculateValue: 'value = _.sumBy(data.accounting_allocation_details_1 || [], function (o) { return Number(o.amountAllocated || 0); }); value = Number(value.toFixed(2));',
        validate: { custom: "valid = data.amountAllocated > data.amount + (data.bankCharges || 0) + Number(data.adjustmentValue || 0) + 0.01 ? 'Allocated amount cannot exceed amount received' : true;" } })],
      [num('balanceAmount', 'Balance Amount (USD)', { disabled: true, redrawOn: 'data',
        calculateValue: 'var balance = data.amount + data.bankCharges + Number(data.adjustmentValue || 0) - _.sumBy(data.accounting_allocation_details_1 || [], function (o) { return Number(o.amountAllocated || 0); }); value = _.round(balance, 2);' })],
    ),
    sheet,
  ],
};

// ------------------------------------------------------------------ every other component

const allComponents: ComponentSchema = {
  type: 'tabs', key: 'allTabs', input: false, // tab entries are { key, label, components }, not components
  components: [
    { key: 'basic', label: 'Basic inputs', components: [
      cols(
        [{ type: 'textfield', key: 'tf', label: 'Text Field', input: true, placeholder: 'Type…', validate: { minLength: 3 } }],
        [{ type: 'password', key: 'pw', label: 'Password', input: true }],
        [{ type: 'email', key: 'em', label: 'Email', input: true }],
        [{ type: 'url', key: 'web', label: 'URL', input: true }],
      ),
      cols(
        [{ type: 'phoneNumber', key: 'ph', label: 'Phone Number', input: true }],
        [num('qtyA', 'Number A', { decimalLimit: 0, requireDecimal: false })],
        [num('qtyB', 'Number B', { decimalLimit: 0, requireDecimal: false })],
        [{ type: 'currency', key: 'price', label: 'Currency (A×B×1.5)', input: true, currency: 'USD', disabled: true, calculateValue: 'value = (data.qtyA || 0) * (data.qtyB || 0) * 1.5;' }],
      ),
      { type: 'textarea', key: 'notes', label: 'Text Area (char count)', input: true, showCharCount: true, validate: { maxLength: 500 }, ...({ rows: 3 } as object) },
      cols(
        [{ type: 'checkbox', key: 'agree', label: 'Checkbox — shows the extra field', input: true }],
        [{ type: 'textfield', key: 'agreeReason', label: 'Shown when checked', input: true, conditional: { show: true, when: 'agree', eq: 'true' } }],
        [{ type: 'radio', key: 'size', label: 'Radio', input: true, values: [{ label: 'Small', value: 's' }, { label: 'Medium', value: 'm' }, { label: 'Large', value: 'l' }] }],
        [{ type: 'selectboxes', key: 'features', label: 'Select Boxes', input: true, values: [{ label: 'Alpha', value: 'a' }, { label: 'Beta', value: 'b' }, { label: 'Gamma', value: 'g' }] }],
      ),
      cols(
        [{ type: 'select', key: 'country', label: 'Select (values)', input: true, dataSrc: 'values', data: statusValues('India', 'UAE', 'UK', 'USA') }],
        [{ type: 'select', key: 'colors', label: 'Select (multiple, json)', input: true, multiple: true, dataSrc: 'json', valueProperty: 'value', data: { json: [{ label: 'Red', value: 'r' }, { label: 'Green', value: 'g' }, { label: 'Blue', value: 'b' }] } }],
        [{ type: 'tags', key: 'tags', label: 'Tags', input: true }],
        [{ type: 'hidden', key: 'hiddenCalc', label: 'Hidden', input: true, calculateValue: "value = (data.tags || []).length + ' tags';" }],
      ),
      cols(
        [{ type: 'datetime', key: 'dt', label: 'Date / Time', input: true, enableTime: true, format: 'dd-MM-yyyy hh:mm a' }],
        [{ type: 'day', key: 'dob', label: 'Day', input: true }],
        [{ type: 'time', key: 'tm', label: 'Time', input: true }],
        [{ type: 'textfield', key: 'echo', label: '$expr JS calc: upper(Text Field)', input: true, disabled: true, calculateValue: { $expr: { lang: 'js', code: 'String(data.tf || "").toUpperCase()' } } as unknown as string }],
      ),
    ] },
    { key: 'advanced', label: 'Advanced & layout', components: [
      { type: 'fieldset', key: 'fs', legend: 'Fieldset + Container', input: false, components: [
        { type: 'container', key: 'addressInfo', label: 'Container', input: true, components: [
          cols(
            [{ type: 'textfield', key: 'line1', label: 'Line 1', input: true }],
            [{ type: 'textfield', key: 'city', label: 'City', input: true }],
            [{ type: 'textfield', key: 'summary', label: 'Calculated summary', input: true, disabled: true, calculateValue: "value = [row.line1, row.city].filter(Boolean).join(', ');" }],
          ),
        ] },
      ] },
      { type: 'well', key: 'well1', input: false, components: [{ type: 'content', key: 'c1', input: false, html: '<p>A <b>Well</b> with a <b>Content</b> component. The table below is a layout table.</p>' }] },
      { type: 'table', key: 'tbl', input: false, numRows: 1, numCols: 2, rows: [[{ components: [{ type: 'address', key: 'addr', label: 'Address', input: true }] }, { components: [{ type: 'signature', key: 'sig', label: 'Signature', input: true }] }]] },
      { type: 'file', key: 'attachment', label: 'File (base64)', input: true, storage: 'base64', multiple: true },
      { type: 'survey', key: 'survey', label: 'Survey', input: true, questions: [{ label: 'Speed', value: 'speed' }, { label: 'Ease of use', value: 'ease' }], values: [{ label: 'Poor', value: '1' }, { label: 'OK', value: '2' }, { label: 'Great', value: '3' }] },
      { type: 'datamap', key: 'meta', label: 'Data Map', input: true, valueComponent: { type: 'textfield', key: 'value', label: 'Value', input: true } },
    ] },
    { key: 'grids', label: 'Classic grids', components: [
      { type: 'content', key: 'gnote', input: false, html: '<p>The original <b>datagrid</b> (25 rows, unchanged component) and an <b>editgrid</b>, for comparison with the sheet.</p>' },
      { type: 'datagrid', key: 'lines', label: 'Data Grid (classic)', input: true, components: [
        { type: 'textfield', key: 'item', label: 'Item', input: true },
        num('qty', 'Qty', { decimalLimit: 0, requireDecimal: false }),
        num('rate', 'Rate'),
        num('lineTotal', 'Line Total', { disabled: true, calculateValue: 'value = (row.qty || 0) * (row.rate || 0);' }),
      ] },
      num('linesTotal', 'Data Grid total', { disabled: true, calculateValue: "value = _.sumBy(data.lines, 'lineTotal');" }),
      { type: 'editgrid', key: 'contacts', label: 'Edit Grid', input: true, components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } },
        { type: 'email', key: 'email', label: 'Email', input: true },
      ] },
    ] },
  ] as unknown as ComponentSchema[],
};

const form: FormSchema = {
  components: [
    { type: 'htmlelement', key: 'intro', input: false, tag: 'p', content: 'Edit anything — the overlay (bottom right) shows how long each change took. Grid: click a cell, type, Enter / Tab; paste from Excel; Ctrl+D fills down; Ctrl+Z undoes.' },
    claims,
    receivable,
    allComponents,
    { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true, theme: 'primary' },
  ],
};

// ------------------------------------------------------------------ data like a saved submission

const rand = (i: number, n: number) => ((i * 2654435761) >>> 0) % n;
const rows = Array.from({ length: ROWS }, (_, i) => {
  const cur = CURRENCIES[rand(i, 4)]!;
  const out = Number((500 + rand(i, 9500) + rand(i * 7, 100) / 100).toFixed(2)) * (rand(i, 10) === 0 ? -1 : 1);
  return {
    refNo: `AR-${String(i + 1).padStart(6, '0')}`,
    insuredName: `Insured ${i + 1}`,
    Currency_7: cur,
    amountOriginalCurrency: out,
    amountAllocatedOriginal: Number((out * (0.2 + rand(i * 3, 8) / 10)).toFixed(2)),
    initialRoe: cur.conversionRateUsd,
    roe: Number((cur.conversionRateUsd * (0.97 + rand(i * 5, 7) / 100)).toFixed(5)),
    status: rand(i, 6) === 0 ? 'Transaction Assigned' : 'Open',
    crf: rand(i, 5) === 0,
    dueDate: `2026-${String(1 + rand(i, 12)).padStart(2, '0')}-${String(1 + rand(i * 11, 28)).padStart(2, '0')}T00:00:00`,
  };
});

const submission = {
  placementType: 'Facultative', insuredName: 'Test Insured LLC', claimStatus: 'Claim Registered',
  Currency_4: CURRENCIES[0], roe: 0.92, _prevClaimCurrencyId: 'cur-eur', estimatedClaim100PerOrig: 250000, claimAmount100PerOrig: 120000, surveyFee100PerOrig: 8500, rOS: 0,
  status: 'Not Started', amountReceived: 4_500_000, receiptRoe: 0.92, bankCharges: 0, adjustmentValue: 0,
  accounting_allocation_details_1: rows,
  lines: Array.from({ length: 25 }, (_, i) => ({ item: `Line ${i + 1}`, qty: 1 + (i % 5), rate: 10 + i })),
  contacts: [{ name: 'Ada Lovelace', email: 'ada@example.test' }, { name: 'Alan Turing', email: 'alan@example.test' }],
  tf: 'hello', qtyA: 3, qtyB: 4,
};

// ------------------------------------------------------------------ timing overlay

interface Sample {
  what: string;
  engineMs: number;
  paintMs: number;
}

function Hud({ handle, readyMs }: { handle: FormHandle | null; readyMs: number | null }) {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [longTasks, setLongTasks] = useState(0);
  const [json, setJson] = useState<string | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('longtask')) return;
    const po = new PerformanceObserver((l) => setLongTasks((n) => n + l.getEntries().length));
    po.observe({ type: 'longtask' });
    return () => po.disconnect();
  }, []);
  useEffect(() => {
    const onSample = (e: Event) => setSamples((s) => [(e as CustomEvent<Sample>).detail, ...s].slice(0, 30));
    window.addEventListener('vf-sample', onSample);
    return () => window.removeEventListener('vf-sample', onSample);
  }, []);
  const time = (what: string, fn: () => unknown) => {
    const t0 = performance.now();
    const r = fn();
    const engineMs = performance.now() - t0;
    requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('vf-sample', { detail: { what, engineMs, paintMs: performance.now() - t0 } }))));
    return r;
  };
  const last = samples[0];
  const worst = samples.reduce((m, s) => Math.max(m, s.paintMs), 0);
  const avg = samples.length ? samples.reduce((a, s) => a + s.paintMs, 0) / samples.length : 0;
  const e = handle?.engine;
  return (
    <div className="hud">
      <div className="hud-head">
        <b>Performance</b>
        <span>{ROWS} rows · mode {MODE}</span>
      </div>
      <div>Form ready: <b>{readyMs === null ? '…' : `${readyMs.toFixed(0)} ms`}</b></div>
      <div>Last change: <b>{last ? `${last.engineMs.toFixed(0)} ms engine, ${last.paintMs.toFixed(0)} ms to paint` : '—'}</b> {last && <span className="hud-what">({last.what})</span>}</div>
      <div>Last {samples.length}: avg <b>{avg.toFixed(0)} ms</b>, worst <b>{worst.toFixed(0)} ms</b> to paint</div>
      <div>Long tasks (&gt;50 ms) so far: <b>{longTasks}</b></div>
      <div className="hud-btns">
        <button type="button" disabled={!e} onClick={() => setNote(`${time('validate all', () => e!.validate({ all: true })) instanceof Array ? (e!.getErrors().length + ' errors') : ''}`)}>Validate all</button>
        <button type="button" disabled={!e} onClick={() => time('recalculate all', () => e!.recalculate())}>Recalculate all</button>
        <button type="button" disabled={!e} onClick={() => setJson(JSON.stringify(time('submit', () => e!.submit()), null, 2))}>Submit → JSON</button>
        <button type="button" disabled={!e} onClick={() => setJson(JSON.stringify(e!.getData(), null, 2))}>Data JSON</button>
      </div>
      {note && <div className="hud-note">{note}</div>}
      <div className="hud-links">
        Rows: {[100, 500, 1000, 2000, 5000].map((n) => <a key={n} href={`?rows=${n}&mode=${MODE}`}>{n}</a>)} · Mode: {(['create', 'edit', 'view'] as const).map((m) => <a key={m} href={`?rows=${ROWS}&mode=${m}`}>{m}</a>)}
      </div>
      {json && (
        <div className="hud-json">
          <div className="hud-head"><b>JSON ({(json.length / 1024).toFixed(0)} KB)</b><button type="button" onClick={() => setJson(null)}>Close</button></div>
          <pre>{json.length > 400_000 ? `${json.slice(0, 400_000)}\n… (truncated for display)` : json}</pre>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ app

/** Last user input time, so the change event can report input → engine → paint. */
const PAGE_START = performance.now();
let inputAt = 0;
let inputWhat = '';
for (const type of ['input', 'change', 'keydown', 'paste', 'pointerdown']) {
  window.addEventListener(type, (ev) => {
    if (type === 'keydown' && !['Enter', 'Tab', 'Delete', 'Backspace'].includes((ev as KeyboardEvent).key) && !(ev as KeyboardEvent).ctrlKey) return;
    inputAt = performance.now();
    const t = ev.target as HTMLElement | null;
    inputWhat = `${type} on ${t?.getAttribute?.('aria-label') || t?.id || t?.className || t?.tagName || ''}`.slice(0, 60);
  }, true);
}

function App() {
  const [handle, setHandle] = useState<FormHandle | null>(null);
  const [readyMs, setReadyMs] = useState<number | null>(null);
  const t0 = useRef(PAGE_START);
  return (
    <>
      <style>{FORMX_FORMS_CSS}</style>
      <h1>FormX playground</h1>
      <Form
        registry={registry}
        schema={form}
        mode={MODE}
        data={submission}
        ref={(h) => { setHandle(h); (window as unknown as { __handle?: FormHandle | null }).__handle = h; }}
        onFormReady={() => setReadyMs(performance.now() - t0.current)}
        onChange={(_d, meta) => {
          if (meta.source !== 'user' && meta.source !== 'rows' && meta.source !== 'event') return;
          const start = inputAt || performance.now();
          const engineMs = performance.now() - start;
          const what = `${inputWhat} → ${meta.changedPaths.length} paths changed`;
          requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('vf-sample', { detail: { what, engineMs, paintMs: performance.now() - start } }))));
        }}
        onSubmit={(sub) => {
          window.dispatchEvent(new CustomEvent('vf-sample', { detail: { what: 'submitted', engineMs: 0, paintMs: 0 } }));
          console.log('submission', sub);
        }}
      />
      <Hud handle={handle} readyMs={readyMs} />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Exposed for profiling from the console: a bare engine without React or listeners.
(window as unknown as Record<string, unknown>).__vf = { createFormEngine, form, submission, registry };
