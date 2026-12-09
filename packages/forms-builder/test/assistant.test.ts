import { describe, expect, it } from 'vitest';
import { createFormEngine, type ComponentSchema, type FormSchema } from '@formx/forms-core';
import { applySuggestions, buildFromPlan, generateForm, planFieldsFromDescription, planFieldsFromForm, planFieldsOfType, suggestFields, walk, type FormPlan } from '../src/headless.js';

const byKey = (form: FormSchema, key: string) => walk(form).find((e) => e.c.key === key)?.c as ComponentSchema;
const keys = (form: FormSchema) => walk(form).filter((e) => e.path).map((e) => e.c.key);

describe('form from a description', () => {
  it('understands fields, options, tables with calculations, conditions and required', () => {
    const r = generateForm(
      'Motor claim: policy number, claimant name, email, phone, accident date, status (open, approved, rejected), list of repairs with item, qty and price, show rejection reason when status is rejected, upload photos, all required',
    );
    const f = r.form;
    expect(keys(f)).toEqual(['policyNumber', 'claimantName', 'email', 'phone', 'incidentDate', 'status', 'rejectionReason', 'repairs', 'item', 'qty', 'price', 'amount', 'repairsTotal', 'photos', 'submit']);
    expect(byKey(f, 'email').type).toBe('email');
    expect(byKey(f, 'phone').type).toBe('phoneNumber');
    expect(byKey(f, 'incidentDate').type).toBe('datetime');
    expect(byKey(f, 'status')).toMatchObject({ type: 'radio', values: [{ label: 'Open', value: 'open' }, { label: 'Approved', value: 'approved' }, { label: 'Rejected', value: 'rejected' }] });
    expect(byKey(f, 'rejectionReason').conditional).toEqual({ json: { '==': [{ var: 'data.status' }, 'rejected'] } });
    expect(byKey(f, 'photos').type).toBe('file');
    expect((byKey(f, 'policyNumber').validate as { required: boolean }).required).toBe(true);
    expect(r.notes).toContain('Form: Motor claim');
    expect(r.skipped).toEqual([]);

    // The table and its total really calculate.
    const e = createFormEngine(f, { data: { repairs: [{ item: 'Bumper', qty: 2, price: 100 }, { item: 'Paint', qty: 1, price: 50 }], status: 'open' } });
    expect(e.getValue('repairs[0].amount')).toBe(200);
    expect(e.getValue('repairsTotal')).toBe(250);
    expect(e.isVisible('rejectionReason')).toBe(false);
    e.setValue('status', 'rejected');
    expect(e.isVisible('rejectionReason')).toBe(true);
  });

  it('steps make a wizard; headings make sections; unknown words get a sensible type', () => {
    const r = generateForm('Step 1: Applicant - full name, date of birth, email\nStep 2: Loan - loan amount, number of years, purpose of the loan\nStep 3: Documents - upload salary slips, i agree to the terms');
    expect(r.form.display).toBe('wizard');
    expect(r.form.components.map((c) => c.title)).toEqual(['Applicant', 'Loan', 'Documents']);
    expect(byKey(r.form, 'loanAmount').type).toBe('currency');
    expect(byKey(r.form, 'numberOfYears').type).toBe('number');
    expect(byKey(r.form, 'consent').type).toBe('checkbox');
    const s = generateForm('Contact details:\nname, email\nMessage:\nsubject, your message');
    expect(s.form.display).toBe('form');
    expect(s.form.components.filter((c) => c.type === 'panel').map((c) => c.title)).toEqual(['Contact details', 'Message']);
  });

  it('fills a chosen layout: its fields stay, new ones are added, duplicates are not', () => {
    const base: FormSchema = { components: [{ type: 'textfield', key: 'policyNumber', label: 'Policy number', input: true }] };
    const r = generateForm('policy number, premium, currency', { base });
    expect(keys(r.form)).toEqual(['policyNumber', 'premium', 'currency', 'submit']);
  });
});

describe('complete this form', () => {
  it('suggests related fields, an Amount column, a total, consent and a submit button', () => {
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'claimNo', label: 'Claim number', input: true },
        { type: 'email', key: 'email', label: 'Email', input: true },
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        { type: 'datagrid', key: 'lines', label: 'Lines', input: true, components: [{ type: 'number', key: 'qty', label: 'Qty', input: true }, { type: 'number', key: 'price', label: 'Price', input: true }] },
      ],
    };
    const s = suggestFields(form);
    const ids = s.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['claimDate', 'policyNumber', 'phone', 'lines.amount', 'linesTotal', 'consent', 'submit']));
    const next = applySuggestions(form, s.filter((x) => ['lines.amount', 'linesTotal', 'submit'].includes(x.id)));
    expect(keys(next)).toEqual(['claimNo', 'email', 'name', 'lines', 'qty', 'price', 'amount', 'linesTotal', 'submit']);
    const e = createFormEngine(next, { data: { lines: [{ qty: 3, price: 4 }] } });
    expect(e.getValue('lines[0].amount')).toBe(12);
    expect(e.getValue('linesTotal')).toBe(12);
  });
});

describe('the form wizard plan', () => {
  it('picked elements, sections with columns, widths, a condition and a table total become Form.io JSON', () => {
    const fields = [...planFieldsOfType('textfield', 2, []), ...planFieldsOfType('select', 1, []), ...planFieldsOfType('datagrid', 1, [])];
    const [t1, t2, sel, table] = fields as [ReturnType<typeof planFieldsOfType>[number], ReturnType<typeof planFieldsOfType>[number], ReturnType<typeof planFieldsOfType>[number], ReturnType<typeof planFieldsOfType>[number]];
    t1.label = 'Customer';
    t1.required = true;
    t2.label = 'Notes';
    t2.showWhen = { field: sel.id, value: 'Option 2' };
    t2.width = 'full';
    const plan: FormPlan = {
      layout: 'sections',
      sections: [
        { id: 'a', title: 'Details', columns: 2 },
        { id: 'b', title: 'Items', columns: 1 },
      ],
      fields: [{ ...t1, section: 'a' }, { ...sel, section: 'a' }, { ...t2, section: 'a' }, { ...table, section: 'b' }],
    };
    const form = buildFromPlan(plan);
    expect(form.components.map((c) => [c.type, c.title])).toEqual([['panel', 'Details'], ['panel', 'Items'], ['button', undefined]]);
    const details = form.components[0]!.components as ComponentSchema[];
    expect(details.map((c) => c.type)).toEqual(['columns', 'textfield']);
    expect((details[0]!.columns as Array<{ width: number; components: ComponentSchema[] }>).map((c) => [c.width, c.components[0]!.label])).toEqual([[6, 'Customer'], [6, 'Dropdown 1']]);
    expect(byKey(form, 'notes').conditional).toEqual({ json: { '==': [{ var: 'data.dropdown1' }, 'option2'] } });
    expect(keys(form)).toEqual(['customer', 'dropdown1', 'notes', 'table1', 'item', 'qty', 'price', 'amount', 'table1Total', 'submit']);
    const e = createFormEngine(form, { data: { table1: [{ qty: 2, price: 5 }], dropdown1: 'option2' } });
    expect(e.getValue('table1Total')).toBe(10);
    expect(e.isVisible('notes')).toBe(true);

    expect(buildFromPlan({ ...plan, layout: 'tabs' }).components[0]!.type).toBe('tabs');
    const wiz = buildFromPlan({ ...plan, layout: 'wizard' });
    expect(wiz.display).toBe('wizard');
    expect(wiz.components.every((c) => c.type === 'panel')).toBe(true);
  });

  it('a template\'s fields come in with their settings, conditions and totals, and rebuild to an equivalent form', () => {
    const r = generateForm('status (open, closed), show reason when status is closed, list of lines with qty and price');
    const fields = planFieldsFromForm(r.form);
    expect(fields.map((f) => [f.label, f.type])).toEqual([['Status', 'radio'], ['Reason', 'textarea'], ['Lines', 'datagrid']]);
    expect(fields[1]!.showWhen).toEqual({ field: fields[0]!.id, value: 'Closed' });
    expect(fields[2]!.total).toBe(true);
    const rebuilt = buildFromPlan({ layout: 'single', sections: [], fields });
    expect(byKey(rebuilt, 'rejectionReason').conditional).toEqual({ json: { '==': [{ var: 'data.status' }, 'closed'] } });
    expect(keys(rebuilt)).toContain('linesTotal');
    expect(planFieldsFromDescription('email, phone').fields.map((f) => f.type)).toEqual(['email', 'phoneNumber']);
  });
});
