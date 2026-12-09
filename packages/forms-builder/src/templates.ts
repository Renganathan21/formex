/**
 * Built-in templates (the user's plan, phase 5: "use-case pages are templates"): ordinary form
 * JSON made from generic components and page blocks, with sample data for the preview. Loaded
 * with the template gallery, on demand.
 */
import type { FormSchema } from '@formx/forms-core';

export interface FormTemplate {
  id: string;
  title: string;
  description?: string;
  /** "Forms", "Pages", or any name; templates from the app or team default to "Team". */
  category?: string;
  schema: FormSchema;
  /** Data the preview starts with when the template is used. */
  sampleData?: Record<string, unknown>;
}

const t = (type: string, key: string, label: string, extra: Record<string, unknown> = {}) => ({ type, key, label, input: true, tableView: true, ...extra });
const submit = { type: 'button', key: 'submit', label: 'Submit', input: true, action: 'submit', theme: 'primary' };
const state = (s: string) => ({ '==': [{ var: 'page.state' }, s] });

export const BUILT_IN_TEMPLATES: FormTemplate[] = [
  {
    id: 'blank',
    title: 'Blank form',
    description: 'Start with an empty canvas.',
    category: 'Forms',
    schema: { display: 'form', components: [] },
  },
  {
    id: 'contact',
    title: 'Contact / enquiry',
    description: 'Name, email, phone, a message and consent.',
    category: 'Forms',
    schema: {
      display: 'form',
      components: [
        { type: 'columns', key: 'nameRow', input: false, columns: [{ width: 6, size: 'md', components: [t('textfield', 'firstName', 'First name', { validate: { required: true } })] }, { width: 6, size: 'md', components: [t('textfield', 'lastName', 'Last name')] }] },
        t('email', 'email', 'Email', { validate: { required: true } }),
        t('phoneNumber', 'phone', 'Phone'),
        t('select', 'topic', 'Topic', { dataSrc: 'values', data: { values: [{ label: 'Sales', value: 'sales' }, { label: 'Support', value: 'support' }, { label: 'Other', value: 'other' }] } }),
        t('textarea', 'message', 'Message', { rows: 4, validate: { required: true, maxLength: 2000 } }),
        t('checkbox', 'consent', 'I agree to be contacted about my enquiry', { validate: { required: true } }),
        submit,
      ] as never,
    },
    sampleData: { firstName: 'Asha', lastName: 'Rao', email: 'asha@example.com', topic: 'sales' },
  },
  {
    id: 'quote',
    title: 'Quote with line items',
    description: 'A table of lines, each with an amount, and a total that follows them.',
    category: 'Forms',
    schema: {
      display: 'form',
      components: [
        t('textfield', 'customer', 'Customer', { validate: { required: true } }),
        t('datetime', 'validUntil', 'Valid until', { enableTime: false, format: 'dd-MM-yyyy' }),
        {
          ...t('datagrid', 'lines', 'Lines', { tableView: false, reorder: true }),
          components: [
            t('textfield', 'item', 'Item', { validate: { required: true } }),
            t('number', 'qty', 'Qty', { delimiter: true }),
            t('number', 'price', 'Price', { delimiter: true, decimalLimit: 2, requireDecimal: true }),
            t('number', 'amount', 'Amount', { disabled: true, delimiter: true, decimalLimit: 2, requireDecimal: true, calculateValue: { '*': [{ var: 'row.qty' }, { var: 'row.price' }] } }),
          ],
        },
        t('number', 'total', 'Total', { disabled: true, delimiter: true, decimalLimit: 2, requireDecimal: true, calculateValue: 'value = (data.lines || []).reduce((s, r) => s + (r.amount || 0), 0);' }),
        t('textarea', 'notes', 'Notes', { rows: 3 }),
        submit,
      ] as never,
    },
    sampleData: { customer: 'Acme Traders', lines: [{ item: 'Annual licence', qty: 2, price: 1200 }, { item: 'Onboarding', qty: 1, price: 450 }] },
  },
  {
    id: 'application',
    title: 'Multi-step application',
    description: 'A wizard: applicant, details, review.',
    category: 'Forms',
    schema: {
      display: 'wizard',
      components: [
        { type: 'panel', key: 'applicant', title: 'Applicant', input: false, components: [t('textfield', 'fullName', 'Full name', { validate: { required: true } }), t('email', 'email', 'Email', { validate: { required: true } }), t('day', 'dob', 'Date of birth')] },
        { type: 'panel', key: 'details', title: 'Details', input: false, components: [t('radio', 'type', 'Applying as', { values: [{ label: 'Individual', value: 'individual' }, { label: 'Business', value: 'business' }], validate: { required: true } }), t('textfield', 'company', 'Company name', { conditional: { show: true, when: 'type', eq: 'business' } }), t('textarea', 'about', 'Tell us about it', { rows: 3 })] },
        { type: 'panel', key: 'review', title: 'Review', input: false, components: [{ type: 'htmlelement', key: 'summary', input: false, tag: 'p', content: 'Please check {{ data.fullName }}, {{ data.email }} before you submit.' }, t('checkbox', 'confirm', 'The details are correct', { validate: { required: true } })] },
      ] as never,
    },
    sampleData: { fullName: 'Ravi Kumar', email: 'ravi@example.com', type: 'individual' },
  },
  {
    id: 'payment-status',
    title: 'Payment status page',
    description: 'Checks the payment every 2 s for up to 90 s, then shows success (check mark, amount) or the reason it failed with a Retry button.',
    category: 'Pages',
    schema: {
      display: 'page',
      components: [
        {
          type: 'formxDataSource', key: 'paymentStatus', input: false,
          formx: {
            source: {
              request: { method: 'GET', url: '/api/payments/{{ data.txnId }}/status', into: 'page.payment' },
              every: 2, until: "{{ page.payment?.status !== 'PENDING' }}", maxSeconds: 90,
              after: [
                { type: 'when', if: "{{ page.payment?.status === 'SUCCESS' }}", then: [{ type: 'set', path: 'page.state', value: 'success' }, { type: 'event', name: 'payment.completed' }] },
                { type: 'when', if: "{{ page.payment?.status === 'FAILED' }}", then: [{ type: 'set', path: 'page.state', value: 'failed' }] },
              ],
              onTimeout: [{ type: 'set', path: 'page.state', value: 'failed' }],
            },
          },
        },
        { type: 'panel', key: 'processing', title: 'Payment', input: false, conditional: { json: { or: [{ '!': { var: 'page.state' } }, state('processing')] } }, components: [{ type: 'formxAnimation', key: 'ring', input: false, formx: { animation: { preset: 'progressRing', label: 'Confirming your payment…' } } }] },
        {
          type: 'panel', key: 'success', title: 'Payment received', input: false, conditional: { json: state('success') }, formx: { motion: { enter: { preset: 'scaleIn' } } },
          components: [
            { type: 'formxAnimation', key: 'done', input: false, formx: { animation: { preset: 'checkmarkDraw', label: 'Payment received' } } },
            { type: 'formxAnimation', key: 'confetti', input: false, formx: { animation: { preset: 'confetti' } } },
            { type: 'formxAnimation', key: 'amount', input: false, formx: { animation: { preset: 'countUp', value: '{{ page.payment?.amount }}', currency: 'INR' } } },
            { type: 'htmlelement', key: 'ref', input: false, tag: 'p', content: 'Reference {{ data.txnId }}' },
            { type: 'button', key: 'back', label: 'Back to policy', input: false, action: 'actions', formx: { actions: [{ type: 'event', name: 'backToPolicy' }] } },
          ],
        },
        {
          type: 'panel', key: 'failed', title: 'Payment not confirmed', input: false, conditional: { json: state('failed') }, formx: { motion: { enter: { preset: 'shake' } } },
          components: [
            { type: 'htmlelement', key: 'reason', input: false, tag: 'p', content: "We could not confirm the payment. {{ page.payment?.reason || 'It took too long.' }}" },
            { type: 'button', key: 'retry', label: 'Retry payment', input: false, action: 'actions', formx: { actions: [{ type: 'set', path: 'page.state', value: 'processing' }, { type: 'event', name: 'source:paymentStatus' }] } },
          ],
        },
      ] as never,
    },
    sampleData: { txnId: 'T-1001', $page: { payment: { status: 'SUCCESS', amount: 1250, currency: 'INR' } } },
  },
];

/** "6 fields · 1 table · 2 steps": what a template holds, for its card. */
export function summarize(schema: FormSchema): string {
  let fields = 0;
  let tables = 0;
  let blocks = 0;
  const visit = (x: unknown): void => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(visit);
    const c = x as { type?: string; input?: boolean; components?: unknown; columns?: unknown; rows?: unknown };
    if (typeof c.type === 'string') {
      if (['datagrid', 'editgrid', 'formxDataSheet'].includes(c.type)) tables++;
      else if (c.type.startsWith('formx')) blocks++;
      else if (c.input !== false && c.type !== 'button') fields++;
    }
    visit(c.components);
    visit(c.columns);
    visit(c.rows);
  };
  visit(schema.components);
  const steps = schema.display === 'wizard' ? schema.components.length : 0;
  const parts = [fields && `${fields} field${fields === 1 ? '' : 's'}`, tables && `${tables} table${tables === 1 ? '' : 's'}`, blocks && `${blocks} page block${blocks === 1 ? '' : 's'}`, steps && `${steps} steps`].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Empty';
}
