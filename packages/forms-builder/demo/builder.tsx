import { createRoot } from 'react-dom/client';
import { StrictMode } from 'react';
import { builtInComponents, createReactRegistry, FORMX_FORMS_CSS } from '@formx/forms-react';
import { dataSheetComponent } from '@formx/forms-grid';
import type { FormSchema } from '@formx/forms-core';
import { FormBuilder } from '../src/index.js';
// Phase 4: a team's own component (the starter kit's Rating).
import { ratingComponent, STARTER_CSS } from '../../../apps/component-starter/src/index.js';
// Everything else the library ships: page blocks, code blocks, animations, IntelliCreator customs.
import { pagesComponents } from '../../forms-pages/src/index.js';
import { intelicreatorComponents, registerInteliCreatorOperations } from '../../forms-intelicreator/src/index.js';

/** Builder demo: a claims / allocation form whose rules use every editor (formula, rule builder, logic, JS, legacy). */
const registry = createReactRegistry();
registry.register([...builtInComponents, dataSheetComponent, ratingComponent, ...pagesComponents, ...intelicreatorComponents]);
registerInteliCreatorOperations();

const v = (ref: string) => ({ var: ref });
const statusValues = (...xs: string[]) => ({ values: xs.map((x) => ({ label: x, value: x })) });
const disableAction = { name: 'Disable', type: 'property' as const, property: { label: 'Disabled', value: 'disabled', type: 'boolean' as const }, state: true };

const form: FormSchema = {
  display: 'form',
  // Phase 5: form-wide switches (also editable under ⚙ Form settings).
  formx: {
    features: { form: { toasts: true, draft: { enabled: true, key: 'builder-demo' } } },
    // Form settings → Custom CSS: scoped to this form, so "body" and "h3" here cannot restyle the page.
    css: '.panel-first .vf-panel-header { background: #f8fafc; }\nh3 { letter-spacing: .01em; }',
  },
  components: [
    // A Form.io stylesheet element (tag style): scoped to this form, takes no space.
    { type: 'htmlelement', key: 'html', label: 'HTML', tag: 'style', input: false, content: '.panel-style .col-form-label {\n  color: #000000c7;\n  font-weight: 550;\n}\n.panel-style-head .card-header {\n  color: #000000c7;\n}' } as never,
    {
      type: 'panel', key: 'claimPanel', title: 'Claim', input: false, customClass: 'panel-style',
      components: [
        { type: 'columns', key: 'claimCols', input: false, columns: [
          { width: 4, size: 'md', components: [
            { type: 'textfield', key: 'claimNo', label: 'Claim No', input: true, tooltip: 'The number on the claim letter', validate: { required: true, maxLength: 20 }, formx: { features: { clear: true, copy: true, charCount: true } } },
            { type: 'select', key: 'claimStatus', label: 'Claim Status', input: true, dataSrc: 'values', data: statusValues('Open', 'Debit note sent', 'Closed') },
          ] },
          { width: 4, size: 'md', components: [
            { type: 'select', key: 'currency', label: 'Currency', input: true, dataSrc: 'values', data: { values: [{ label: 'Indian Rupee', value: 'INR' }, { label: 'Euro', value: 'EUR' }, { label: 'US Dollar', value: 'USD' }] } },
            // Formula builder: nested if / else on the currency.
            { type: 'number', key: 'roe', label: 'ROE', input: true, disabled: true, decimalLimit: 5,
              calculateValue: { if: [{ '==': [v('data.currency'), 'INR'] }, 83.2, { if: [{ '==': [v('data.currency'), 'EUR'] }, 0.92, 1] }] } as never },
          ] },
          { width: 4, size: 'md', components: [
            { type: 'number', key: 'amountOrig', label: 'Claim Amount (Orig)', input: true, delimiter: true, decimalLimit: 2,
              logic: [{ name: 'Lock after debit note', trigger: { type: 'json', json: { '==': [v('data.claimStatus'), 'Debit note sent'] } }, actions: [disableAction] }] },
            // Formula builder: round(orig / roe, 2).
            { type: 'number', key: 'amountUsd', label: 'Claim Amount (USD)', input: true, disabled: true, delimiter: true, decimalLimit: 2,
              calculateValue: { round: [{ '/': [v('data.amountOrig'), v('data.roe')] }, 2] } as never },
          ] },
        ] } as never,
        // Lookups against the demo server's mock API (demo/server.cjs).
        { type: 'columns', key: 'lookupCols', input: false, columns: [
          { width: 4, size: 'md', components: [
            { type: 'picklist', key: 'claimCurrency', label: 'Claim currency (GET lookup)', input: true, validate: { required: true },
              gridColumns: [{ header: 'Code', accessorKey: 'currencyName' }, { header: 'Name', accessorKey: 'name' }],
              formx: { picklist: {
                displayField: 'currencyName', idField: 'id', pageSize: 5, minChars: 1,
                search: { url: '/api/currencies', method: 'GET', params: [{ key: 'search', value: '{{text}}' }, { key: 'page', value: '{{page}}' }, { key: 'size', value: '{{pageSize}}' }], headers: [{ key: 'X-Api-Key', value: 'demo-key' }], resultsPath: 'data.items', totalPath: 'data.total' },
                fetchOne: { url: '/api/currencies/{{id}}', method: 'GET', headers: [{ key: 'X-Api-Key', value: 'demo-key' }], resultPath: 'data' },
              } } },
            { type: 'number', key: 'lookupRoe', label: 'ROE from lookup', input: true, disabled: true, decimalLimit: 5, calculateValue: { var: 'data.claimCurrency.conversionRateUsd' } as never },
            // Phase 3: pick several records; the list is loaded once and searched / filtered / sorted in the browser.
            { type: 'picklist', key: 'otherCurrencies', label: 'Other currencies (pick several)', input: true, multiple: true,
              gridColumns: [{ header: 'Code', accessorKey: 'currencyName' }, { header: 'Name', accessorKey: 'name' }],
              formx: {
                picklist: { displayField: 'currencyName', idField: 'id', pageSize: 6, searchOn: 'client',
                  search: { url: '/api/currencies', method: 'GET', params: [{ key: 'size', value: '100' }], headers: [{ key: 'X-Api-Key', value: 'demo-key' }], resultsPath: 'data.items', totalPath: 'data.total' } },
                features: { columnFilters: true, recent: true },
              } },
          ] },
          { width: 4, size: 'md', components: [
            // Phase 3: the account type is a fixed filter read from the field above (sent as "type"; changing it clears the pick).
            { type: 'select', key: 'accountType', label: 'Account type (filters Reinsured)', input: true, dataSrc: 'values', defaultValue: 'Reinsurer',
              data: { values: ['Cedant Direct', 'Reinsurer', 'Placing Broker', 'Producing Broker'].map((t) => ({ label: t, value: t })) } },
            { type: 'picklist', key: 'reinsured', label: 'Reinsured (POST lookup)', input: true,
              gridColumns: [{ header: 'Account', accessorKey: 'accountName' }, { header: 'Type', accessorKey: 'accountType' }, { header: 'Country', accessorKey: 'country' }],
              formx: {
                picklist: {
                  displayField: 'accountName', idField: 'id', pageSize: 8, minChars: 2,
                  search: { url: '/api/accounts/search', method: 'POST', headers: [{ key: 'Content-Type', value: 'application/json' }], body: '{\n  "query": "{{text}}",\n  "page": {{page}},\n  "pageSize": {{pageSize}},\n  "where": "{{where}}",\n  "sortBy": "{{sortBy}}",\n  "sortDir": "{{sortDir}}"\n}', resultsPath: 'items', totalPath: 'total' },
                  fields: [{ name: 'country', label: 'Country', inputType: 'text' }, { name: 'accountName', label: 'Account name', inputType: 'text' }],
                  filters: [{ field: 'accountType', label: 'Account type', value: '{{data.accountType}}' }],
                  filterMap: [{ field: 'accountType', name: 'type', in: 'body' }, { field: 'country', name: 'country', in: 'body' }, { field: 'accountName', name: 'name', in: 'body' }],
                  clearOnFilterChange: true,
                },
                features: { savedSearches: true, recent: true, createNew: true, openRecord: { enabled: true, url: '/api/accounts/{{id}}' } },
              } },
          ] },
          { width: 4, size: 'md', components: [
            { type: 'radio', key: 'language', label: 'Language', input: true, inline: true, defaultValue: 'en', values: [{ label: 'English', value: 'en' }, { label: 'Français', value: 'fr' }] },
            // Dropdown from a URL: the "lang" query param comes from another field; refreshes when it changes.
            { type: 'select', key: 'lossCause', label: 'Loss cause (dropdown from API)', input: true, dataSrc: 'url', valueProperty: 'value', template: '<span>{{ item.label }}</span>', refreshOn: 'language', clearOnRefresh: true,
              data: { url: '/api/loss-causes', headers: [{ key: 'Accept', value: 'application/json' }] },
              formx: { request: { params: [{ key: 'lang', value: '{{data.language}}' }] } } },
            // Phase 4: Select on the shared filter model; the desks offered follow the account type.
            { type: 'select', key: 'desk', label: 'Desk (filtered by account type)', input: true, dataSrc: 'json', valueProperty: 'id', template: '<span>{{ item.name }}</span>',
              data: { json: [
                { id: 'd1', name: 'Direct — Property', type: 'Cedant Direct' }, { id: 'd2', name: 'Direct — Marine', type: 'Cedant Direct' },
                { id: 'd3', name: 'Treaty desk', type: 'Reinsurer' }, { id: 'd4', name: 'Facultative desk', type: 'Reinsurer' },
                { id: 'd5', name: 'London market', type: 'Placing Broker' }, { id: 'd6', name: 'Asia broking', type: 'Producing Broker' },
              ] },
              formx: { select: { filters: [{ field: 'type', value: '{{data.accountType}}' }], clearOnFilterChange: true } } },
            // Searchable multiple select (values source) and a date range.
            { type: 'select', key: 'markets', label: 'Markets (multiple, searchable)', input: true, multiple: true,
              data: { values: ['India', 'Indonesia', 'Ireland', 'Japan', 'Kenya', 'Singapore', 'United Kingdom', 'United States'].map((c) => ({ label: c, value: c })) } },
            { type: 'dateRange', key: 'coverPeriod', label: 'Cover period', input: true, validate: { required: true }, formx: { dateRange: { maxDays: 366 } } },
            // Input masks: a standard mask by name, and Form.io's inputMask.
            { type: 'textfield', key: 'contactPhone', label: 'Contact phone', input: true, formx: { mask: 'phone-in' } },
            { type: 'textfield', key: 'insuredPan', label: 'Insured PAN', input: true, formx: { mask: 'pan' } },
            { type: 'rating', key: 'serviceRating', label: 'Service rating (custom component)', input: true, formx: { rating: { max: 5, min: 2, words: 'Poor, Fair, Good, Very good, Excellent' } } },
          ] },
        ] } as never,
        // Rich text (Form.io editor "quill"): Word-like editor, stored as HTML.
        { type: 'textarea', key: 'lossNarrative', label: 'Loss narrative', input: true, editor: 'quill', formx: { richText: { showCount: true } },
          defaultValue: '<h3>Summary</h3><p>Storm damage to the <strong>warehouse roof</strong> on 12 March.</p><ul><li><p>Survey booked</p></li><li><p>Photos attached</p></li></ul>' },
        // Rule builder (JSON Logic conditional): show when USD > 100,000.
        { type: 'htmlelement', key: 'bigClaim', input: false, tag: 'div', content: '<b>Large claim:</b> over USD 100,000 needs a second approver.', className: 'alert alert-warning',
          conditional: { json: { '>': [v('data.amountUsd'), 100000] } } as never },
        // Rule builder with two conditions joined by "and", plus a required rule.
        { type: 'textfield', key: 'closeReason', label: 'Reason for closing', input: true, validate: { required: true },
          conditional: { json: { and: [{ '==': [v('data.claimStatus'), 'Closed'] }, { '!!': [v('data.claimNo')] }] } } as never },
        // Legacy { show, when, eq } conditional: shown as a rule, saved as JSON Logic when edited.
        { type: 'textfield', key: 'gstNo', label: 'GST Number (INR only)', input: true, conditional: { show: true, when: 'currency', eq: 'INR' } },
        // JavaScript calculation.
        { type: 'textfield', key: 'summary', label: 'Summary (JavaScript calc)', input: true, disabled: true,
          calculateValue: "value = [data.claimNo, data.claimStatus, data.currency].filter(Boolean).join(' / ');" },
      ],
    },
    {
      type: 'panel', key: 'allocPanel', title: 'Allocation', input: false,
      components: [
        { type: 'formxDataSheet', key: 'allocations', label: 'Allocations (Data Sheet)', input: true, formx: { sheet: { height: 300, pinColumns: 1 } },
          components: [
            { type: 'textfield', key: 'ref', label: 'Ref', input: true, disabled: true },
            { type: 'select', key: 'currencyName', label: 'Currency', input: true, dataSrc: 'values', data: statusValues('INR', 'EUR', 'USD') },
            { type: 'select', key: 'status', label: 'Status', input: true, dataSrc: 'values', data: statusValues('Open', 'Assigned') },
            { type: 'number', key: 'allocOrig', label: 'Allocated (Orig)', input: true, delimiter: true, decimalLimit: 2 },
            { type: 'number', key: 'roe', label: 'Final ROE', input: true, decimalLimit: 5, formx: { sync: { matchOn: ['currencyName', 'status'] } },
              logic: [{ name: 'Lock unless Open', trigger: { type: 'json', json: { '!=': [v('row.status'), 'Open'] } }, actions: [disableAction] }] },
            { type: 'number', key: 'usd', label: 'Allocated (USD)', input: true, disabled: true, delimiter: true, decimalLimit: 2,
              calculateValue: { round: [{ '/': [v('row.allocOrig'), v('row.roe')] }, 2] } as never },
          ] },
        { type: 'columns', key: 'totalsCols', input: false, columns: [
          { width: 6, size: 'md', components: [
            // Sum of a grid column: standard JSON Logic reduce (runs in stock Form.io too).
            { type: 'number', key: 'totalAllocatedUsd', label: 'Total Allocated (USD)', input: true, disabled: true, delimiter: true, decimalLimit: 2,
              calculateValue: { reduce: [v('data.allocations'), { '+': [v('accumulator'), v('current.usd')] }, 0] } as never },
          ] },
          { width: 6, size: 'md', components: [
            { type: 'number', key: 'balanceUsd', label: 'Balance (USD)', input: true, disabled: true, delimiter: true, decimalLimit: 2,
              calculateValue: { round: [{ '-': [v('data.amountUsd'), v('data.totalAllocatedUsd')] }, 2] } as never },
          ] },
        ] } as never,
        { type: 'datagrid', key: 'lines', label: 'Expense lines (classic datagrid)', input: true, components: [
          { type: 'textfield', key: 'item', label: 'Item', input: true },
          { type: 'number', key: 'qty', label: 'Qty', input: true },
          { type: 'number', key: 'rate', label: 'Rate', input: true, decimalLimit: 2 },
          { type: 'number', key: 'lineTotal', label: 'Line total', input: true, disabled: true, calculateValue: { '*': [v('row.qty'), v('row.rate')] } as never },
        ] },
      ],
    },
    {
      type: 'tabs', key: 'claimTabs', label: 'Claim details', input: false, formx: { tabs: { navigation: true } },
      components: [
        { key: 'insuredTab', label: 'Insured', components: [
          { type: 'textfield', key: 'insuredAddress', label: 'Insured address', input: true, validate: { required: true } },
          { type: 'email', key: 'insuredEmail', label: 'Insured email', input: true },
        ] },
        { key: 'lossTab', label: 'Loss', components: [
          { type: 'textfield', key: 'lossPlace', label: 'Place of loss', input: true, validate: { required: true } },
          { type: 'select', key: 'lossCause', label: 'Cause', input: true, validate: { required: true }, dataSrc: 'values', data: statusValues('Fire', 'Flood', 'Theft') },
        ] },
        { key: 'notesTab', label: 'Notes', components: [
          { type: 'htmlelement', key: 'notesHelp', input: false, tag: 'div', content: '<style>.notes-help { color: #475467; font-size: 13px; } p { margin: 0; }</style><p class="notes-help">Anything the surveyor should know. The style above applies only inside this form.</p>' },
          { type: 'textarea', key: 'surveyNotes', label: 'Survey notes', input: true },
        ] },
      ],
    } as never,
    { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true, theme: 'primary' },
  ],
};

const cur = ['INR', 'EUR', 'USD'];
const roe: Record<string, number> = { INR: 83.2, EUR: 0.92, USD: 1 };
const sample = {
  claimNo: 'CLM-2026-0042', claimStatus: 'Open', currency: 'INR', amountOrig: 9_500_000,
  allocations: Array.from({ length: 20 }, (_, i) => {
    const c = cur[i % 3]!;
    return { ref: `AR-${String(i + 1).padStart(4, '0')}`, currencyName: c, status: i % 5 === 4 ? 'Assigned' : 'Open', allocOrig: Math.round((500 + i * 123.45) * roe[c]! * 100) / 100, roe: roe[c] };
  }),
  lines: [{ item: 'Survey fee', qty: 1, rate: 1200 }, { item: 'Travel', qty: 3, rate: 180.5 }],
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <style>{FORMX_FORMS_CSS}</style>
    <style>{STARTER_CSS}</style>
    <style>{'.alert{padding:10px 14px;border-radius:8px}.alert-warning{background:#fff8e1;border:1px solid #f2e2a8;color:#6d4c00}'}</style>
    <FormBuilder
      initialForm={form}
      registry={registry}
      sampleData={sample}
      // Demo user: may approve code blocks; React blocks run with the sandbox runtime served next to this page.
      permissions={{ approveCode: true, user: 'demo-admin' }}
      code={{ runtimeUrl: '/sandbox-runtime.js' }}
      onSave={(f) => {
        console.log('Saved form', f);
      }}
    />
  </StrictMode>,
);
