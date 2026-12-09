// Writes the synthetic seed cases under fixtures/seed/. Re-runnable; overwrites
// form.json, submission.json and case.json but never the recorded goldens.
// Run: node tools/compat-harness/scripts/seed-fixtures.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../fixtures/seed');
const btn = { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true };
const hiddenProp = { label: 'Hidden', value: 'hidden', type: 'boolean' };
const stateValues = [{ label: 'Kerala', value: 'KL' }, { label: 'Tamil Nadu', value: 'TN' }];

const cases = {
  'calc-basic': {
    case: { description: 'JS calculateValue on root data; recalculates after an edit.', tags: ['calc'], edits: [{ path: 'a', value: 10 }] },
    form: { components: [
      { type: 'number', key: 'a', label: 'A', input: true },
      { type: 'number', key: 'b', label: 'B', input: true },
      { type: 'number', key: 'sum', label: 'Sum', input: true, calculateValue: 'value = (data.a || 0) + (data.b || 0);' }, btn] },
    submission: { data: { a: 2, b: 3 } },
  },
  'calc-jsonlogic': {
    case: { description: 'calculateValue written as JSON Logic gives the same result as JS.', tags: ['calc', 'jsonlogic'], edits: [{ path: 'qty', value: 4 }] },
    form: { components: [
      { type: 'number', key: 'qty', label: 'Qty', input: true },
      { type: 'number', key: 'price', label: 'Price', input: true },
      { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: { '*': [{ var: 'data.qty' }, { var: 'data.price' }] } }, btn] },
    submission: { data: { qty: 2, price: 5 } },
  },
  'calc-override': {
    case: { description: 'allowCalculateOverride: the user edit wins after a manual change.', tags: ['calc'], edits: [{ path: 'fee', value: 99 }, { path: 'base', value: 200 }] },
    form: { components: [
      { type: 'number', key: 'base', label: 'Base', input: true },
      { type: 'number', key: 'fee', label: 'Fee', input: true, allowCalculateOverride: true, calculateValue: 'value = (data.base || 0) * 0.1;' }, btn] },
    submission: { data: { base: 100 } },
  },
  'conditional-legacy-clearonhide': {
    case: { description: 'Legacy show/when/eq conditional; hiding clears the value and a dependent calc recalculates in the same cycle.', tags: ['conditional', 'clearOnHide'], edits: [{ path: 'hasDiscount', value: false }] },
    form: { components: [
      { type: 'checkbox', key: 'hasDiscount', label: 'Has discount', input: true },
      { type: 'number', key: 'discount', label: 'Discount', input: true, conditional: { show: true, when: 'hasDiscount', eq: 'true' } },
      { type: 'number', key: 'net', label: 'Net', input: true, calculateValue: 'value = 100 - (data.discount || 0);' }, btn] },
    submission: { data: { hasDiscount: true, discount: 15 } },
  },
  'conditional-simple-v5': {
    case: { description: 'Form.io 5 simple conditional with conjunction "all" and two conditions.', tags: ['conditional'], edits: [{ path: 'country', value: 'IN' }] },
    form: { components: [
      { type: 'textfield', key: 'country', label: 'Country', input: true },
      { type: 'number', key: 'amount', label: 'Amount', input: true },
      { type: 'textfield', key: 'gstin', label: 'GSTIN', input: true, conditional: { show: true, conjunction: 'all', conditions: [
        { component: 'country', operator: 'isEqual', value: 'IN' },
        { component: 'amount', operator: 'greaterThan', value: 1000 }] } }, btn] },
    submission: { data: { country: 'US', amount: 5000, gstin: 'X1' } },
  },
  'conditional-custom-js': {
    case: { description: 'customConditional (JS show =) hides a field.', tags: ['conditional'], edits: [{ path: 'age', value: 15 }] },
    form: { components: [
      { type: 'number', key: 'age', label: 'Age', input: true },
      { type: 'textfield', key: 'licence', label: 'Licence', input: true, customConditional: 'show = data.age >= 18;' }, btn] },
    submission: { data: { age: 30, licence: 'DL-1' } },
  },
  'datagrid-row-and-total': {
    case: { description: 'Datagrid: row calc reads row, total reads data; edit a row.', tags: ['calc', 'datagrid'], edits: [{ path: 'lines[1].qty', value: 10 }] },
    form: { components: [
      { type: 'datagrid', key: 'lines', label: 'Lines', input: true, components: [
        { type: 'number', key: 'qty', label: 'Qty', input: true },
        { type: 'number', key: 'price', label: 'Price', input: true },
        { type: 'number', key: 'amount', label: 'Amount', input: true, calculateValue: 'value = (row.qty || 0) * (row.price || 0);' }] },
      { type: 'number', key: 'total', label: 'Total', input: true, calculateValue: 'value = _.sumBy(data.lines, "amount");' }, btn] },
    submission: { data: { lines: [{ qty: 1, price: 10 }, { qty: 2, price: 20 }, { qty: 3, price: 30 }] } },
  },
  'container-grid-nesting': {
    case: { description: 'Container > datagrid > container: data paths and row scope at depth 3.', tags: ['nesting', 'datagrid'] },
    form: { components: [
      { type: 'container', key: 'invoice', label: 'Invoice', input: true, components: [
        { type: 'textfield', key: 'ref', label: 'Ref', input: true, validate: { required: true } },
        { type: 'datagrid', key: 'lines', label: 'Lines', input: true, components: [
          { type: 'container', key: 'item', label: 'Item', input: true, components: [
            { type: 'textfield', key: 'code', label: 'Code', input: true, validate: { required: true } },
            { type: 'number', key: 'qty', label: 'Qty', input: true }] },
          { type: 'number', key: 'double', label: 'Double', input: true, calculateValue: 'value = ((row.item && row.item.qty) || 0) * 2;' }] }] }, btn] },
    submission: { data: { invoice: { lines: [{ item: { code: 'A', qty: 2 } }, { item: { qty: 5 } }] } } },
  },
  'layout-transparent': {
    case: { description: 'Panel, columns, fieldset, tabs, well and table write no data; children write to the parent scope.', tags: ['layout'] },
    form: { components: [
      { type: 'panel', key: 'p1', title: 'Panel', input: false, components: [
        { type: 'columns', key: 'cols', input: false, columns: [
          { width: 6, components: [{ type: 'textfield', key: 'first', label: 'First', input: true }] },
          { width: 6, components: [{ type: 'textfield', key: 'last', label: 'Last', input: true }] }] }] },
      { type: 'fieldset', key: 'fs', legend: 'Fieldset', input: false, components: [{ type: 'email', key: 'email', label: 'Email', input: true }] },
      { type: 'tabs', key: 'tabs', input: false, components: [
        { key: 't1', label: 'Tab 1', components: [{ type: 'textfield', key: 'inTab1', label: 'In tab 1', input: true }] },
        { key: 't2', label: 'Tab 2', components: [{ type: 'textfield', key: 'inTab2', label: 'In tab 2', input: true }] }] },
      { type: 'well', key: 'well', input: false, components: [{ type: 'textfield', key: 'inWell', label: 'In well', input: true }] },
      { type: 'table', key: 'tbl', input: false, numRows: 1, numCols: 2, rows: [[
        { components: [{ type: 'textfield', key: 'cellA', label: 'Cell A', input: true }] },
        { components: [{ type: 'textfield', key: 'cellB', label: 'Cell B', input: true }] }]] },
      { type: 'htmlelement', key: 'html', tag: 'p', content: 'Hello {{ data.first }}', input: false },
      { type: 'content', key: 'content', html: '<p>Static</p>', input: false }, btn] },
    submission: { data: { first: 'Ada', last: 'Lovelace', email: 'ada@example.com', inTab2: 'x', cellB: 'y' } },
  },
  'validation-rules': {
    case: { description: 'required, minLength, maxLength, pattern, min, max, email, custom JS and validate.json errors.', tags: ['validation'] },
    form: { components: [
      { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } },
      { type: 'textfield', key: 'code', label: 'Code', input: true, validate: { minLength: 3, maxLength: 5 } },
      { type: 'textfield', key: 'zip', label: 'Zip', input: true, validate: { pattern: '\\d{6}' } },
      { type: 'number', key: 'qty', label: 'Qty', input: true, validate: { min: 1, max: 10 } },
      { type: 'email', key: 'email', label: 'Email', input: true },
      { type: 'number', key: 'even', label: 'Even', input: true, validate: { custom: 'valid = (input % 2 === 0) ? true : "Must be even";' } },
      { type: 'textfield', key: 'confirm', label: 'Confirm', input: true, validate: { json: { if: [{ '===': [{ var: 'data.confirm' }, { var: 'data.name' }] }, true, 'Must match name'] } } },
      { type: 'textfield', key: 'custom', label: 'Custom message', input: true, validate: { required: true, customMessage: 'Please fill this in' } }, btn] },
    submission: { data: { code: 'ab', zip: '12a', qty: 20, email: 'not-an-email', even: 3, confirm: 'x' } },
  },
  'logic-value-action': {
    case: { description: 'Advanced logic: JS trigger sets a value; JSON trigger hides a field; an edit flips both.', tags: ['logic'], edits: [{ path: 'status', value: 'draft' }] },
    form: { components: [
      { type: 'textfield', key: 'status', label: 'Status', input: true },
      { type: 'number', key: 'amount', label: 'Amount', input: true },
      { type: 'number', key: 'fee', label: 'Fee', input: true, logic: [{ name: 'Fee when approved',
        trigger: { type: 'javascript', javascript: "result = data.status === 'approved';" },
        actions: [{ name: 'set fee', type: 'value', value: 'value = data.amount * 0.1;' }] }] },
      { type: 'textfield', key: 'approver', label: 'Approver', input: true, logic: [{ name: 'Hide unless approved',
        trigger: { type: 'json', json: { '!==': [{ var: 'data.status' }, 'approved'] } },
        actions: [{ name: 'hide', type: 'property', property: hiddenProp, state: true }] }] }, btn] },
    submission: { data: { status: 'approved', amount: 500, approver: 'Sam' } },
  },
  'default-values': {
    case: { description: 'defaultValue and customDefaultValue (JS and JSON Logic) on a new form with no submission.', tags: ['defaults'] },
    form: { components: [
      { type: 'textfield', key: 'currency', label: 'Currency', input: true, defaultValue: 'INR' },
      { type: 'number', key: 'rate', label: 'Rate', input: true, customDefaultValue: 'value = 18;' },
      { type: 'textfield', key: 'label', label: 'Label', input: true, customDefaultValue: { cat: ['GST ', { var: 'data.currency' }] } }, btn] },
  },
  'choice-shapes': {
    case: { description: 'Data shapes for checkbox, selectboxes, radio, select (single and multiple) and survey.', tags: ['shapes'] },
    form: { components: [
      { type: 'checkbox', key: 'agree', label: 'Agree', input: true },
      { type: 'selectboxes', key: 'channels', label: 'Channels', input: true, values: [{ label: 'Email', value: 'email' }, { label: 'SMS', value: 'sms' }] },
      { type: 'radio', key: 'plan', label: 'Plan', input: true, values: [{ label: 'Basic', value: 'basic' }, { label: 'Pro', value: 'pro' }] },
      { type: 'select', key: 'state', label: 'State', input: true, dataSrc: 'values', data: { values: stateValues } },
      { type: 'select', key: 'states', label: 'States', input: true, multiple: true, dataSrc: 'values', data: { values: stateValues } },
      { type: 'survey', key: 'survey', label: 'Survey', input: true, questions: [{ label: 'Speed', value: 'speed' }], values: [{ label: 'Good', value: 'good' }, { label: 'Bad', value: 'bad' }] }, btn] },
    submission: { data: { agree: true, channels: { email: true, sms: false }, plan: 'pro', state: 'TN', states: ['KL', 'TN'], survey: { speed: 'good' } } },
  },
  'editgrid-saved-rows': {
    case: { description: 'Editgrid with saved rows and a row calculation.', tags: ['editgrid', 'calc'] },
    form: { components: [
      { type: 'editgrid', key: 'items', label: 'Items', input: true, components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        { type: 'number', key: 'hours', label: 'Hours', input: true },
        { type: 'number', key: 'cost', label: 'Cost', input: true, calculateValue: 'value = (row.hours || 0) * 50;' }] }, btn] },
    submission: { data: { items: [{ name: 'Design', hours: 4 }, { name: 'Build', hours: 10 }] } },
  },
  'validation-multi-error': {
    case: { description: 'One field failing two rules: does Form.io report one error or both?', tags: ['validation'] },
    form: { components: [
      { type: 'textfield', key: 'code', label: 'Code', input: true, validate: { minLength: 3, pattern: '\\d+' } },
      { type: 'textfield', key: 'tag', label: 'Tag', input: true, errorLabel: 'Tag label', errors: { maxLength: '{{field}} is too long (max {{length}})' }, validate: { maxLength: 2 } }, btn] },
    submission: { data: { code: 'ab', tag: 'abcd' } },
  },
  'static-hidden': {
    case: { description: 'Static hidden: true keeps its value in data even after the form is edited; clearOnHide applies to conditional and logic hiding only.', tags: ['conditional', 'clearOnHide'], edits: [{ path: 'shown', value: 'y' }] },
    form: { components: [
      { type: 'textfield', key: 'secret', label: 'Secret', input: true, hidden: true },
      { type: 'hidden', key: 'computed', label: 'Computed', input: true, calculateValue: 'value = (data.secret || "").length;' },
      { type: 'textfield', key: 'shown', label: 'Shown', input: true }, btn] },
    submission: { data: { secret: 'abc', shown: 'x' } },
  },
  'logic-hidden-on-load': {
    case: { description: 'A logic hidden action that is true on load, with no edits: is the value cleared?', tags: ['logic', 'clearOnHide'] },
    form: { components: [
      { type: 'textfield', key: 'status', label: 'Status', input: true },
      { type: 'textfield', key: 'note', label: 'Note', input: true, logic: [{ name: 'Hide when closed',
        trigger: { type: 'simple', simple: { show: true, conjunction: 'all', conditions: [{ component: 'status', operator: 'isEqual', value: 'closed' }] } },
        actions: [{ name: 'hide', type: 'property', property: hiddenProp, state: true }] }] },
      { type: 'textfield', key: 'reason', label: 'Reason', input: true, conditional: { show: false, when: 'status', eq: 'closed' } }, btn] },
    submission: { data: { status: 'closed', note: 'keep?', reason: 'gone?' } },
  },
  'multiple-values': {
    case: { description: 'multiple: true inputs keep arrays; empty multiple fields get their empty value.', tags: ['shapes'] },
    form: { components: [
      { type: 'textfield', key: 'aliases', label: 'Aliases', input: true, multiple: true },
      { type: 'number', key: 'scores', label: 'Scores', input: true, multiple: true },
      { type: 'textfield', key: 'emptyMulti', label: 'Empty multi', input: true, multiple: true }, btn] },
    submission: { data: { aliases: ['a', 'b'], scores: [1, 2, 3] } },
  },
  'datagrid-empty-default': {
    case: { description: 'A datagrid with no data gets its default rows; children fill empty values.', tags: ['datagrid', 'defaults'] },
    form: { components: [
      { type: 'datagrid', key: 'people', label: 'People', input: true, components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        { type: 'number', key: 'age', label: 'Age', input: true },
        { type: 'checkbox', key: 'active', label: 'Active', input: true }] },
      { type: 'datagrid', key: 'none', label: 'None', input: true, initEmpty: true, components: [
        { type: 'textfield', key: 'x', label: 'X', input: true }] },
      { type: 'container', key: 'meta', label: 'Meta', input: true, components: [
        { type: 'textfield', key: 'note', label: 'Note', input: true }] }, btn] },
  },
  'default-stripped-keys': {
    case: { description: 'Form.io-saved schema with default keys stripped; the loader must re-fill defaults (spec section 4).', tags: ['defaults', 'schema'] },
    form: { display: 'form', components: [
      { type: 'textfield', key: 'title', label: 'Title' },
      { type: 'number', key: 'count', label: 'Count' },
      { type: 'datagrid', key: 'rows', label: 'Rows', components: [{ type: 'textfield', key: 'cell', label: 'Cell' }] }] },
    submission: { data: { title: 'T', count: 3, rows: [{ cell: 'a' }] } },
  },
};

for (const [id, c] of Object.entries(cases)) {
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  const write = (name, value) => writeFileSync(join(dir, name), JSON.stringify(value, null, 2) + '\n');
  write('case.json', c.case);
  write('form.json', c.form);
  if (c.submission) write('submission.json', c.submission);
}
console.log(`Wrote ${Object.keys(cases).length} seed cases to ${root}`);
